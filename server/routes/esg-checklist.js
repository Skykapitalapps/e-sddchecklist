// ---------------------------------------------------------------------------
// ESG check-list: ESAP / ESDD RFI registers and the items inside them.
//
// Projects and sub-sections come from the shared registry (server/routes/
// projects.js) -- this module never keeps its own copy of that list.
// ---------------------------------------------------------------------------
const express = require('express');
const supabase = require('../db');
const { requireAuth, requireAdmin, requireModule } = require('../auth');
const { foreignRef } = require('../workspace');

// Ids a register or item stores and that GET then shows by name (through a
// PostgREST embed that the workspace filter does not reach). Each must be the
// caller's own, or a read would show another client's project, section or
// ESAP name.
const PLACE_REFS = { project_id: 'grv_projects', sub_section_id: 'grv_sub_sections' };
const ITEM_REFS  = { register_id: 'esg_registers', ...PLACE_REFS };
const REF_LABEL  = { project_id: 'project', sub_section_id: 'section', register_id: 'ESAP' };
async function refuseForeign(req, res, payload, refs) {
  const bad = await foreignRef(req, payload, refs);
  if (!bad) return false;
  res.status(400).json({ error: `Unknown ${REF_LABEL[bad] || bad}.` });
  return true;
}
const router = express.Router();

router.use(requireAuth);
router.use(requireModule('esg-checklist'));

// ESG officers run the check-list day to day; only admins change the shared
// setup (projects, sub-sections, register types).
function requireEditor(req, res, next) {
  if (req.user?.role === 'admin' || req.user?.role === 'esg_officer') return next();
  return res.status(403).json({ error: 'Forbidden: ESG officers and administrators only.' });
}

const STATUSES   = ['not_started', 'in_progress', 'submitted', 'complete', 'na'];
const PRIORITIES = ['low', 'medium', 'high'];

// Also catches a missing COLUMN, so the page says "run the migration" rather
// than throwing a 500 when only part of the schema is in place.
const isMissingSchema = err =>
  /Could not find (the table|a relationship|the '[^']+' column)/.test(String(err?.message || ''));
function fail(res, err, where) {
  if (isMissingSchema(err)) {
    return res.status(503).json({
      error: 'setup_required',
      message: 'Run the check-list migrations in the Supabase SQL Editor, in order: scripts/create-esg-registers.sql, scripts/add-document-metadata.sql, scripts/add-item-part.sql, scripts/add-register-revisions.sql.',
    });
  }
  console.error(`${where}:`, err);
  return res.status(500).json({ error: 'An internal error occurred' });
}

const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
const intOrNull = v => { const n = parseInt(v); return Number.isInteger(n) ? n : null; };
const today = () => new Date().toISOString().slice(0, 10);

// A document is rarely for one lender -- the LCCH SMR names eight.
function toStringArray(v) {
  if (Array.isArray(v)) return [...new Set(v.map(x => String(x).trim()).filter(Boolean))];
  if (typeof v === 'string' && v.trim()) return [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))];
  return [];
}

// Document-level metadata, straight off the cover page / tracker header.
const REGISTER_FIELDS = [
  'reference', 'source', 'description', 'report_number', 'revision', 'phase',
  'iesc', 'borrower', 'contractor', 'standards', 'prepared_by', 'reviewed_by', 'approved_by',
  'issued_date', 'due_date', 'period_start', 'period_end', 'fc_target_date', 'as_of_date',
];
function registerFields(body) {
  const out = {};
  for (const f of REGISTER_FIELDS) if (body[f] !== undefined) out[f] = clean(body[f]);
  if (body.lenders !== undefined) out.lenders = toStringArray(body.lenders);
  return out;
}

// Item fields shared by ESAP and RFI, plus the ones specific to each.
const ITEM_FIELDS = [
  'category', 'reference', 'description', 'deadline', 'assigned_to', 'comments',
  'ifc_ps', 'topic', 'finding', 'fc_status', 'due_date_text',
  'evidence_reference', 'evidence_sent_date', 'lender_comment_ref',
  'date_requested', 'date_received', 'reviewer', 'document_location', 'part',
];

