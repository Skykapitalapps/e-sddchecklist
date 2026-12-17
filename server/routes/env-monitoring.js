const express = require('express');
const { requireAuth, requireAdmin, requireModule } = require('../auth');
const { foreignRef } = require('../workspace');
const router = express.Router();

// A sample's project and section are shown by name in GET /samples, through an
// embed the workspace filter does not reach: both must be the caller's own.
const REFS = { project_id: 'grv_projects', sub_section_id: 'grv_sub_sections' };
async function refuseForeign(req, res, body) {
  const bad = await foreignRef(req, body, REFS);
  if (!bad) return false;
  res.status(400).json({ error: bad === 'project_id' ? 'Unknown project.' : 'Unknown section.' });
  return true;
}

router.use(requireAuth);
// Confined roles never reach the monitoring module
router.use(requireModule('env-monitoring'));

const DOMAINS = ['air_quality', 'noise', 'groundwater', 'top_soil', 'bottom_soil'];

function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ── Parameters ──────────────────────────────────────────────────────────────

// GET parameters of a domain (the table's columns + limits)
router.get('/parameters', async (req, res) => {
  try {
    const { domain } = req.query;
    let q = req.db.from('env_parameters').select('*')
      .order('sort_order', { ascending: true }).order('id', { ascending: true });
    if (domain) q = q.eq('domain', domain);
    const { data, error } = await q;
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('GET /env-monitoring/parameters error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST new parameter — admin only (the template evolves over time)
router.post('/parameters', requireAdmin, async (req, res) => {
  try {
    let { domain, name, unit, limit_value, sort_order } = req.body;
    name = (name || '').trim();
    if (!DOMAINS.includes(domain) || !name)
      return res.status(400).json({ error: 'A valid domain and a parameter name are required.' });

    const payload = {
      domain, name,
      unit: (unit || '').trim() || null,
      limit_value: num(limit_value),
      sort_order: num(sort_order) ?? 0,
    };
    const { data, error } = await req.db.from('env_parameters').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /env-monitoring/parameters error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// PATCH parameter (rename, change limit) — admin only
router.patch('/parameters/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = ['name', 'unit', 'limit_value', 'sort_order'];
    const payload = {};
    for (const k of allowed) if (req.body[k] !== undefined) payload[k] = req.body[k];
    if (payload.limit_value !== undefined) payload.limit_value = num(payload.limit_value);
    const { data, error } = await req.db
      .from('env_parameters').update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error('PATCH /env-monitoring/parameters error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// DELETE parameter — admin only (cascades to its values)
router.delete('/parameters/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await req.db.from('env_parameters').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /env-monitoring/parameters error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ── Samples (readings) ──────────────────────────────────────────────────────

// GET samples of a domain with their values, filterable
router.get('/samples', async (req, res) => {
  try {
    const { domain, project_id, sub_section_id, period, station } = req.query;
    if (!DOMAINS.includes(domain))
      return res.status(400).json({ error: 'A valid domain is required.' });

    let q = req.db.from('env_samples')
      .select('*, grv_projects(name), grv_sub_sections(name)')
      .eq('domain', domain)
      .order('station', { ascending: true });
    if (project_id)     q = q.eq('project_id', project_id);
    if (sub_section_id) q = q.eq('sub_section_id', sub_section_id);
    if (period)         q = q.eq('period', period);
    if (station)        q = q.eq('station', station);

    const { data: samples, error } = await q;
    if (error) throw error;

    // Attach values. env_values has no workspace column; it is reached only
    // through the ids of samples the caller may see.
    const byId = {};
    const ids = (samples || []).map(s => s.id);
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      if (!chunk.length) break;
      const { data: vals, error: vErr } = await req.db
        .from('env_values').select('*').in('sample_id', chunk);
      if (vErr) throw vErr;
      for (const v of vals || []) {
        (byId[v.sample_id] = byId[v.sample_id] || {})[v.parameter_id] =
          v.value !== null ? v.value : v.value_text;
      }
    }

    const enriched = (samples || []).map(s => ({
      ...s,
      project_name:     s.grv_projects?.name,
      sub_section_name: s.grv_sub_sections?.name,
      grv_projects: undefined,
      grv_sub_sections: undefined,
      values: byId[s.id] || {},
    }));
    res.json(enriched);
  } catch (err) {
    console.error('GET /env-monitoring/samples error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// Writes the values map { parameter_id: value } of one sample.
async function writeValues(req, sampleId, values) {
  await req.db.from('env_values').delete().eq('sample_id', sampleId);
  const rows = [];
  for (const [pid, raw] of Object.entries(values || {})) {
    if (raw === '' || raw === null || raw === undefined) continue;
    const n = num(raw);
    rows.push({
      sample_id: sampleId,
      parameter_id: parseInt(pid),
      value: n,
      value_text: n === null ? String(raw).slice(0, 120) : null,
    });
  }
  if (rows.length) {
    const { error } = await req.db.from('env_values').insert(rows);
    if (error) throw error;
  }
}

// POST new sample — admin only
router.post('/samples', requireAdmin, async (req, res) => {
  try {
    let { domain, period, project_id, sub_section_id, station, latitude, longitude,
          zone_type, texture, machines, values } = req.body;
    period = (period || '').trim();
    station = (station || '').trim();
    if (!DOMAINS.includes(domain) || !period || !station)
      return res.status(400).json({ error: 'Domain, period and station are required.' });
    if (await refuseForeign(req, res, req.body)) return;

    const payload = {
      domain, period, station,
      project_id:     project_id ? parseInt(project_id) : null,
      sub_section_id: sub_section_id ? parseInt(sub_section_id) : null,
      latitude:  num(latitude),
      longitude: num(longitude),
      zone_type: (zone_type || '').trim() || null,
      texture:   (texture || '').trim() || null,
      machines:  (machines || '').trim() || null,
      created_by: req.user.username,
    };
    const { data, error } = await req.db.from('env_samples').insert(payload).select().single();
    if (error) throw error;
    await writeValues(req, data.id, values);
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /env-monitoring/samples error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// PATCH sample — admin only
router.patch('/samples/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = ['period', 'project_id', 'sub_section_id', 'station',
                     'latitude', 'longitude', 'zone_type', 'texture', 'machines'];
    const payload = { updated_at: new Date().toISOString() };
    for (const k of allowed) if (req.body[k] !== undefined) payload[k] = req.body[k];
    if (payload.latitude !== undefined)  payload.latitude = num(payload.latitude);
    if (payload.longitude !== undefined) payload.longitude = num(payload.longitude);
    if (await refuseForeign(req, res, payload)) return;
    const { data, error } = await req.db
      .from('env_samples').update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    if (req.body.values !== undefined) await writeValues(req, data.id, req.body.values);
    res.json(data);
  } catch (err) {
    console.error('PATCH /env-monitoring/samples error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// DELETE sample — admin only (values cascade)
router.delete('/samples/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await req.db.from('env_samples').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /env-monitoring/samples error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ── Campagne trimestrielle ──────────────────────────────────────────────────
// Les mesures se font par trimestre, sur les mêmes points qu'à la baseline.
// L'écran de saisie ne redemande donc pas les stations : il reprend celles de
// l'ESIA pour la section choisie, et l'utilisateur ne tape que des chiffres.

const BASELINE_PERIOD = 'ESIA Baseline';

// Fin du trimestre, qui sert de date de campagne. Le dashboard compte les
// dépassements dans une fenêtre de dates, donc une étiquette seule ne suffit
// pas : « Q1 2027 » s'enregistre avec 2027-03-31 derrière.
function quarterEnd(period) {
  const m = /^Q([1-4])\s+(\d{4})$/.exec(String(period || '').trim());
  if (!m) return null;
  const q = Number(m[1]), y = m[2];
  return `${y}-${['03-31', '06-30', '09-30', '12-31'][q - 1]}`;
}

// La grille : les paramètres du milieu, les stations de la section, et les
// valeurs déjà saisies pour ce trimestre s'il y en a.
router.get('/campaign/grid', async (req, res) => {
  try {
    const { domain, sub_section_id, period } = req.query;
    if (!DOMAINS.includes(domain)) return res.status(400).json({ error: 'Choisir un milieu.' });

    const [{ data: parameters }, { data: samples }] = await Promise.all([
      req.db.from('env_parameters')
        .select('id, name, unit, limit_value, limit_min, limit_max, limit_source,'
              + ' baseline_min, baseline_avg, baseline_max, baseline_confidence, sort_order')
        .eq('domain', domain).order('sort_order'),
      req.db.from('env_samples')
        .select('id, station, period, latitude, longitude, zone_type, texture, machines')
        .eq('domain', domain)
        .eq('sub_section_id', parseInt(sub_section_id) || 0),
    ]);

    // Une station par nom : elle se répète à chaque campagne.
    const stations = new Map();
    (samples || []).forEach(s => {
      if (!stations.has(s.station)) stations.set(s.station, {
        station: s.station, latitude: s.latitude, longitude: s.longitude,
        zone_type: s.zone_type, texture: s.texture, machines: s.machines, sample_id: null,
      });
    });

    // Ce qui est déjà saisi pour le trimestre demandé.
    const current = (samples || []).filter(s => s.period === period);
    current.forEach(s => { if (stations.has(s.station)) stations.get(s.station).sample_id = s.id; });

    const values = {};
    if (current.length) {
      const { data: vals } = await req.db.from('env_values')
        .select('sample_id, parameter_id, value, value_text')
        .in('sample_id', current.map(s => s.id));
      (vals || []).forEach(v => {
        values[v.sample_id] = values[v.sample_id] || {};
        values[v.sample_id][v.parameter_id] = v.value ?? v.value_text;
      });
    }

    res.json({
      parameters: parameters || [],
      stations: [...stations.values()],
      values,
      baseline_period: BASELINE_PERIOD,
    });
  } catch (err) {
    console.error('GET /env-monitoring/campaign/grid error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// Enregistre la grille d'un trimestre : un prélèvement par station, ses valeurs.
router.post('/campaign', requireAdmin, async (req, res) => {
  try {
    const { domain, period, project_id, sub_section_id, rows } = req.body;
    if (!DOMAINS.includes(domain)) return res.status(400).json({ error: 'Choisir un milieu.' });
    const label = String(period || '').trim();
    const date = quarterEnd(label);
    if (!date) return res.status(400).json({ error: 'Le trimestre doit s’écrire « Q1 2027 ».' });
    if (await refuseForeign(req, res, req.body)) return;

    const subId = sub_section_id ? parseInt(sub_section_id) : null;
    let saved = 0;

    for (const row of rows || []) {
      const station = String(row.station || '').trim();
      if (!station) continue;

      // Une seule fiche par station et par trimestre : resaisir corrige au
      // lieu de créer un doublon que personne ne verrait.
      let q = req.db.from('env_samples').select('id')
        .eq('domain', domain).eq('period', label).eq('station', station);
      q = subId ? q.eq('sub_section_id', subId) : q.is('sub_section_id', null);
      const { data: found } = await q.maybeSingle();

      let sampleId = found?.id;
      if (!sampleId) {
        const { data, error } = await req.db.from('env_samples').insert({
          domain, period: label, campaign_date: date, station,
          project_id: project_id ? parseInt(project_id) : null,
          sub_section_id: subId,
          latitude: num(row.latitude), longitude: num(row.longitude),
          zone_type: (row.zone_type || '').trim() || null,
          texture: (row.texture || '').trim() || null,
          machines: (row.machines || '').trim() || null,
          created_by: req.user.username,
        }).select('id').single();
        if (error) throw error;
        sampleId = data.id;
      } else {
        await req.db.from('env_samples')
          .update({ campaign_date: date, updated_at: new Date().toISOString() })
          .eq('id', sampleId);
      }

      await writeValues(req, sampleId, row.values);
      saved++;
    }

    res.json({ saved, period: label, campaign_date: date });
  } catch (err) {
    console.error('POST /env-monitoring/campaign error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

module.exports = router;
