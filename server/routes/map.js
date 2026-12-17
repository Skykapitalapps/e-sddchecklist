const express = require('express');
const supabase = require('../db');
const { requireAuth, requireModule, isReadOnly } = require('../auth');
const { geometryProblem } = require('../geometry');
const { perUserLimit } = require('../limits');
const router = express.Router();

router.use(requireAuth);
router.use(requireModule('map'));

const TYPES = ['road', 'extraction', 'facility', 'facility_area'];

// Category-locked field consultants: their submissions are forced to this category/colour
const ROLE_CATEGORY = {
  consultant_env:      { category: 'Environmental',     color: '#22c55e' },
  consultant_social:   { category: 'Social',            color: '#3b82f6' },
  consultant_heritage: { category: 'Cultural Heritage', color: '#f59e0b' },
  consultant_hs:       { category: 'Health & Safety',   color: '#ef4444' },
};
// Field consultants may only CREATE (their own category points); editing/deleting
// existing features is limited to admin / construction / full consultant.
const CREATE_ROLES = ['admin', 'construction', 'consultant', ...Object.keys(ROLE_CATEGORY)];
const EDIT_ROLES = ['admin', 'construction', 'consultant'];

// Field accounts (consultant_env, _social, ...) only capture points. The role
// guide gives them no map access, so they see the features they created
// themselves -- their capture history -- and nothing else of the workspace.
const isFieldAccount = req => Boolean(ROLE_CATEGORY[req.user?.role]);

// Text lengths. Unbounded fields let one account store rows near the 2 MB
// request limit, and the map loads every row on every visit.
const LIMITS = { project: 200, name: 200, category: 100, color: 32, notes: 2000 };
function textProblem(payload) {
  for (const [field, max] of Object.entries(LIMITS)) {
    const v = payload[field];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') return `${field} must be text.`;
    if (v.length > max) return `${field} is too long (max ${max} characters).`;
  }
  // The colour is written into a style="" attribute by the map's markers and
  // popups. HTML escaping does not stop `red;background:url(...)` there, so only
  // a plain hex colour is accepted -- every stored feature already is one.
  if (payload.color != null && payload.color !== '' && !/^#[0-9a-fA-F]{3,8}$/.test(payload.color)) {
    return 'color must be a hex colour such as #FFD400.';
  }
  return null;
}

// Writes per signed-in user: generous for field capture, a brake on a script.
const writeLimit = perUserLimit({ windowMs: 60 * 1000, max: 120,
  message: 'Too many map changes in a short time. Wait a minute and try again.' });

// The feature a comment hangs off, through the scoped client: it must be in
// the caller's workspace and, for a field account, one they created.
async function visibleFeature(req, id) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  let q = req.db.from('map_features').select('id, created_by').eq('id', n);
  if (isFieldAccount(req)) q = q.eq('created_by', req.user.username);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data;
}

// GET all features (optionally filtered by project)
router.get('/', async (req, res) => {
  try {
    const { project } = req.query;
    let q = req.db.from('map_features').select('*').order('created_at', { ascending: true });
    if (project) q = q.eq('project', String(project));
    if (isFieldAccount(req)) q = q.eq('created_by', req.user.username);
    const { data, error } = await q;
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('GET /map error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST create a feature (admin or construction roles)
router.post('/', writeLimit, async (req, res) => {
  try {
    if (!CREATE_ROLES.includes(req.user?.role))
      return res.status(403).json({ error: 'Forbidden' });

    let { project, type, name, category, notes, color, coordinates } = req.body || {};
    const tooLong = textProblem({ project, name, category, notes, color });
    if (tooLong) return res.status(400).json({ error: tooLong });
    project = (project || '').trim();
    name = (name || '').trim();
    if (!project || !name) return res.status(400).json({ error: 'Project and name are required.' });
    if (!TYPES.includes(type)) return res.status(400).json({ error: 'Invalid feature type.' });

    // Category-locked consultants can only create extraction points in their own category/colour
    const lock = ROLE_CATEGORY[req.user?.role];
    if (lock) { type = 'extraction'; category = lock.category; color = lock.color; }

    // The shape must be one the map can draw for this type (geometry.js).
    const badShape = geometryProblem(type, coordinates);
    if (badShape) return res.status(400).json({ error: badShape });

    const payload = {
      project, type, name,
      category: (category || '').trim() || null,
      notes: (notes || '').trim() || null,
      color: color || null,
      coordinates,
      created_by: req.user.username,
    };
    const { data, error } = await req.db.from('map_features').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /map error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// PATCH update a feature
router.patch('/:id', writeLimit, async (req, res) => {
  try {
    if (!EDIT_ROLES.includes(req.user?.role))
      return res.status(403).json({ error: 'Forbidden' });
    const allowed = ['project', 'type', 'name', 'category', 'notes', 'color', 'coordinates'];
    const payload = { updated_at: new Date().toISOString() };
    for (const k of allowed) if (req.body[k] !== undefined) payload[k] = req.body[k];

    const tooLong = textProblem(payload);
    if (tooLong) return res.status(400).json({ error: tooLong });
    if (payload.type !== undefined && !TYPES.includes(payload.type))
      return res.status(400).json({ error: 'Invalid feature type.' });
    // A new shape, or a new type, must still make a drawable feature: check the
    // shape against the type it will have after the update.
    if (payload.type !== undefined || payload.coordinates !== undefined) {
      const { data: current } = await req.db.from('map_features')
        .select('type, coordinates').eq('id', req.params.id).maybeSingle();
      if (!current) return res.status(404).json({ error: 'Feature not found.' });
      const badShape = geometryProblem(payload.type ?? current.type, payload.coordinates ?? current.coordinates);
      if (badShape) return res.status(400).json({ error: badShape });
    }
    const { data, error } = await req.db
      .from('map_features').update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('PATCH /map error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// DELETE a feature
router.delete('/:id', async (req, res) => {
  try {
    if (!EDIT_ROLES.includes(req.user?.role))
      return res.status(403).json({ error: 'Forbidden' });
    const { error } = await req.db.from('map_features').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /map error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ── Comments on a feature (extra details). ──
// Anyone with the map may read them; read-only roles (viewer) may not post.
// Either way the feature must be one the caller can see: in their workspace,
// and for a field account one of their own.
router.get('/:id/comments', async (req, res) => {
  try {
    if (!(await visibleFeature(req, req.params.id))) return res.status(404).json({ error: 'Feature not found.' });
    const { data, error } = await req.db
      .from('feature_comments').select('*').eq('feature_id', req.params.id)
      .order('created_at', { ascending: true });
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('GET /map/:id/comments error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

router.post('/:id/comments', writeLimit, async (req, res) => {
  try {
    if (isReadOnly(req)) return res.status(403).json({ error: 'This account is read-only.' });
    const body = (typeof req.body?.body === 'string' ? req.body.body : '').trim();
    if (!body) return res.status(400).json({ error: 'Comment is required.' });
    if (body.length > 2000) return res.status(400).json({ error: 'Comment too long.' });
    const feature = await visibleFeature(req, req.params.id);
    if (!feature) return res.status(404).json({ error: 'Feature not found.' });
    const { data, error } = await req.db
      .from('feature_comments')
      .insert({ feature_id: feature.id, username: req.user.username, body })
      .select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /map/:id/comments error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

module.exports = router;