// Progress ignores items marked N/A -- they are not work to be done.
function summarise(items) {
  const counted  = items.filter(i => i.status !== 'na');
  const complete = counted.filter(i => i.status === 'complete').length;
  const day = today();
  return {
    total:      items.length,
    complete,
    inProgress: counted.filter(i => ['in_progress', 'submitted'].includes(i.status)).length,
    notStarted: counted.filter(i => i.status === 'not_started').length,
    overdue:    counted.filter(i => i.status !== 'complete' && i.deadline && i.deadline < day).length,
    pct:        counted.length ? Math.round((complete / counted.length) * 100) : 0,
  };
}

// --------------------------------------------------------------- registers --
// An ESAP (or RFI round) with its own progress figures.
router.get('/registers', async (req, res) => {
  try {
    const [regRes, itemRes] = await Promise.all([
      req.db.from('esg_registers')
        .select('*, grv_projects(name), grv_sub_sections(name)')
        .order('issued_date', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false }),
      req.db.from('esg_checklist_items').select('register_id, status, deadline, assigned_to'),
    ]);
    if (regRes.error) throw regRes.error;
    if (itemRes.error) throw itemRes.error;

    const items = itemRes.data || [];
    const rows = (regRes.data || []).map(r => {
      const { grv_projects, grv_sub_sections, ...rest } = r;
      const own = items.filter(i => i.register_id === r.id);
      return {
        ...rest,
        project_name: grv_projects?.name,
        sub_section_name: grv_sub_sections?.name,
        owners: [...new Set(own.map(i => i.assigned_to).filter(Boolean))],
        ...summarise(own),
      };
    });
    res.json(rows);
  } catch (err) {
    fail(res, err, 'GET /esg-checklist/registers');
  }
});

router.post('/registers', requireEditor, async (req, res) => {
  try {
    const name = clean(req.body.name);
    const projectId = intOrNull(req.body.project_id);
    if (!name)      return res.status(400).json({ error: 'Give the ESAP a name.' });
    if (!projectId) return res.status(400).json({ error: 'Please choose a project.' });

    const payload = {
      project_id:     projectId,
      sub_section_id: intOrNull(req.body.sub_section_id),
      type:           clean(req.body.type) || 'ESAP',
      name,
      status:         'active',
      created_by:     req.user.username,
      ...registerFields(req.body),
    };
    if (await refuseForeign(req, res, payload, PLACE_REFS)) return;
    const { data, error } = await req.db.from('esg_registers').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json({ ...data, owners: [], ...summarise([]) });
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/registers');
  }
});

router.patch('/registers/:id', requireEditor, async (req, res) => {
  try {
    const frozen = await refuseIfArchived(req, req.params.id);
    if (frozen) return res.status(409).json({ error: frozen });

    const payload = { updated_at: new Date().toISOString(), ...registerFields(req.body) };
    if (req.body.type !== undefined) payload.type = clean(req.body.type);
    if (req.body.name !== undefined) {
      if (!clean(req.body.name)) return res.status(400).json({ error: 'Give the ESAP a name.' });
      payload.name = clean(req.body.name);
    }
    if (req.body.project_id !== undefined)     payload.project_id     = intOrNull(req.body.project_id);
    if (req.body.sub_section_id !== undefined) payload.sub_section_id = intOrNull(req.body.sub_section_id);
    if (req.body.status !== undefined && ['active', 'closed'].includes(req.body.status)) {
      payload.status = req.body.status;
    }
    if (await refuseForeign(req, res, payload, PLACE_REFS)) return;
    const { data, error } = await req.db.from('esg_registers')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/registers');
  }
});

