// Imports the environmental monitoring Excel template into Supabase.
//
// Usage:  node scripts/import-env-monitoring.js "C:\path\to\Environnemental Compliance_PowerBI_Ready.xlsx" [--force]
//
// Reads the 5 data sheets (Air_Quality, Noise, Groundwater, Top_Soil, Bottom_Soil),
// creates the parameters (with their limits from the "Limits"/"Treshhold" rows)
// and the readings. Placeholder rows where every value is 0 (future quarters not
// yet measured) are skipped. Run again with --force after clearing a domain if
// you need to re-import it.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const XLSX = require('xlsx');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

const SHEETS = [
  { sheet: 'Air_Quality', domain: 'air_quality',
    meta: ['Period','Project','Sub-Section','Station','Machines','Coordinates','Latitude','Longitude'], skip: [] },
  { sheet: 'Noise', domain: 'noise',
    meta: ['Period','Project','Sub-Section','Station','Zone_Type','Latitude','Longitude'],
    skip: ['IFC_Day_Limit','IFC_Night_Limit'] },
  { sheet: 'Groundwater', domain: 'groundwater',
    meta: ['Period','Project','Sub-Section','Station','Latitude','Longitude'], skip: [] },
  { sheet: 'Top_Soil', domain: 'top_soil',
    meta: ['Period','Project','Sub-Section','Station','Latitude','Longitude','Texture'], skip: [] },
  { sheet: 'Bottom_Soil', domain: 'bottom_soil',
    meta: ['Project','Sub-Section','Period','Station','Latitude','Longitude','Texture'], skip: [] },
];

const LIMIT_PERIODS = ['limits', 'treshhold', 'threshold'];

