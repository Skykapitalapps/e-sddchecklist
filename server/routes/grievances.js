const express = require('express');
const supabase = require('../db');
const path = require('path');
const { requireAuth, requireAdmin, requireModule } = require('../auth');

// Who may create a grievance or attach a document to one. A positive set: a
// role added later writes nothing until it is named here.
const CAN_WRITE = new Set(['admin', 'submitter']);
const canWrite = (req) => CAN_WRITE.has(req.user?.role);
const { auditorScope, applyScope, isInScope } = require('../scope');
const { BUCKET, ALLOWED_EXT, isIssuedPath, isSafeStoredPath, uploadProblem } = require('../storage');
const { foreignRef } = require('../workspace');
const { perUserLimit } = require('../limits');

// A grievance's project and section are shown by name wherever it is read, so
// both must be the caller's own -- another client's id would show its names.
const GRV_REFS = { project_id: 'grv_projects', sub_section_id: 'grv_sub_sections' };
const refMessage = field => (field === 'project_id' ? 'Unknown project.' : 'Unknown section.');

// Signed upload URLs per signed-in user, as in files.js.
const uploadLimit = perUserLimit({ windowMs: 60 * 60 * 1000, max: 200,
  message: 'Too many uploads started in the last hour. Try again later.' });
// One definition of the categories and the escalation ladder, shared with the
// screens so the two can never disagree.
const { toCanonical, NATURE_GROUPS } = require('../config/grievanceNatures');
const { LEVEL_VALUES, ESCALATED_LEVELS, LEVELS, toCanonicalLevel } = require('../config/escalationLevels');
const router = express.Router();

// Grievance forms need two columns on the files table. Say which migration to
// run rather than throwing a 500 at someone who has not run it yet.
// Two wordings for the same thing: PostgREST says "Could not find the ...
// column" when its schema cache is behind, and Postgres says "column ... does
// not exist" (42703) when the migration simply has not been run.
const isMissingFormsSchema = err =>
  err?.code === '42703' ||
  /Could not find (the table|a relationship|the '[^']+' column)|column .* does not exist/i
    .test(String(err?.message || ''));
const formsSetupRequired = res => res.status(503).json({
  error: 'setup_required',
  message: 'Run scripts/add-grievance-forms.sql in the Supabase SQL Editor to enable grievance forms.',
});

// True when the grievance has no closing form yet. Before the migration has
// been run there is nowhere to store one, so this answers false rather than
// locking everybody out of closing anything.
async function closingFormMissing(req, grievanceId) {
  const { data, error } = await req.db.from('files')
    .select('id').eq('grievance_id', grievanceId).eq('doc_type', 'closing_form').limit(1);
  if (error) return false;
  return !data?.length;
}

// Which forms each grievance already has, as { [id]: ['grievance_form', ...] }.
// Empty before the migration, which just means no badges rather than an error.
async function formsByGrievance(req, ids) {
  if (!ids.length) return {};
  const { data, error } = await req.db.from('files')
    .select('grievance_id, doc_type').in('grievance_id', ids);
  if (error) return {};
  const out = {};
  for (const f of data || []) {
    if (!f.grievance_id || !f.doc_type) continue;
    (out[f.grievance_id] = out[f.grievance_id] || []).push(f.doc_type);
  }
  return out;
}

router.use(requireAuth);
// ESG Global is confined to the Global ESG Dashboard, and that dashboard does
// not read this route: its community figures come from /esg-dashboard, which
// reads the register server-side. The Grievance Tracker is not rendered for
// that role, so nothing it can see needs this -- and leaving it open would have
// handed a reading account the whole register through a hand-typed URL.
router.use(requireModule('grievances'));

// The next reference number. Each client counts from GRV-001 -- a borrower's
// own register should not start at 303 because another client got there first.
//
// `global` falls back to numbering across every client, which is what the
// insert does if the database still has one unique index over reference_no
// rather than one per workspace. Without that fallback a second client cannot
// file its first grievance at all.
async function nextRefNo(req, { global = false } = {}) {
  const db = global ? supabase : req.db;
  const { data } = await db
    .from('grievances').select('reference_no').order('id', { ascending: false }).limit(1);
  if (!data || data.length === 0) return 'GRV-001';
  const last = data[0].reference_no || 'GRV-000';
  const num = parseInt(last.replace('GRV-', '')) + 1;
  return `GRV-${String(num).padStart(3, '0')}`;
}