// Deleting an ESAP deletes its items (DB cascade).
router.delete('/registers/:id', requireEditor, async (req, res) => {
  try {
    // Deleting a revision is how you undo one, so the document it replaced
    // goes back to being editable rather than staying frozen for ever.
    const { data: doomed } = await req.db.from('esg_registers')
      .select('supersedes_id').eq('id', req.params.id).single();

    const { error } = await req.db.from('esg_registers').delete().eq('id', req.params.id);
    if (error) throw error;

    if (doomed?.supersedes_id) {
      await req.db.from('esg_registers')
        .update({ archived: false, archived_at: null, status: 'active' })
        .eq('id', doomed.supersedes_id);
    }
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE /esg-checklist/registers');
  }
});

// --------------------------------------------------------------- revisions --
// An ESAP gets reissued: items are added, reworded, renumbered, dropped. A
// revision creates the new document, brings the progress forward on the items
// that survived, and leaves the old one readable but frozen -- which is what
// lets anyone show a lender what changed between Rev1 and Rev2.

// Working state: always carried across a reissue, whatever the new list says,
// because it is ours and not the lender's.
const CARRIED_FIELDS = [
  'status', 'priority', 'completed_at', 'deadline', 'assigned_to', 'comments',
  'ifc_ps', 'topic', 'finding', 'fc_status', 'due_date_text',
  'evidence_reference', 'evidence_sent_date', 'lender_comment_ref',
  'date_requested', 'date_received', 'reviewer', 'document_location', 'part',
];

// The document's own wording. A pasted list gives a reference and a title and
// nothing else, so without this the section heading and the requirement text
// -- the parts a lender actually reads -- would be blanked by a reissue. The
// new issue still wins wherever it does say something.
const INHERITED_FIELDS = ['category', 'description'];

// A superseded document is read-only. Called before anything that writes to a
// register or its items, so a stale browser tab cannot edit an archived Rev1.
async function refuseIfArchived(req, registerId) {
  if (!registerId) return null;
  const { data } = await req.db.from('esg_registers')
    .select('id, name, archived').eq('id', registerId).single();
  if (data?.archived) {
    return `${data.name} has been superseded by a later revision and can no longer be edited.`;
  }
  return null;
}

router.post('/registers/:id/revision', requireEditor, async (req, res) => {
  try {
    const { data: source, error: srcErr } = await req.db.from('esg_registers')
      .select('*').eq('id', req.params.id).single();
    if (srcErr || !source) return res.status(404).json({ error: 'ESAP not found.' });
    // Only the latest issue can be reissued, whether or not it is locked --
    // revising an older one would fork the history into two chains.
    const { data: later } = await req.db.from('esg_registers')
      .select('id').eq('supersedes_id', source.id).limit(1);
    if (source.archived || later?.length) {
      return res.status(400).json({ error: 'A later version of this document already exists. Revise the latest one instead.' });
    }

    const list = Array.isArray(req.body.items) ? req.body.items : [];
    if (!list.length) return res.status(400).json({ error: 'The new revision has no items.' });

    const { data: oldItems, error: oldErr } = await req.db.from('esg_checklist_items')
      .select('*').eq('register_id', source.id);
    if (oldErr) throw oldErr;
    const byId = new Map((oldItems || []).map(i => [i.id, i]));

    // Everything the new document says about itself; anything not given is
    // inherited from the revision it replaces.
    const { id, created_at, updated_at, archived, archived_at, supersedes_id, ...inherited } = source;
    const newRegister = {
      ...inherited,
      ...registerFields(req.body),
      name:          clean(req.body.name) || source.name,
      revision:      clean(req.body.revision) || null,
      status:        'active',
      supersedes_id: source.id,
      archived:      false,
      created_by:    req.user.username,
    };
    if (req.body.type !== undefined) newRegister.type = clean(req.body.type) || source.type;

    const { data: created, error: insErr } = await req.db.from('esg_registers')
      .insert(newRegister).select().single();
    if (insErr) throw insErr;

    // Build the items. Carried-over working state is read from the database,
    // never from the request, so progress cannot be invented by the caller.
    const rows = [];
    for (const raw of list) {
      const p = itemPayload(raw);
      if (!p.title) continue;
      const from = byId.get(intOrNull(raw.carried_from_id));
      const carried = {};
      if (from) {
        for (const f of CARRIED_FIELDS)   carried[f] = from[f];
        for (const f of INHERITED_FIELDS) if (p[f] == null) carried[f] = from[f];
      }
      rows.push({
        ...p,
        ...carried,
        register_id:     created.id,
        project_id:      created.project_id,
        sub_section_id:  p.sub_section_id ?? created.sub_section_id,
        carried_from_id: from ? from.id : null,
        revision_change: from ? (raw.action === 'changed' ? 'changed' : 'carried') : 'new',
        created_by:      req.user.username,
      });
    }
    if (!rows.length) {
      await req.db.from('esg_registers').delete().eq('id', created.id);
      return res.status(400).json({ error: 'Every item needs a title.' });
    }

    const { data: items, error: itemErr } = await req.db.from('esg_checklist_items')
      .insert(rows).select();
    if (itemErr) {
      await req.db.from('esg_registers').delete().eq('id', created.id);
      throw itemErr;
    }

    // Freeze the old one last, so a failure above leaves everything as it was.
    if (req.body.archive_previous !== false) {
      await req.db.from('esg_registers')
        .update({ archived: true, archived_at: new Date().toISOString(), status: 'closed' })
        .eq('id', source.id);
    }

    res.status(201).json({
      register: { ...created, owners: [...new Set(items.map(i => i.assigned_to).filter(Boolean))], ...summarise(items) },
      carried: items.filter(i => i.revision_change === 'carried').length,
      changed: items.filter(i => i.revision_change === 'changed').length,
      added:   items.filter(i => i.revision_change === 'new').length,
      removed: (oldItems || []).length - items.filter(i => i.carried_from_id).length,
    });
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/registers/:id/revision');
  }
});

