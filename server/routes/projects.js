// ---------------------------------------------------------------------------
// The project registry: ONE list of projects and sub-sections for the whole
// app -- ESG check-list, grievances, construction and user scoping all read it.
//
// The tables are still named grv_* because 272 grievances hang off them; the
// name is historical, the list is shared. Mounted at both /api/projects and
// /api/grv-projects so existing callers keep working.
// ---------------------------------------------------------------------------
const express = require('express');
const supabase = require('../db');
const { requireAuth, requireAdmin, requireModule } = require('../auth');
const { auditorScope } = require('../scope');
const { inWorkspace } = require('../workspace');
const router = express.Router();

router.use(requireAuth);
// The project and sub-section list exists for the grievance register. ESG Global
// is confined to the Global ESG Dashboard, which does not read it -- the
// dashboard's own feed carries the section names it needs.
router.use(requireModule('projects'));

const clean = v => (typeof v === 'string' ? v.trim() : v) || null;

router.get('/', async (req, res) => {
  try {
    const { data, error } = await req.db
      .from('grv_projects').select('*, grv_sub_sections(*)').order('id');
    if (error) throw error;

    const withSubs = (data || []).map(p => ({
      ...p,
      // The embed is not narrowed by the workspace filter, so a sub-section that
      // another client attached to this project would show here. Keep only
      // the caller's own.
      grv_sub_sections: (p.grv_sub_sections || []).filter(sub => inWorkspace(sub, req))
        .sort((a, b) => a.id - b.id),
    }));

    // Auditor (lender) accounts only see the projects and sections granted to them
    const scope = auditorScope(req);
    if (!scope) return res.json(withSubs);

    const visible = withSubs.reduce((acc, p) => {
      const wholeProject = scope.projectIds.includes(p.id);
      const subs = p.grv_sub_sections.filter(s => wholeProject || scope.subSectionIds.includes(s.id));
      if (wholeProject || subs.length) acc.push({ ...p, grv_sub_sections: subs });
      return acc;
    }, []);
    res.json(visible);
  } catch (err) {
    console.error('GET /projects error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

router.post('/', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Project name is required.' });
    const { data, error } = await req.db.from('grv_projects').insert({ name }).select().single();
    if (error) throw error;
    res.status(201).json({ ...data, grv_sub_sections: [] });
  } catch (err) {
    console.error('POST /projects error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

router.patch('/:id', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Project name is required.' });
    const { data: before } = await req.db.from('grv_projects')
      .select('name').eq('id', req.params.id).single();
    const { data, error } = await req.db
      .from('grv_projects').update({ name }).eq('id', req.params.id).select().single();
    if (error) throw error;
    // Construction rows reference the project by name, so carry the rename
    // across or the two lists silently drift apart.
    if (before?.name && before.name !== name) {
      await req.db.from('construction_progress').update({ project: name }).eq('project', before.name);
    }
    res.json(data);
  } catch (err) {
    console.error('PATCH /projects error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// Counts what would be lost, so deleting a project in use is refused rather
// than silently orphaning grievances or check-list items.
async function projectUsage(req, projectId) {
  const [g, i, r] = await Promise.all([
    req.db.from('grievances').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
    req.db.from('esg_checklist_items').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
    req.db.from('esg_registers').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
  ]);
  return {
    grievances: g.error ? 0 : (g.count || 0),
    items:      i.error ? 0 : (i.count || 0),
    registers:  r.error ? 0 : (r.count || 0),
  };
}

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const use = await projectUsage(req, req.params.id);
    const blockers = [];
    if (use.grievances) blockers.push(`${use.grievances} grievance${use.grievances !== 1 ? 's' : ''}`);
    if (use.items)      blockers.push(`${use.items} check-list item${use.items !== 1 ? 's' : ''}`);
    if (use.registers)  blockers.push(`${use.registers} ESAP/RFI${use.registers !== 1 ? 's' : ''}`);
    if (blockers.length) {
      return res.status(409).json({
        error: `This project still has ${blockers.join(' and ')}. Move or delete those first.`,
      });
    }
    await req.db.from('grv_sub_sections').delete().eq('project_id', req.params.id);
    const { error } = await req.db.from('grv_projects').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /projects error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ------------------------------------------------------------ sub-sections --
router.post('/:id/sub-sections', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Sub-section name is required.' });
    // The parent must be one of the caller's own projects. A sub-section filed
    // under another client's project showed up -- with a name the caller chose --
    // in that client's project list.
    const { data: parent } = await req.db.from('grv_projects')
      .select('id').eq('id', Number(req.params.id) || -1).maybeSingle();
    if (!parent) return res.status(404).json({ error: 'Project not found.' });
    const { data, error } = await req.db.from('grv_sub_sections')
      .insert({ name, project_id: parent.id }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST sub-section error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

router.patch('/sub-sections/:subId', requireAdmin, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ error: 'Sub-section name is required.' });
    const { data: before } = await req.db.from('grv_sub_sections')
      .select('name').eq('id', req.params.subId).single();
    const { data, error } = await req.db.from('grv_sub_sections')
      .update({ name }).eq('id', req.params.subId).select().single();
    if (error) throw error;
    if (before?.name && before.name !== name) {
      await req.db.from('construction_progress').update({ sub_section: name }).eq('sub_section', before.name);
    }
    res.json(data);
  } catch (err) {
    console.error('PATCH sub-section error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

async function deleteSubSection(req, res) {
  try {
    const id = req.params.subId;
    const [g, i] = await Promise.all([
      req.db.from('grievances').select('id', { count: 'exact', head: true }).eq('sub_section_id', id),
      req.db.from('esg_checklist_items').select('id', { count: 'exact', head: true }).eq('sub_section_id', id),
    ]);
    const used = (g.error ? 0 : g.count || 0) + (i.error ? 0 : i.count || 0);
    if (used) {
      return res.status(409).json({
        error: `${used} record${used !== 1 ? 's' : ''} still use this sub-section. Move them first, or they would lose their section.`,
      });
    }
    const { error } = await req.db.from('grv_sub_sections').delete().eq('id', id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE sub-section error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
}

// Both spellings: the grievance settings page uses the nested one.
router.delete('/:id/sub-sections/:subId', requireAdmin, deleteSubSection);
router.delete('/sub-sections/:subId', requireAdmin, deleteSubSection);

module.exports = router;
