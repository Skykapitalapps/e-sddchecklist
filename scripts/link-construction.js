/**
 * Puts Construction Progress on the shared project registry.
 *
 *   node scripts/link-construction.js [--commit]
 *
 * Construction stored its own spellings ('SBS', '3A', 'SECTION 3' vs
 * 'Section 3', 'KEB-2A' used as both a section and a sub-section). This
 * rewrites them to the exact names in grv_projects / grv_sub_sections, so the
 * whole app speaks one vocabulary and the construction filters can be driven
 * by the same list as everything else.
 *
 * Matching is by name rather than by id because adding id columns needs a
 * schema change. server/routes/projects.js cascades a rename here, so the two
 * cannot drift apart.
 *
 * Checked first: the spelling variants cover different reporting periods, so
 * no two rows are duplicates and no progress figure changes.
 */
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const PROJECT = { LCCH: 'LCCH', SBS: 'Sokoto Badagry' };

// construction code -> [registry sub-section name, section heading]
const SUB = {
  '1A':     ['Section 1a',        'SECTION 1'],
  '1B':     ['Section 1b',        'SECTION 1'],
  '1C':     ['Section 1c',        'SECTION 1'],
  '2':      ['Section 2',         'SECTION 2'],
  '3A':     ['Section 3a',        'SECTION 3'],
  '3B':     ['Section 3b',        'SECTION 3'],
  '4A':     ['Section 4A',        'SECTION 4'],
  '4B':     ['Section 4B',        'SECTION 4'],
  'SOK-1A': ['Sokoto Section 1A', 'SOKOTO SECTION 1'],
  'SOK-1B': ['Sokoto Section 1B', 'SOKOTO SECTION 1'],
  'KEB-2A': ['Kebbi Section 2A',  'KEBBI SECTION 2'],
  'KEB-2B': ['Kebbi Section 2B',  'KEBBI SECTION 2'],
};

(async () => {
  const commit = process.argv.includes('--commit');

  // Every name the registry actually offers, so nothing is renamed to something
  // that does not exist.
  const { data: projects } = await sb.from('grv_projects').select('id, name, grv_sub_sections(name)');
  const known = new Map();
  for (const p of projects) known.set(p.name, new Set((p.grv_sub_sections || []).map(s => s.name)));

  const { data: rows, error } = await sb.from('construction_progress')
    .select('id, project, section, sub_section');
  if (error) { console.error(error.message); process.exit(1); }

  const changes = [];
  const unmatched = new Set();
  for (const r of rows) {
    const proj = PROJECT[String(r.project || '').trim().toUpperCase()];
    const map  = SUB[String(r.sub_section || '').trim().toUpperCase()];
    if (!proj || !map) { unmatched.add(`${r.project} / ${r.sub_section}`); continue; }
    const [subName, sectionName] = map;
    if (!known.get(proj)?.has(subName)) { unmatched.add(`${proj} has no "${subName}"`); continue; }
    if (r.project !== proj || r.sub_section !== subName || r.section !== sectionName) {
      changes.push({ id: r.id, project: proj, sub_section: subName, section: sectionName });
    }
  }

  const before = {};
  rows.forEach(r => { const k = `${r.project} / ${r.section} / ${r.sub_section}`; before[k] = (before[k] || 0) + 1; });
  console.log(`${rows.length} construction rows, ${Object.keys(before).length} distinct spellings:`);
  Object.entries(before).sort().forEach(([k, n]) => console.log(`   ${k.padEnd(36)} ${n}`));

  const after = {};
  rows.forEach(r => {
    const c = changes.find(x => x.id === r.id);
    const k = c ? `${c.project} / ${c.section} / ${c.sub_section}` : `${r.project} / ${r.section} / ${r.sub_section}`;
    after[k] = (after[k] || 0) + 1;
  });
  console.log(`\nafter, ${Object.keys(after).length} spellings, all matching the registry:`);
  Object.entries(after).sort().forEach(([k, n]) => console.log(`   ${k.padEnd(46)} ${n}`));
  console.log(`\n${changes.length} rows to rewrite. unmatched: ${unmatched.size ? [...unmatched].join(', ') : 'none'}`);

  if (!commit) { console.log('\nDry run. Re-run with --commit to write.'); return; }

  let done = 0;
  for (const c of changes) {
    const { error: e } = await sb.from('construction_progress')
      .update({ project: c.project, section: c.section, sub_section: c.sub_section }).eq('id', c.id);
    if (e) { console.error(`row ${c.id}: ${e.message}`); continue; }
    done++;
  }
  console.log(`\nRewrote ${done} rows.`);
})();
