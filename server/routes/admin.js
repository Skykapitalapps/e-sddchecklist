// ---------------------------------------------------------------------------
// Admin panel: the platform operator's controls.
//
// Everything here is owner-only. A client's own administrator runs their
// workspace; only the operator creates workspaces, moves between them, and
// decides which modules and sector template each one gets.
// ---------------------------------------------------------------------------
const express = require('express');
const supabase = require('../db');
const { requireAuth } = require('../auth');
const { isOwner, firstWorkspaceId, forgetWorkspaces } = require('../workspace');
const { forgetAccount } = require('../session');
const { logEvent } = require('../audit');
const lockout = require('../lockout');
const mailer = require('../mailer');
const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  if (!isOwner(req)) return res.status(403).json({ error: 'Forbidden: platform administration is restricted.' });
  next();
});

const MODULES = ['grievances', 'checklist', 'progress', 'calendar', 'map', 'chat', 'capture'];

const isMissingSchema = err =>
  err?.code === '42P01' || err?.code === '42703' ||
  /Could not find (the table|a relationship|the '[^']+' column)|does not exist/i.test(String(err?.message || ''));
const setupRequired = res => res.status(503).json({
  error: 'setup_required',
  message: 'Run scripts/add-workspaces.sql in the Supabase SQL Editor to enable the admin panel.',
});

const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function fail(res, err, where) {
  if (isMissingSchema(err)) return setupRequired(res);
  console.error(`${where}:`, err);
  return res.status(500).json({ error: 'An internal error occurred' });
}

// ------------------------------------------------------------ workspaces --
// Each workspace with a count of what is inside it, so the panel can show the
// size of a client at a glance before anyone switches into it.
router.get('/workspaces', async (req, res) => {
  try {
    const { data, error } = await supabase.from('workspaces').select('*').order('id');
    if (error) throw error;

    const counts = async (table) => {
      const { data: rows } = await supabase.from(table).select('workspace_id');
      const out = {};
      for (const r of rows || []) out[r.workspace_id ?? 0] = (out[r.workspace_id ?? 0] || 0) + 1;
      return out;
    };
    const [users, projects, grievances, items] = await Promise.all(
      ['users', 'grv_projects', 'grievances', 'esg_checklist_items'].map(counts));
    const firstId = await firstWorkspaceId();
    const pick = (map, id) => (map[id] || 0) + (id === firstId ? (map[0] || 0) : 0);

    res.json((data || []).map(w => ({
      ...w,
      counts: {
        users:      pick(users, w.id),
        projects:   pick(projects, w.id),
        grievances: pick(grievances, w.id),
        items:      pick(items, w.id),
      },
    })));
  } catch (err) { fail(res, err, 'GET /admin/workspaces'); }
});

router.post('/workspaces', async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Give the workspace a name.' });

    const slug = slugify(req.body.slug || name);
    if (!slug) return res.status(400).json({ error: 'That name does not make a usable short code.' });
    const { data: clash } = await supabase.from('workspaces').select('id').eq('slug', slug).limit(1);
    if (clash?.length) return res.status(400).json({ error: `The short code "${slug}" is already taken.` });

    const modules = Array.isArray(req.body.modules)
      ? req.body.modules.filter(m => MODULES.includes(m))
      : MODULES;

    const { data, error } = await supabase.from('workspaces').insert({
      name, slug,
      sector:        clean(req.body.sector),
      client_name:   clean(req.body.client_name),
      primary_color: clean(req.body.primary_color) || '#1a3c5e',
      logo_url:      clean(req.body.logo_url),
      modules,
    }).select().single();
    if (error) throw error;

    // A brand-new client starts with the document types the check-list needs;
    // without them the "New ESAP / RFI" screen has an empty type list.
    const DEFAULT_TYPES = [
      ['ESAP', 1], ['ESDD RFI', 2], ['Management Plan / Policy', 3],
      ['ESIA / Study / Permit', 4], ['SMR', 5], ['Other', 9],
    ];
    await supabase.from('esg_categories').insert(
      DEFAULT_TYPES.map(([name, sort_order]) => ({ name, sort_order, workspace_id: data.id })),
    ).then(
      ({ error: seedErr }) => { if (seedErr) console.warn('default document types not created:', seedErr.message); },
      (e) => console.warn('default document types not created:', e && e.message),
    );   // nice to have, never blocks creating the client -- but no longer silent

    res.status(201).json({ ...data, counts: { users: 0, projects: 0, grievances: 0, items: 0 } });
  } catch (err) { fail(res, err, 'POST /admin/workspaces'); }
});