// The section reference, e.g. GRV-KEB2-016. Counted inside the section rather
// than across the whole register, because that is how the paper forms coming
// off site are numbered -- matching the two removes a reconciliation step
// every time a folder arrives from the field.
//
// The lookup is by the section's code, not by its id: Section 4A and 4B share
// the code LCCH4 on purpose, so they must share one sequence. A section with
// no code yet simply gets no section reference, and reference_no still carries
// the record.
async function nextSectionRef(req, subSectionId) {
  if (!subSectionId) return null;
  const { data: section } = await req.db
    .from('grv_sub_sections').select('code').eq('id', subSectionId).maybeSingle();
  const code = section?.code;
  if (!code) return null;

  // Zero padding makes the text order the numeric order, so the newest is last.
  const { data } = await req.db.from('grievances')
    .select('section_ref')
    .like('section_ref', `GRV-${code}-%`)
    .order('section_ref', { ascending: false })
    .limit(1);

  const last = data?.[0]?.section_ref;
  const n = last ? parseInt(String(last).split('-').pop(), 10) + 1 : 1;
  return `GRV-${code}-${String(n).padStart(3, '0')}`;
}

// GET dashboard stats — MUST be before /:id
// The lists the submission form and the filters are built from. Served rather
// than duplicated in the client, so the values the screens offer are exactly
// the ones the API accepts -- and so they can become per-client later without
// touching the front end.
router.get('/config', (req, res) => {
  res.json({ natureGroups: NATURE_GROUPS, escalationLevels: LEVELS });
});