// Reopen a superseded issue, or freeze one again. A revision is a judgement
// call, not a law: an older issue sometimes has to be corrected after the fact
// (a wrong owner, a missing evidence reference), so locking has to be
// reversible. This is the one write that is allowed on an archived document.
router.patch('/registers/:id/lock', requireEditor, async (req, res) => {
  try {
    const locked = req.body.archived !== false;
    const { data, error } = await req.db.from('esg_registers')
      .update({
        archived:    locked,
        archived_at: locked ? new Date().toISOString() : null,
        status:      locked ? 'closed' : 'active',
        updated_at:  new Date().toISOString(),
      })
      .eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/registers/:id/lock');
  }
});

// The revision history of one document: every issue in order, plus what
// changed at each step.
router.get('/registers/:id/revisions', async (req, res) => {
  try {
    const { data: all, error } = await req.db.from('esg_registers')
      .select('id, name, type, revision, issued_date, archived, archived_at, supersedes_id, created_at, created_by');
    if (error) throw error;

    const byId = new Map(all.map(r => [r.id, r]));
    const start = byId.get(parseInt(req.params.id));
    if (!start) return res.status(404).json({ error: 'ESAP not found.' });

    // Walk back to the first issue, then forward to the newest.
    const chain = [start];
    let cur = start;
    while (cur.supersedes_id && byId.has(cur.supersedes_id)) {
      cur = byId.get(cur.supersedes_id);
      if (chain.includes(cur)) break;                      // cannot loop, but be safe
      chain.unshift(cur);
    }
    cur = start;
    for (;;) {
      const next = all.find(r => r.supersedes_id === cur.id);
      if (!next || chain.includes(next)) break;
      chain.push(next);
      cur = next;
    }

    const { data: items, error: itemErr } = await req.db.from('esg_checklist_items')
      .select('id, register_id, reference, title, status, assigned_to, deadline, carried_from_id, revision_change')
      .in('register_id', chain.map(r => r.id));
    if (itemErr) throw itemErr;
    const own = id => (items || []).filter(i => i.register_id === id);

    res.json(chain.map((r, idx) => {
      const mine = own(r.id);
      const previous = idx > 0 ? own(chain[idx - 1].id) : [];
      const keptIds = new Set(mine.map(i => i.carried_from_id).filter(Boolean));
      return {
        ...r,
        ...summarise(mine),
        added:   mine.filter(i => i.revision_change === 'new').map(i => ({ reference: i.reference, title: i.title })),
        changed: mine.filter(i => i.revision_change === 'changed').map(i => ({ reference: i.reference, title: i.title })),
        carried: mine.filter(i => i.revision_change === 'carried').length,
        removed: previous.filter(i => !keptIds.has(i.id)).map(i => ({ reference: i.reference, title: i.title })),
      };
    }));
  } catch (err) {
    fail(res, err, 'GET /esg-checklist/registers/:id/revisions');
  }
});