router.patch('/workspaces/:id', async (req, res) => {
  try {
    const payload = { updated_at: new Date().toISOString() };
    for (const f of ['name', 'sector', 'client_name', 'primary_color', 'logo_url']) {
      if (req.body[f] !== undefined) payload[f] = clean(req.body[f]);
    }
    if (req.body.name !== undefined && !payload.name) {
      return res.status(400).json({ error: 'Give the workspace a name.' });
    }
    if (req.body.modules !== undefined) {
      payload.modules = (Array.isArray(req.body.modules) ? req.body.modules : [])
        .filter(m => MODULES.includes(m));
    }
    if (req.body.is_active !== undefined) payload.is_active = !!req.body.is_active;

    const { data, error } = await supabase.from('workspaces')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    forgetWorkspaces(); // a deactivation applies to live sessions at once
    if (payload.is_active !== undefined || payload.modules !== undefined) {
      await logEvent(req, 'workspace_changed', {
        detail: { workspace: Number(req.params.id), is_active: payload.is_active, modules: payload.modules },
      });
    }
    res.json(data);
  } catch (err) { fail(res, err, 'PATCH /admin/workspaces/:id'); }
});

// Deleting a client's workspace would take its grievances with it, which is
// never what someone means by "remove this from the list". Deactivate instead.
router.delete('/workspaces/:id', async (req, res) => {
  try {
    const first = await firstWorkspaceId();
    if (Number(req.params.id) === first) {
      return res.status(400).json({ error: 'The first workspace holds the original data and cannot be removed.' });
    }
    const { data: rows } = await supabase.from('grievances')
      .select('id').eq('workspace_id', req.params.id).limit(1);
    if (rows?.length) {
      return res.status(400).json({ error: 'This workspace holds grievances. Deactivate it instead of deleting it.' });
    }
    const { error } = await supabase.from('workspaces').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) { fail(res, err, 'DELETE /admin/workspaces/:id'); }
});

router.get('/modules', (req, res) => res.json(MODULES));

// ------------------------------------------------------- sector templates --
router.get('/templates', async (req, res) => {
  try {
    const [t, c] = await Promise.all([
      supabase.from('sector_templates').select('*').order('id'),
      supabase.from('sector_components').select('*').order('sort_order'),
    ]);
    if (t.error) throw t.error;
    if (c.error) throw c.error;
    res.json((t.data || []).map(tpl => ({
      ...tpl,
      components: (c.data || []).filter(x => x.template_id === tpl.id),
    })));
  } catch (err) { fail(res, err, 'GET /admin/templates'); }
});

router.post('/templates', async (req, res) => {
  try {
    const name = clean(req.body.name);
    const sector = slugify(req.body.sector || name);
    if (!name)   return res.status(400).json({ error: 'Give the template a name.' });
    if (!sector) return res.status(400).json({ error: 'Give the sector a short code.' });

    const { data, error } = await supabase.from('sector_templates').insert({
      name, sector, description: clean(req.body.description), created_by: req.user.username,
    }).select().single();
    if (error) throw error;

    const comps = Array.isArray(req.body.components) ? req.body.components : [];
    if (comps.length) {
      const rows = comps
        .map((c, i) => ({
          template_id: data.id, sort_order: i + 1,
          name: clean(c.name), key_activities: clean(c.key_activities),
        }))
        .filter(r => r.name);
      if (rows.length) {
        const { error: e2 } = await supabase.from('sector_components').insert(rows);
        if (e2) throw e2;
      }
    }
    const { data: components } = await supabase.from('sector_components')
      .select('*').eq('template_id', data.id).order('sort_order');
    res.status(201).json({ ...data, components: components || [] });
  } catch (err) { fail(res, err, 'POST /admin/templates'); }
});

// The component list is edited as a whole: simpler to reason about than a
// patch per row, and the order is part of what is being edited.
router.put('/templates/:id/components', async (req, res) => {
  try {
    const comps = Array.isArray(req.body.components) ? req.body.components : [];
    const rows = comps
      .map((c, i) => ({
        template_id: Number(req.params.id), sort_order: i + 1,
        name: clean(c.name), key_activities: clean(c.key_activities),
      }))
      .filter(r => r.name);
    if (!rows.length) return res.status(400).json({ error: 'A template needs at least one component.' });

    await supabase.from('sector_components').delete().eq('template_id', req.params.id);
    const { data, error } = await supabase.from('sector_components').insert(rows).select().order('sort_order');
    if (error) throw error;
    res.json(data);
  } catch (err) { fail(res, err, 'PUT /admin/templates/:id/components'); }
});