// Parses "PM2.5 (µg/m³)" -> unit "µg/m³"
function parseUnit(header) {
  const m = header.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : null;
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Matching key for project/sub-section names: case, hyphens and extra spaces
// don't count ("Sokoto-Badagry" must match the registry's "Sokoto Badagry").
function nameKey(v) {
  return String(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function run() {
  const file = process.argv[2];
  const force = process.argv.includes('--force');
  if (!file) { console.error('Usage: node scripts/import-env-monitoring.js <xlsx path> [--force]'); process.exit(1); }

  const wb = XLSX.readFile(file);

  // Project / sub-section registry
  const { data: projects, error: pErr } = await supabase
    .from('grv_projects').select('*, grv_sub_sections(*)');
  if (pErr) throw pErr;
  const projMap = new Map(); // lower name -> { id, subs: Map(lower name -> id) }
  for (const p of projects || []) {
    projMap.set(nameKey(p.name), {
      id: p.id,
      subs: new Map((p.grv_sub_sections || []).map(s => [nameKey(s.name), s.id])),
    });
  }

  async function projectId(name) {
    if (!name) return null;
    const key = nameKey(name);
    if (projMap.has(key)) return projMap.get(key).id;
    const { data, error } = await supabase.from('grv_projects')
      .insert({ name: String(name).trim() }).select().single();
    if (error) throw error;
    console.log(`  + created project "${data.name}"`);
    projMap.set(key, { id: data.id, subs: new Map() });
    return data.id;
  }

  async function subSectionId(projName, name) {
    if (!projName || !name) return null;
    const pid = await projectId(projName);
    const proj = projMap.get(nameKey(projName));
    const key = nameKey(name);
    if (proj.subs.has(key)) return proj.subs.get(key);
    const { data, error } = await supabase.from('grv_sub_sections')
      .insert({ project_id: pid, name: String(name).trim() }).select().single();
    if (error) throw error;
    console.log(`  + created sub-section "${data.name}"`);
    proj.subs.set(key, data.id);
    return data.id;
  }

  for (const cfg of SHEETS) {
    const ws = wb.Sheets[cfg.sheet];
    if (!ws) { console.log(`\nSheet "${cfg.sheet}" not found — skipped`); continue; }

    // Idempotence guard: don't double-import a domain
    const { count } = await supabase.from('env_samples')
      .select('id', { count: 'exact', head: true }).eq('domain', cfg.domain);
    if (count > 0 && !force) {
      console.log(`\n${cfg.sheet}: ${count} readings already in DB — skipped (use --force to import anyway)`);
      continue;
    }

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    const headers = rows[0].map(h => (h === null ? '' : String(h).trim()));
    const paramCols = []; // { col, name }
    headers.forEach((h, i) => {
      if (h && !cfg.meta.includes(h) && !cfg.skip.includes(h)) paramCols.push({ col: i, name: h });
    });
    const colOf = name => headers.indexOf(name);

    console.log(`\n${cfg.sheet}: ${rows.length - 1} rows, ${paramCols.length} parameters`);

    // Limits from the special row(s)
    const limits = {};
    for (const r of rows.slice(1)) {
      const period = r[colOf('Period')];
      if (period && LIMIT_PERIODS.includes(String(period).trim().toLowerCase())) {
        for (const pc of paramCols) {
          const n = toNum(r[pc.col]);
          if (n !== null) limits[pc.name] = n;
        }
      }
    }

    // Ensure parameters exist
    const { data: existingParams, error: epErr } = await supabase
      .from('env_parameters').select('*').eq('domain', cfg.domain);
    if (epErr) throw epErr;
    const paramIdOf = {};
    for (const p of existingParams || []) paramIdOf[p.name] = p.id;
    for (let i = 0; i < paramCols.length; i++) {
      const pc = paramCols[i];
      if (paramIdOf[pc.name]) continue;
      const { data, error } = await supabase.from('env_parameters').insert({
        domain: cfg.domain, name: pc.name, unit: parseUnit(pc.name),
        limit_value: limits[pc.name] ?? null, sort_order: i,
      }).select().single();
      if (error) throw error;
      paramIdOf[pc.name] = data.id;
    }

    // Readings
    let imported = 0, skippedEmpty = 0;
    for (const r of rows.slice(1)) {
      const period = r[colOf('Period')];
      if (!period || LIMIT_PERIODS.includes(String(period).trim().toLowerCase())) continue;
      const station = r[colOf('Station')];
      if (!station) continue;

      // Collect values; a row whose values are all empty or all 0 is a
      // placeholder for a future quarter — skip it.
      const vals = [];
      let hasReal = false;
      for (const pc of paramCols) {
        const raw = r[pc.col];
        if (raw === null || raw === '') continue;
        const n = toNum(raw);
        vals.push({ parameter_id: paramIdOf[pc.name], value: n, value_text: n === null ? String(raw).slice(0, 120) : null });
        if (n === null || n !== 0) hasReal = true;
      }
      if (!vals.length || !hasReal) { skippedEmpty++; continue; }

      const sample = {
        domain: cfg.domain,
        period: String(period).trim(),
        project_id:     await projectId(r[colOf('Project')]),
        sub_section_id: await subSectionId(r[colOf('Project')], r[colOf('Sub-Section')]),
        station: String(station).trim(),
        latitude:  toNum(r[colOf('Latitude')]),
        longitude: toNum(r[colOf('Longitude')]),
        zone_type: colOf('Zone_Type') >= 0 ? (r[colOf('Zone_Type')] || null) : null,
        texture:   colOf('Texture')   >= 0 ? (r[colOf('Texture')]   || null) : null,
        machines:  colOf('Machines')  >= 0 ? (r[colOf('Machines')]  || null) : null,
        created_by: 'excel import',
      };
      const { data: s, error: sErr } = await supabase.from('env_samples').insert(sample).select().single();
      if (sErr) throw sErr;
      const { error: vErr } = await supabase.from('env_values')
        .insert(vals.map(v => ({ ...v, sample_id: s.id })));
      if (vErr) throw vErr;
      imported++;
    }
    console.log(`  imported ${imported} readings (${skippedEmpty} empty/placeholder rows skipped)`);
  }

  console.log('\nDone.');
}

run().catch(err => { console.error('Import failed:', err.message || err); process.exit(1); });