// -------------------------------------------------------------- categories --
// Used as the register types (ESAP, ESDD RFI, ...).
router.get('/categories', async (req, res) => {
  try {
    const { data, error } = await req.db.from('esg_categories')
      .select('*').order('sort_order').order('name');
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    fail(res, err, 'GET categories');
  }
});

router.post('/categories', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Category name is required.' });
    const { data, error } = await req.db.from('esg_categories')
      .insert({ name, sort_order: intOrNull(req.body.sort_order) ?? 5 }).select().single();
    if (error) {
      if (String(error.message).toLowerCase().includes('duplicate')) {
        return res.status(409).json({ error: 'That category already exists.' });
      }
      throw error;
    }
    res.status(201).json(data);
  } catch (err) {
    fail(res, err, 'POST category');
  }
});

router.delete('/categories/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await req.db.from('esg_categories').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE category');
  }
});

// ------------------------------------------------------- lenders and IESCs --
// Who a document came from or is for. Kept as a managed list so the same
// lender is spelled the same way on every ESAP, RFI and SMR.
router.get('/parties', async (req, res) => {
  try {
    const { data, error } = await req.db.from('esg_parties')
      .select('*').order('kind').order('name');
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    fail(res, err, 'GET parties');
  }
});

router.post('/parties', requireEditor, async (req, res) => {
  try {
    const name = clean(req.body.name);
    const kind = ['lender', 'iesc'].includes(req.body.kind) ? req.body.kind : null;
    if (!name) return res.status(400).json({ error: 'Name is required.' });
    if (!kind) return res.status(400).json({ error: 'Choose lender or IESC.' });
    const { data, error } = await req.db.from('esg_parties')
      .insert({ kind, name, notes: clean(req.body.notes) }).select().single();
    if (error) {
      if (String(error.message).toLowerCase().includes('duplicate')) {
        return res.status(409).json({ error: 'That name is already on the list.' });
      }
      throw error;
    }
    res.status(201).json(data);
  } catch (err) {
    fail(res, err, 'POST party');
  }
});

router.delete('/parties/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await req.db.from('esg_parties').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE party');
  }
});

// ------------------------------------------------------------------- items --
router.get('/items', async (req, res) => {
  try {
    const { register_id, project_id, sub_section_id, status, assigned_to, search, due, unfiled, ifc_ps } = req.query;

    let q = req.db.from('esg_checklist_items')
      .select('*, grv_projects(name), grv_sub_sections(name), esg_registers(name, type)')
      .order('deadline', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });

    if (register_id)     q = q.eq('register_id', register_id);
    if (unfiled === '1') q = q.is('register_id', null);
    if (project_id)      q = q.eq('project_id', project_id);
    if (sub_section_id) {
      const ids = String(sub_section_id).split(',').map(n => parseInt(n)).filter(Number.isInteger);
      if (ids.length > 1)        q = q.in('sub_section_id', ids);
      else if (ids.length === 1) q = q.eq('sub_section_id', ids[0]);
    }
    if (status)      q = q.eq('status', status);
    if (assigned_to) q = q.eq('assigned_to', assigned_to);
    if (ifc_ps)      q = q.eq('ifc_ps', ifc_ps);

    const { data, error } = await q;
    if (error) throw error;

    const day = today();
    let rows = (data || []).map(i => {
      const { grv_projects, grv_sub_sections, esg_registers, ...rest } = i;
      return {
        ...rest,
        project_name:     grv_projects?.name,
        sub_section_name: grv_sub_sections?.name,
        register_name:    esg_registers?.name,
        register_type:    esg_registers?.type,
        is_overdue: !!(i.deadline && i.deadline < day && i.status !== 'complete' && i.status !== 'na'),
      };
    });

    if (due === 'overdue') rows = rows.filter(i => i.is_overdue);
    if (due === 'soon') {
      const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      rows = rows.filter(i => i.deadline && i.deadline >= day && i.deadline <= in30
        && i.status !== 'complete' && i.status !== 'na');
    }
    if (search) {
      const s = String(search).toLowerCase();
      rows = rows.filter(i => [i.title, i.reference, i.description, i.assigned_to, i.comments]
        .some(f => f && f.toLowerCase().includes(s)));
    }

    res.json(rows);
  } catch (err) {
    fail(res, err, 'GET /esg-checklist/items');
  }
});