router.patch('/templates/:id', async (req, res) => {
  try {
    const payload = {};
    for (const f of ['name', 'description']) if (req.body[f] !== undefined) payload[f] = clean(req.body[f]);
    if (req.body.name !== undefined && !payload.name) {
      return res.status(400).json({ error: 'Give the template a name.' });
    }
    const { data, error } = await supabase.from('sector_templates')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) { fail(res, err, 'PATCH /admin/templates/:id'); }
});

router.delete('/templates/:id', async (req, res) => {
  try {
    const { data: used } = await supabase.from('sector_templates')
      .select('sector').eq('id', req.params.id).single();
    if (used?.sector) {
      const { data: ws } = await supabase.from('workspaces')
        .select('name').eq('sector', used.sector).limit(1);
      if (ws?.length) {
        return res.status(400).json({ error: `"${ws[0].name}" uses this template. Point it at another sector first.` });
      }
    }
    const { error } = await supabase.from('sector_templates').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) { fail(res, err, 'DELETE /admin/templates/:id'); }
});

// ------------------------------------------------------------- user moves --
// The security log, newest first. Owner only, like the rest of this router.
// Filters: ?event=login_failed  ?username=someone@x  ?limit=200 (max 500).
router.get('/security-events', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 500);
    let q = supabase.from('security_events')
      .select('id, at, event, username, actor, workspace_id, ip, user_agent, detail')
      .order('at', { ascending: false }).limit(limit);
    if (typeof req.query.event === 'string' && /^[a-z_]{1,40}$/.test(req.query.event)) q = q.eq('event', req.query.event);
    if (typeof req.query.username === 'string' && req.query.username.length <= 320) {
      q = q.eq('username', req.query.username.toLowerCase().trim());
    }
    const { data, error } = await q;
    if (error) {
      if (/does not exist|PGRST205|42P01/i.test(`${error.code} ${error.message}`)) {
        return res.status(409).json({ error: 'The security log is not set up yet: run scripts/add-security-log-and-limits.sql in the Supabase SQL Editor.' });
      }
      throw error;
    }
    res.json(data || []);
  } catch (err) { fail(res, err, 'GET /admin/security-events'); }
});

// --------------------------------------------------------- locked accounts --
// Accounts locked now, or with failed sign-ins in the last 24 hours, and
// whether alert e-mails can go out at all. Owner only.
const LOCK_SETUP = 'Account lockout is not set up yet: run scripts/add-account-lockout.sql in the Supabase SQL Editor.';
router.get('/account-locks', async (req, res) => {
  try {
    const accounts = await lockout.list();
    if (accounts === null) return res.status(409).json({ error: LOCK_SETUP });
    res.json({ email_configured: mailer.configured(), accounts });
  } catch (err) { fail(res, err, 'GET /admin/account-locks'); }
});

router.post('/account-locks/unlock', async (req, res) => {
  try {
    const username = req.body && req.body.username;
    if (typeof username !== 'string' || !username || username.length > 320) {
      return res.status(400).json({ error: 'username required' });
    }
    const name = username.toLowerCase().trim();
    const r = await lockout.unlock(name);
    if (!r.ok) return res.status(409).json({ error: LOCK_SETUP });
    if (!r.found) return res.status(404).json({ error: 'That account is not locked.' });
    await logEvent(req, 'account_unlocked', { username: name });
    res.json({ ok: true });
  } catch (err) { fail(res, err, 'POST /admin/account-locks/unlock'); }
});

// Which workspace an account belongs to. The rest of user management stays in
// /users; only the operator may move someone between clients.
router.patch('/users/:username/workspace', async (req, res) => {
  try {
    const workspace_id = Number(req.body.workspace_id);
    if (!Number.isInteger(workspace_id)) return res.status(400).json({ error: 'Choose a workspace.' });
    const { data: ws } = await supabase.from('workspaces').select('id').eq('id', workspace_id).single();
    if (!ws) return res.status(404).json({ error: 'No such workspace.' });

    const username = String(req.params.username).toLowerCase();
    if (username === req.user.username) {
      return res.status(400).json({ error: 'You cannot move your own account between workspaces.' });
    }
    // Scope points at projects that live in the old workspace, so it cannot
    // travel with the account.
    const { data, error } = await supabase.from('users')
      .update({ workspace_id, scope_project_ids: [], scope_sub_section_ids: [],
                scope_project_id: null, scope_sub_section_id: null })
      .eq('username', username).select('username, role, workspace_id').single();
    if (error) throw error;
    forgetAccount(username);
    await logEvent(req, 'user_updated', { username, detail: { fields: ['workspace_id'], workspace_id } });
    res.json(data);
  } catch (err) { fail(res, err, 'PATCH /admin/users/:username/workspace'); }
});

module.exports = router;
