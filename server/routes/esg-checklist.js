const express = require('express');
const supabase = require('../db');
const { requireAuth, requireAdmin, denyAuditor } = require('../auth');
const router = express.Router();

router.use(requireAuth);
router.use(denyAuditor);

const STATUSES   = ['not_started', 'in_progress', 'submitted', 'complete', 'na'];
const PRIORITIES = ['low', 'medium', 'high'];

// The tables only exist once scripts/create-esg-checklist.sql has been run.
// Say so plainly instead of a generic 500, so the UI can tell the user what to do.
const isMissingTable = err => String(err?.message || '').includes('Could not find the table');
function fail(res, err, where) {
  if (isMissingTable(err)) {
    return res.status(503).json({ error: 'setup_required', message: 'Run scripts/create-esg-checklist.sql in the Supabase SQL Editor to finish setting up the ESG check-list.' });
  }
  console.error(`${where} error:`, err);
  return res.status(500).json({ error: 'An internal error occurred' });
}

const clean = v => (typeof v === 'string' ? v.trim() : v) || null;
const intOrNull = v => { const n = parseInt(v); return Number.isInteger(n) ? n : null; };
const today = () => new Date().toISOString().slice(0, 10);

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

// ---------------------------------------------------------------- projects --
router.get('/projects', async (req, res) => {
  try {
    const [projRes, itemRes] = await Promise.all([
      supabase.from('esg_projects').select('*, esg_sub_sections(*)').order('sort_order').order('id'),
      supabase.from('esg_checklist_items').select('project_id, sub_section_id, status, deadline'),
    ]);
    if (projRes.error) throw projRes.error;
    if (itemRes.error) throw itemRes.error;

    const items = itemRes.data || [];
    const result = (projRes.data || []).map(p => {
      const own = items.filter(i => i.project_id === p.id);
      const subs = (p.esg_sub_sections || [])
        .slice()
        .sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id))
        .map(s => ({ ...s, ...summarise(own.filter(i => i.sub_section_id === s.id)) }));
      const { esg_sub_sections, ...rest } = p;
      return { ...rest, sub_sections: subs, ...summarise(own) };
    });
    res.json(result);
  } catch (err) {
    fail(res, err, 'GET /esg-checklist/projects');
  }
});

router.post('/projects', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Project name is required.' });
    const { data, error } = await supabase.from('esg_projects')
      .insert({ name, description: clean(req.body.description) }).select().single();
    if (error) throw error;
    res.status(201).json({ ...data, sub_sections: [], ...summarise([]) });
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/projects');
  }
});

router.patch('/projects/:id', requireAdmin, async (req, res) => {
  try {
    const payload = {};
    if (req.body.name !== undefined) {
      if (!clean(req.body.name)) return res.status(400).json({ error: 'Project name is required.' });
      payload.name = clean(req.body.name);
    }
    if (req.body.description !== undefined) payload.description = clean(req.body.description);
    if (!Object.keys(payload).length) return res.status(400).json({ error: 'Nothing to update.' });
    const { data, error } = await supabase.from('esg_projects')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/projects');
  }
});

// Deleting a project removes its sub-sections and items (DB cascade).
router.delete('/projects/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await supabase.from('esg_projects').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE /esg-checklist/projects');
  }
});

// ------------------------------------------------------------ sub-sections --
router.post('/projects/:id/sub-sections', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Sub-section name is required.' });
    const { data, error } = await supabase.from('esg_sub_sections')
      .insert({ project_id: parseInt(req.params.id), name }).select().single();
    if (error) throw error;
    res.status(201).json({ ...data, ...summarise([]) });
  } catch (err) {
    fail(res, err, 'POST sub-section');
  }
});

router.patch('/sub-sections/:id', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Sub-section name is required.' });
    const { data, error } = await supabase.from('esg_sub_sections')
      .update({ name }).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH sub-section');
  }
});

// Items keep their project and simply lose the sub-section link (DB SET NULL).
router.delete('/sub-sections/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await supabase.from('esg_sub_sections').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE sub-section');
  }
});

// -------------------------------------------------------------- categories --
router.get('/categories', async (req, res) => {
  try {
    const { data, error } = await supabase.from('esg_categories')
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
    const { data, error } = await supabase.from('esg_categories')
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
    const { error } = await supabase.from('esg_categories').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE category');
  }
});

// ------------------------------------------------------------------- items --
router.get('/items', async (req, res) => {
  try {
    const { project_id, sub_section_id, category, status, assigned_to, search, due } = req.query;

    let q = supabase.from('esg_checklist_items')
      .select('*, esg_projects(name), esg_sub_sections(name)')
      .order('deadline', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });

    if (project_id) q = q.eq('project_id', project_id);
    // Comma-separated lists come from the multi-select filters
    if (sub_section_id) {
      const ids = String(sub_section_id).split(',').map(n => parseInt(n)).filter(Number.isInteger);
      if (ids.length > 1)        q = q.in('sub_section_id', ids);
      else if (ids.length === 1) q = q.eq('sub_section_id', ids[0]);
    }
    if (category) {
      const list = String(category).split(',').filter(Boolean);
      if (list.length > 1)        q = q.in('category', list);
      else if (list.length === 1) q = q.eq('category', list[0]);
    }
    if (status)      q = q.eq('status', status);
    if (assigned_to) q = q.eq('assigned_to', assigned_to);

    const { data, error } = await q;
    if (error) throw error;

    const day = today();
    let rows = (data || []).map(i => {
      const { esg_projects, esg_sub_sections, ...rest } = i;
      return {
        ...rest,
        project_name:     esg_projects?.name,
        sub_section_name: esg_sub_sections?.name,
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

router.post('/items', requireAdmin, async (req, res) => {
  try {
    const title = clean(req.body.title);
    const projectId = intOrNull(req.body.project_id);
    if (!title)     return res.status(400).json({ error: 'Item title is required.' });
    if (!projectId) return res.status(400).json({ error: 'Please choose a project.' });

    const status = STATUSES.includes(req.body.status) ? req.body.status : 'not_started';
    const payload = {
      project_id:     projectId,
      sub_section_id: intOrNull(req.body.sub_section_id),
      category:       clean(req.body.category),
      reference:      clean(req.body.reference),
      title,
      description:    clean(req.body.description),
      status,
      priority:       PRIORITIES.includes(req.body.priority) ? req.body.priority : 'medium',
      deadline:       clean(req.body.deadline),
      assigned_to:    clean(req.body.assigned_to),
      comments:       clean(req.body.comments),
      completed_at:   status === 'complete' ? new Date().toISOString() : null,
      created_by:     req.user.username,
    };
    const { data, error } = await supabase.from('esg_checklist_items').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    fail(res, err, 'POST /esg-checklist/items');
  }
});

router.patch('/items/:id', requireAdmin, async (req, res) => {
  try {
    const payload = { updated_at: new Date().toISOString() };
    for (const f of ['category', 'reference', 'description', 'deadline', 'assigned_to', 'comments']) {
      if (req.body[f] !== undefined) payload[f] = clean(req.body[f]);
    }
    if (req.body.title !== undefined) {
      if (!clean(req.body.title)) return res.status(400).json({ error: 'Item title is required.' });
      payload.title = clean(req.body.title);
    }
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

    const { data, error } = await supabase.from('esg_checklist_items')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    fail(res, err, 'PATCH /esg-checklist/items');
  }
});

router.delete('/items/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await supabase.from('esg_checklist_items').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    fail(res, err, 'DELETE /esg-checklist/items');
  }
});

module.exports = router;