function itemPayload(body) {
  const status = STATUSES.includes(body.status) ? body.status : 'not_started';
  const out = {
    register_id:    intOrNull(body.register_id),
    project_id:     intOrNull(body.project_id),
    sub_section_id: intOrNull(body.sub_section_id),
    title:          clean(body.title),
    status,
    priority:       PRIORITIES.includes(body.priority) ? body.priority : 'medium',
    completed_at:   status === 'complete' ? new Date().toISOString() : null,
  };
  for (const f of ITEM_FIELDS) out[f] = clean(body[f]);
  return out;
}

router.post('/items', requireEditor, async (req, res) => {
  try {
    const payload = itemPayload(req.body);
    if (!payload.title)      return res.status(400).json({ error: 'Item title is required.' });
    if (!payload.project_id) return res.status(400).json({ error: 'Please choose a project.' });
    if (await refuseForeign(req, res, payload, ITEM_REFS)) return;
    payload.created_by = req.user.username;

    const { data, error } = await req.db.from('esg_checklist_items').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/items');
  }
});

// Adds several items to one ESAP at once -- the usual way a new ESAP arrives:
// a list of actions that then get shared out between people.
router.post('/registers/:id/items', requireEditor, async (req, res) => {
  try {
    const list = Array.isArray(req.body.items) ? req.body.items : [];
    if (!list.length) return res.status(400).json({ error: 'No items to add.' });

    const { data: reg, error: regErr } = await req.db.from('esg_registers')
      .select('id, project_id, sub_section_id').eq('id', req.params.id).single();
    if (regErr || !reg) return res.status(404).json({ error: 'ESAP not found.' });
    const frozen = await refuseIfArchived(req, reg.id);
    if (frozen) return res.status(409).json({ error: frozen });

    const rows = list.map(raw => {
      const p = itemPayload(raw);
      return {
        ...p,
        register_id:    reg.id,
        // Items inherit the ESAP's project, and its sub-section unless given one
        project_id:     reg.project_id,
        sub_section_id: p.sub_section_id ?? reg.sub_section_id,
        created_by:     req.user.username,
      };
    }).filter(r => r.title);

    if (!rows.length) return res.status(400).json({ error: 'Every item needs a title.' });
    // A pasted list may name its own sections; each must be the caller's.
    for (const sub of new Set(rows.map(r => r.sub_section_id).filter(v => v != null))) {
      if (await refuseForeign(req, res, { sub_section_id: sub }, PLACE_REFS)) return;
    }

    const { data, error } = await req.db.from('esg_checklist_items').insert(rows).select();
    if (error) throw error;
    res.status(201).json({ added: data.length, items: data });
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/registers/:id/items');
  }
});