router.get('/stats/summary', async (req, res) => {
  try {
    let sq = req.db.from('grievances').select('*');
    sq = applyScope(sq, auditorScope(req));
    // The same project / sub-section narrowing the list route applies. Without
    // it the Monthly Trend chart drew the whole register beside KPI cards
    // computed from the filtered rows.
    const { project_id, sub_section_id } = req.query;
    if (project_id) sq = sq.eq('project_id', project_id);
    if (sub_section_id) {
      const ids = String(sub_section_id).split(',').map(n => parseInt(n)).filter(Number.isInteger);
      if (ids.length > 1) sq = sq.in('sub_section_id', ids);
      else if (ids.length === 1) sq = sq.eq('sub_section_id', ids[0]);
    }
    const { data: all, error } = await sq;
    if (error) throw error;

    const today = new Date().toISOString().split('T')[0];
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
    const prevMonthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString().split('T')[0];

    const open   = all.filter(g => g.status === 'open');
    const closed = all.filter(g => g.status === 'closed');
    const closureRate = all.length > 0 ? Math.round((closed.length / all.length) * 100) : 0;

    const newThisWeek     = all.filter(g => g.date_of_receipt >= weekAgo).length;
    const closedThisWeek  = closed.filter(g => g.updated_at >= weekAgo).length;
    const thisMonthNew    = all.filter(g => g.date_of_receipt >= monthStart).length;
    const prevMonthNew    = all.filter(g => g.date_of_receipt >= prevMonthStart && g.date_of_receipt < monthStart).length;
    const overdue         = open.filter(g => g.deadline && g.deadline < today).length;
    const followUp        = open.filter(g => g.follow_up_required).length;
    // Late for follow-up: open and untouched for 14+ days (any edit —
    // acknowledging, closing, updating — resets the clock via updated_at).
    const FOLLOW_UP_MS    = 14 * 86400000;
    const lateFollowUp    = open.filter(g => {
      const last = Math.max(
        g.created_at ? new Date(g.created_at).getTime() : 0,
        g.updated_at ? new Date(g.updated_at).getTime() : 0,
      );
      return last && (Date.now() - last) >= FOLLOW_UP_MS;
    }).length;
    const escalated       = all.filter(g => ESCALATED_LEVELS.includes(g.escalation_level)).length;
    const highRisk        = all.filter(g => g.risk_significance === 'high').length;

    const byMonth = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setMonth(d.getMonth() - i); d.setDate(1);
      const key = d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
      byMonth[key] = { month: key, total: 0, closed: 0 };
    }
    for (const g of all) {
      if (!g.date_of_receipt) continue;
      const d = new Date(g.date_of_receipt);
      const key = d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
      if (byMonth[key]) { byMonth[key].total++; if (g.status === 'closed') byMonth[key].closed++; }
    }

    const byNature = {};
    for (const g of all) {
      const k = g.nature_type || 'unknown';
      byNature[k] = (byNature[k] || 0) + 1;
    }

    res.json({
      closureRate, totalOpen: open.length, totalClosed: closed.length, total: all.length,
      newThisWeek, closedThisWeek, thisMonthNew, prevMonthNew,
      trendUp: thisMonthNew >= prevMonthNew,
      overdue, followUp, lateFollowUp, escalated, highRisk,
      byMonth: Object.values(byMonth),
      byNature: Object.entries(byNature).map(([name, value]) => ({ name, value })),
    });
  } catch (err) {
    console.error('stats/summary error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// GET all grievances with filters
router.get('/', async (req, res) => {
  try {
    const { project_id, sub_section_id, status, risk_significance, escalation_level, nature_of_grievance, from, to, search } = req.query;

    let q = req.db.from('grievances')
      .select('*, grv_projects(name), grv_sub_sections(name)')
      .order('created_at', { ascending: false });

    // Auditor (lender) accounts are confined to their granted scope. Their own
    // filter choices are applied on top and combine with AND, so they can only
    // narrow within that scope, never widen beyond it.
    q = applyScope(q, auditorScope(req));

    if (project_id)        q = q.eq('project_id', project_id);
    // sub_section_id may be a comma-separated list (multi-select filter)
    if (sub_section_id) {
      const subIds = String(sub_section_id).split(',').map(n => parseInt(n)).filter(Number.isInteger);
      if (subIds.length > 1)        q = q.in('sub_section_id', subIds);
      else if (subIds.length === 1) q = q.eq('sub_section_id', subIds[0]);
    }
    if (status)            q = q.eq('status', status);
    if (risk_significance) q = q.eq('risk_significance', risk_significance);
    if (escalation_level)  q = q.eq('escalation_level', escalation_level);
    if (nature_of_grievance) q = q.eq('nature_of_grievance', nature_of_grievance);
    if (from)              q = q.gte('date_of_receipt', from);
    if (to)                q = q.lte('date_of_receipt', to);

    const { data, error } = await q;
    if (error) throw error;

    const enriched = (data || []).map(g => ({
      ...g,
      project_name:     g.grv_projects?.name,
      sub_section_name: g.grv_sub_sections?.name,
      grv_projects: undefined,
      grv_sub_sections: undefined,
    }));

    const filtered = search
      ? enriched.filter(g =>
          [g.reference_no, g.community_name, g.nature_of_grievance, g.issue_description, g.submitted_by]
            .some(f => f?.toLowerCase().includes(search.toLowerCase()))
        )
      : enriched;

    // Which of the two forms each one already has, so the list can show what
    // is still missing without a request per row.
    const forms = await formsByGrievance(req, filtered.map(g => g.id));
    res.json(filtered.map(g => ({
      ...g,
      has_grievance_form: (forms[g.id] || []).includes('grievance_form'),
      has_closing_form:   (forms[g.id] || []).includes('closing_form'),
    })));
  } catch (err) {
    console.error('GET /grievances error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// GET single grievance
router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await req.db
      .from('grievances')
      .select('*, grv_projects(name), grv_sub_sections(name)')
      .eq('id', req.params.id).single();
    if (error || !data) return res.status(404).json({ error: 'Not found' });
    // Enforce auditor scope on direct record access
    if (!isInScope(data, auditorScope(req))) return res.status(404).json({ error: 'Not found' });
    res.json({ ...data, project_name: data.grv_projects?.name, sub_section_name: data.grv_sub_sections?.name });
  } catch (err) {
    console.error('GET /grievances/:id error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST create grievance — only whitelisted fields accepted (auditors are read-only)
router.post('/', async (req, res) => {
  try {
    // A positive set. isReadOnly named only auditor and esg_global, so every
    // other role reaching this router could file a grievance -- 'viewer', a
    // read-across account, among them.
    if (!canWrite(req)) return res.status(403).json({ error: 'This account may not file a grievance.' });
    const badRef = await foreignRef(req, req.body, GRV_REFS);
    if (badRef) return res.status(400).json({ error: refMessage(badRef) });
    const refNo = await nextRefNo(req);
    const {
      date_of_receipt, date_of_registration, project_id, sub_section_id,
      complaint_relationship, community_name, nature_type, nature_of_grievance,
      issue_description, proposed_resolution, deadline,
      date_of_acknowledgment, next_follow_up_date, pdca, lesson_learned,
      status, risk_significance, priority_level, escalation_level, follow_up_required,
    } = req.body;

    // Validate field lengths
    if (issue_description && issue_description.length > 5000)
      return res.status(400).json({ error: 'issue_description too long (max 5000 chars)' });

    // Form-selected values are honored only when they match an allowed value;
    // anything else falls back to the safe default.
    const VALID = {
      status:            ['open', 'closed'],
      risk_significance: ['low', 'medium', 'high'],
      priority_level:    ['low', 'medium', 'high'],
      escalation_level:  LEVEL_VALUES,
    };
    const safeStatus = VALID.status.includes(status) ? status : 'open';

    // The category comes from the list. An old spelling sent by a stale tab is
    // folded into the category it belongs to rather than rejected; anything
    // genuinely unrecognised is refused, so free text cannot creep back in.
    let safeNature = null;
    if (nature_of_grievance) {
      safeNature = toCanonical(nature_of_grievance);
      if (!safeNature) {
        return res.status(400).json({
          error: `"${nature_of_grievance}" is not one of the grievance categories. Choose one from the list.`,
        });
      }
    }

    const payload = {
      reference_no: refNo,
      section_ref: await nextSectionRef(req, sub_section_id),
      submitted_by: req.user.username,
      status: safeStatus,
      closed_at: safeStatus === 'closed' ? new Date().toISOString() : null,
      risk_significance: VALID.risk_significance.includes(risk_significance) ? risk_significance : 'low',
      priority_level:    VALID.priority_level.includes(priority_level) ? priority_level : 'low',
      // An older spelling of a rung is folded into it rather than silently
      // dropped back to L1.
      escalation_level:  toCanonicalLevel(escalation_level) || 'level_1_site_team',
      follow_up_required: follow_up_required === true,
      // Allowed submitter fields
      date_of_receipt, date_of_registration, project_id, sub_section_id,
      complaint_relationship, community_name, nature_type,
      nature_of_grievance: safeNature,
      issue_description, proposed_resolution, deadline,
      date_of_acknowledgment, next_follow_up_date, pdca, lesson_learned,
    };

    let { data, error } = await req.db.from('grievances').insert(payload).select().single();

    // 23505 here means the reference number is taken. That happens when the
    // database still has a single unique index over reference_no instead of
    // one per workspace, so a second client's GRV-001 collides with the first
    // client's. Fall back to a number free across every client.
    if (error?.code === '23505') {
      payload.reference_no = await nextRefNo(req, { global: true });
      // The section reference has its own unique index, so two people filing
      // for the same section at the same moment collide here too. Re-reading
      // it is what turns that collision into the next free number instead of
      // a failed submission.
      payload.section_ref = await nextSectionRef(req, sub_section_id);
      ({ data, error } = await req.db.from('grievances').insert(payload).select().single());
    }
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /grievances error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// PATCH update grievance — admins edit everything; SUBMITTERS may only
// close or reopen (the grievance officer's day-to-day job): status +
// resolving_solution, nothing else. Everyone else is refused.
router.patch('/:id', async (req, res) => {
  try {
    if (!['admin', 'submitter'].includes(req.user.role))
      return res.status(403).json({ error: 'Not allowed' });

    let payload;
    if (req.user.role === 'submitter') {
      const { status, resolving_solution } = req.body;
      if (!['open', 'closed'].includes(status))
        return res.status(403).json({ error: 'Submitters can only close or reopen a grievance.' });
      if (status === 'closed' && !String(resolving_solution || '').trim())
        return res.status(400).json({ error: 'Resolving solution is required to close.' });
      payload = status === 'closed'
        ? { status, resolving_solution: String(resolving_solution).slice(0, 5000), closed_at: new Date().toISOString() }
        : { status, closed_at: null };
    } else {
      // An allow-list, not the whole body. Spreading req.body let a caller write
      // any column of the row: workspace_id (moving the grievance, and the
      // complainant named in it, into another client's register), submitted_by
      // (rewriting who filed it), closed_at (back-dating a closure the lender
      // report then prints), and reference_no.
      //
      // closed_at is deliberately NOT in this list. It is an audit field and is
      // derived from the status transition below, the same way the create path
      // and the submitter branch above derive it.
      const EDITABLE = ['status', 'resolving_solution', 'risk_significance', 'priority_level',
        'escalation_level', 'nature_type', 'nature_of_grievance', 'issue_description',
        'proposed_resolution', 'deadline', 'date_of_receipt', 'date_of_registration',
        'date_of_acknowledgment', 'next_follow_up_date', 'pdca', 'lesson_learned',
        'follow_up_required', 'community_name', 'complaint_relationship',
        'project_id', 'sub_section_id'];
      payload = {};
      for (const f of EDITABLE) if (req.body[f] !== undefined) payload[f] = req.body[f];
      const badRef = await foreignRef(req, payload, GRV_REFS);
      if (badRef) return res.status(400).json({ error: refMessage(badRef) });

      // An edit has to respect the list too. Six grievances reached the
      // database with made-up categories because only the create route
      // checked, and the old free-text form was still live.
      if (payload.nature_of_grievance !== undefined && payload.nature_of_grievance) {
        const canon = toCanonical(payload.nature_of_grievance);
        if (!canon) {
          return res.status(400).json({
            error: `"${payload.nature_of_grievance}" is not one of the grievance categories. Choose one from the list.`,
          });
        }
        payload.nature_of_grievance = canon;
      }
      if (payload.escalation_level !== undefined && payload.escalation_level) {
        const lvl = toCanonicalLevel(payload.escalation_level);
        if (!lvl) return res.status(400).json({ error: 'That is not one of the escalation levels.' });
        payload.escalation_level = lvl;
      }
    }

    // Closing a grievance means the signed closing form exists. Checked here
    // and not only in the browser, and only on the open -> closed step, so
    // editing an already-closed record is not blocked by it.
    const { data: before } = await req.db
      .from('grievances').select('status').eq('id', req.params.id).single();

    if (payload.status === 'closed') {
      if (before && before.status !== 'closed') {
        const missing = await closingFormMissing(req, req.params.id);
        if (missing) {
          return res.status(400).json({
            error: 'Upload the signed closing form before closing this grievance.',
          });
        }
      }
    }

    // Derived from the transition, never taken from the request: the lender
    // report prints this date, so a caller must not be able to choose it.
    if (payload.status === 'closed' && before && before.status !== 'closed') {
      payload.closed_at = new Date().toISOString();
    }
    if (payload.status === 'open') payload.closed_at = null;

    payload.updated_at = new Date().toISOString();
    delete payload.id; delete payload.reference_no;
    const { data, error } = await req.db
      .from('grievances').update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('PATCH /grievances/:id error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ─────────────────────────────────────────────────────────── grievance forms --
// Two signed papers sit behind every grievance: the form filled in when the
// complaint is received, and the one signed when it is resolved. They share the
// files table and the storage bucket with the check-list evidence, but they go
// through here rather than /files, because a grievance file has to obey the
// auditor's scope -- a lender with Section 3A must not reach Section 1's forms.

const DOC_TYPES = {
  grievance_form: 'Grievance form',
  closing_form:   'Closing form',
};

// The file name request-upload builds: `${doc_type}-${Date.now()}` before the extension.
const ISSUED_FORM_NAME = new RegExp(`^(?:${Object.keys(DOC_TYPES).join('|')})-\\d+$`);

// Loads the grievance and refuses anyone who is not entitled to see it. The
// 404 is deliberate: an out-of-scope grievance should not even be known to
// exist. Returns null when it has already answered.
async function grievanceInScope(req, res) {
  const { data, error } = await req.db
    .from('grievances').select('*').eq('id', req.params.id).single();
  if (error || !data || !isInScope(data, auditorScope(req))) {
    res.status(404).json({ error: 'Not found' });
    return null;
  }
  return data;
}

// Anyone who may file a grievance may attach its paperwork -- the two go
// together, and a field consultant who records a complaint has the signed form
// in hand. Auditors are read-only. Removing a form is narrower: it destroys
// evidence, so it stays with the people who can close a grievance.
// Minting a signed upload URL is a write. Same positive set as filing one:
// an exclusion list here handed the ability to every unnamed role.
const canAttach = req => canWrite(req);
const canRemove = req => ['admin', 'submitter'].includes(req.user.role);

router.get('/:id/forms', async (req, res) => {
  try {
    if (!(await grievanceInScope(req, res))) return;
    const { data, error } = await req.db.from('files')
      .select('id, filename, stored_path, doc_type, uploaded_at, uploaded_by')
      .eq('grievance_id', req.params.id)
      .order('uploaded_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    if (isMissingFormsSchema(err)) return formsSetupRequired(res);
    console.error('GET /grievances/:id/forms error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

router.post('/:id/forms/request-upload', uploadLimit, async (req, res) => {
  try {
    if (!canAttach(req)) return res.status(403).json({ error: 'Not allowed' });
    const g = await grievanceInScope(req, res);
    if (!g) return;

    const { filename, doc_type } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename is required.' });
    if (!DOC_TYPES[doc_type]) return res.status(400).json({ error: 'Choose which form this is.' });

    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      return res.status(400).json({ error: `That file type is not allowed. Use: ${ALLOWED_EXT.join(', ')}` });
    }

    const storedPath = `grievances/${g.id}/${doc_type}-${Date.now()}${ext}`;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(storedPath);
    if (error) throw error;
    res.json({ signedUrl: data.signedUrl, storedPath });
  } catch (err) {
    console.error('POST /grievances/:id/forms/request-upload error:', err);
    res.status(500).json({ error: 'Could not start the upload.' });
  }
});

router.post('/:id/forms/confirm-upload', async (req, res) => {
  try {
    if (!canAttach(req)) return res.status(403).json({ error: 'Not allowed' });
    const g = await grievanceInScope(req, res);
    if (!g) return;

    const { storedPath, filename, doc_type } = req.body;
    if (!storedPath || !filename) return res.status(400).json({ error: 'storedPath and filename are required.' });
    if (!DOC_TYPES[doc_type]) return res.status(400).json({ error: 'Choose which form this is.' });
    // The path is built by request-upload above; refuse anything pointing elsewhere.
    // A prefix check alone let "grievances/<id>/../<other>" through.
    if (!isIssuedPath(storedPath, `grievances/${g.id}`, ISSUED_FORM_NAME)) {
      return res.status(400).json({ error: 'That file does not belong to this grievance.' });
    }
    const problem = await uploadProblem(supabase, storedPath);
    if (problem) return res.status(400).json({ error: problem });

    const { data, error } = await req.db.from('files').insert({
      grievance_id: g.id,
      doc_type,
      filename: String(filename).slice(0, 255),
      stored_path: storedPath,
      uploaded_by: req.user.username,
    }).select('id, filename, doc_type, uploaded_at, uploaded_by').single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    if (isMissingFormsSchema(err)) return formsSetupRequired(res);
    console.error('POST /grievances/:id/forms/confirm-upload error:', err);
    res.status(500).json({ error: 'Could not save the file.' });
  }
});

router.get('/:id/forms/:fileId/download', async (req, res) => {
  try {
    if (!(await grievanceInScope(req, res))) return;
    const { data: file } = await req.db.from('files')
      .select('stored_path, filename').eq('id', req.params.fileId)
      .eq('grievance_id', req.params.id).single();
    if (!file) return res.status(404).json({ error: 'File not found' });
    if (!isSafeStoredPath(file.stored_path)) return res.status(400).json({ error: 'This file record is not valid.' });

    const { data, error } = await supabase.storage
      .from(BUCKET).createSignedUrl(file.stored_path, 300);
    if (error) throw error;
    res.json({ signedUrl: data.signedUrl, filename: file.filename });
  } catch (err) {
    console.error('GET /grievances/:id/forms/:fileId/download error:', err);
    res.status(500).json({ error: 'Could not open the file.' });
  }
});

router.delete('/:id/forms/:fileId', async (req, res) => {
  try {
    if (!canRemove(req)) return res.status(403).json({ error: 'Not allowed' });
    if (!(await grievanceInScope(req, res))) return;

    const { data: file } = await req.db.from('files')
      .select('id, stored_path').eq('id', req.params.fileId)
      .eq('grievance_id', req.params.id).single();
    if (!file) return res.status(404).json({ error: 'File not found' });

    if (isSafeStoredPath(file.stored_path)) await supabase.storage.from(BUCKET).remove([file.stored_path]);
    const { error } = await req.db.from('files').delete().eq('id', file.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /grievances/:id/forms/:fileId error:', err);
    res.status(500).json({ error: 'Could not delete the file.' });
  }
});

// ---------------------------------------------------------------------------
// DELETE grievance — admin only, and archived first.
//
// This used to be permanent: it removed the stored objects from the bucket,
// deleted the row, and let the child rows go by foreign-key cascade. There is no
// audit log in this database, so a deleted grievance left no trace except a hole
// in the reference numbering. For a lender-facing evidence base that is the
// wrong default -- a grievance is the record of something a community reported,
// and the fact that it existed is part of the record whatever the reason for
// removing it.
//
// Two deliberate choices:
//   * The archive write happens BEFORE the delete, and a failed write refuses
//     the delete. A delete that quietly skips the archive while the screen says
//     the evidence is kept is worse than one that fails loudly.
//   * The stored objects are left in the bucket. They are the evidence; their
//     metadata rows do not survive the cascade, so the paths are copied into the
//     archive and the objects stay where those paths point.
// ---------------------------------------------------------------------------
const ARCHIVE = 'grievances_deleted';

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const { data: row, error: readErr } = await req.db.from('grievances')
      .select('*').eq('id', req.params.id).single();
    if (readErr || !row) return res.status(404).json({ error: 'Grievance not found.' });

    const { data: files } = await req.db.from('files')
      .select('id, filename, stored_path, uploaded_at, uploaded_by, doc_type')
      .eq('grievance_id', req.params.id);

    const { error: archErr } = await req.db.from(ARCHIVE).insert({
      grievance_id: row.id,
      reference_no: row.reference_no || null,
      community_name: row.community_name || null,
      status: row.status || null,
      // Text in the archive, so a malformed date in the original cannot make the
      // write fail -- and a failed write blocks the delete.
      date_of_receipt: row.date_of_receipt ? String(row.date_of_receipt) : null,
      project_id: row.project_id || null,
      sub_section_id: row.sub_section_id || null,
      snapshot: row,
      files: files || [],
      deleted_by: req.user?.username || null,
    });
    if (archErr) {
      console.error('DELETE /grievances/:id refused, could not archive:', archErr);
      return res.status(503).json({
        error: 'Nothing was deleted. This grievance could not be archived first, '
          + 'so it has been left where it is. Run scripts/sql/grievances_archive.sql '
          + 'in the Supabase SQL editor, then try again.',
      });
    }

    const { error } = await req.db.from('grievances').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true, archived: true });
  } catch (err) {
    console.error('DELETE /grievances/:id error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// What has been deleted. Admin only, read-only, newest first. An archive nobody
// can open is a backup nobody has tested.
router.get('/deleted/list', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await req.db.from(ARCHIVE)
      .select('archive_id, grievance_id, reference_no, community_name, status, date_of_receipt, files, deleted_at, deleted_by')
      .order('deleted_at', { ascending: false })
      .limit(Math.min(parseInt(req.query.limit, 10) || 200, 1000));
    if (error) {
      // Say which of the two it is. "Not set up yet" and "broken" need different
      // actions from whoever is reading.
      return res.status(503).json({
        error: 'The deleted-grievance archive is not available. If it has not been '
          + 'created yet, run scripts/sql/grievances_archive.sql in the Supabase SQL editor.',
        detail: error.message,
      });
    }
    res.json((data || []).map(r => ({
      ...r,
      attachments: Array.isArray(r.files) ? r.files.length : 0,
      files: undefined,
    })));
  } catch (err) {
    console.error('GET /grievances/deleted/list error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// One archived grievance in full, including every column it had. Admin only.
router.get('/deleted/:archiveId', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await req.db.from(ARCHIVE)
      .select('*').eq('archive_id', req.params.archiveId).single();
    if (error || !data) return res.status(404).json({ error: 'Not in the archive.' });
    res.json(data);
  } catch (err) {
    console.error('GET /grievances/deleted/:archiveId error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

module.exports = router;