router.patch('/items/:id', requireEditor, async (req, res) => {
  try {
    const { data: current } = await req.db.from('esg_checklist_items')
      .select('register_id').eq('id', req.params.id).single();
    const frozen = await refuseIfArchived(req, current?.register_id);
    if (frozen) return res.status(409).json({ error: frozen });

    const payload = { updated_at: new Date().toISOString() };
    for (const f of ITEM_FIELDS) if (req.body[f] !== undefined) payload[f] = clean(req.body[f]);
    if (req.body.title !== undefined) {
      if (!clean(req.body.title)) return res.status(400).json({ error: 'Item title is required.' });
      payload.title = clean(req.body.title);
    }
    if (req.body.register_id !== undefined)    payload.register_id    = intOrNull(req.body.register_id);
    if (req.body.project_id !== undefined)     payload.project_id     = intOrNull(req.body.project_id);
    if (req.body.sub_section_id !== undefined) payload.sub_section_id = intOrNull(req.body.sub_section_id);
    if (req.body.priority !== undefined && PRIORITIES.includes(req.body.priority)) {
      payload.priority = req.body.priority;
    }
    if (req.body.status !== undefined) {
      if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid status.' });
      payload.status = req.body.status;
      // Stamp (or clear) the completion date as the status moves in and out of complete
      payload.completed_at = req.body.status === 'complete' ? new Date().toISOString() : null;
    }
    if (await refuseForeign(req, res, payload, ITEM_REFS)) return;

    const { data, error } = await req.db.from('esg_checklist_items')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/items');
  }
});

// Apply one change to many items. Setting a deadline or an owner one row at a
// time does not scale to a 150-row RFI.
router.patch('/items', requireEditor, async (req, res) => {
  try {
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : [])
      .map(n => parseInt(n)).filter(Number.isInteger);
    if (!ids.length) return res.status(400).json({ error: 'No items selected.' });
    if (ids.length > 500) return res.status(400).json({ error: 'Too many items at once (max 500).' });

    // A selection can span documents, so check every one it touches.
    const { data: touched } = await req.db.from('esg_checklist_items')
      .select('register_id').in('id', ids);
    for (const regId of new Set((touched || []).map(i => i.register_id).filter(Boolean))) {
      const frozen = await refuseIfArchived(req, regId);
      if (frozen) return res.status(409).json({ error: frozen });
    }

    const payload = { updated_at: new Date().toISOString() };
    for (const f of ['deadline', 'assigned_to', 'reviewer', 'ifc_ps', 'topic']) {
      if (req.body[f] !== undefined) payload[f] = clean(req.body[f]);
    }
    if (req.body.priority !== undefined && PRIORITIES.includes(req.body.priority)) {
      payload.priority = req.body.priority;
    }
    if (req.body.status !== undefined) {
      if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid status.' });
      payload.status = req.body.status;
      payload.completed_at = req.body.status === 'complete' ? new Date().toISOString() : null;
    }
    if (Object.keys(payload).length === 1) return res.status(400).json({ error: 'Nothing to change.' });

    const { data, error } = await req.db.from('esg_checklist_items')
      .update(payload).in('id', ids).select('id');
    if (error) throw error;
    res.json({ updated: data.length });
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/items (bulk)');
  }
});

router.delete('/items/:id', requireEditor, async (req, res) => {
  try {
    const { data: current } = await req.db.from('esg_checklist_items')
      .select('register_id').eq('id', req.params.id).single();
    const frozen = await refuseIfArchived(req, current?.register_id);
    if (frozen) return res.status(409).json({ error: frozen });

    const { error } = await req.db.from('esg_checklist_items').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE /esg-checklist/items');
  }
});

// ------------------------------------------------------------------ people --
// How the work is spread across people, with their open and late counts.
router.get('/workload', async (req, res) => {
  try {
    const { data, error } = await req.db.from('esg_checklist_items')
      .select('assigned_to, status, deadline');
    if (error) throw error;
    const day = today();
    const by = {};
    for (const i of data || []) {
      const key = i.assigned_to || '(unassigned)';
      by[key] = by[key] || { name: key, total: 0, open: 0, overdue: 0, complete: 0 };
      by[key].total++;
      if (i.status === 'complete') by[key].complete++;
      else if (i.status !== 'na') {
        by[key].open++;
        if (i.deadline && i.deadline < day) by[key].overdue++;
      }
    }
    res.json(Object.values(by).sort((a, b) => b.open - a.open || b.total - a.total));
  } catch (err) {
    fail(res, err, 'GET /esg-checklist/workload');
  }
});

module.exports = router;
