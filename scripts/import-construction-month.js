#!/usr/bin/env node
/**
 * Loads one monthly construction return into construction_progress.
 *
 * The return is the workbook Hitech sends back each month ("Fill yellow cells
 * only (0-100). Return completed file by the 5th of the following month"): one
 * sheet per reporting period, ten components down, the sub-sections across.
 *
 *   node scripts/import-construction-month.js "<file.xlsx>"            # dry run
 *   node scripts/import-construction-month.js "<file.xlsx>" --commit   # write
 *
 * Dry run by default: it prints every value that would change and writes
 * nothing. Re-running the same file is harmless -- rows are matched on
 * period + project + sub-section + component and updated in place.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const XLSX = require(path.join(__dirname, '..', 'client', 'node_modules', 'xlsx'));
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const FILE   = process.argv[2];
const COMMIT = process.argv.includes('--commit');
if (!FILE) {
  console.error('Usage: node scripts/import-construction-month.js "<file.xlsx>" [--commit]');
  process.exit(1);
}

// The column header in the sheet is a bare code ("1A"); the app -- and the
// shared project registry -- know the sub-section by its full name.
const SUB_NAMES = {
  '1A': 'Section 1a', '1B': 'Section 1b', '1C': 'Section 1c',
  '2':  'Section 2',
  '3A': 'Section 3a', '3B': 'Section 3b',
  '4A': 'Section 4A', '4B': 'Section 4B',
};
const SECTION_OF = {
  '1A': 'SECTION 1', '1B': 'SECTION 1', '1C': 'SECTION 1',
  '2':  'SECTION 2',
  '3A': 'SECTION 3', '3B': 'SECTION 3',
  '4A': 'SECTION 4', '4B': 'SECTION 4',
};

const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const statusOf = pct => (pct >= 100 ? 'Completed' : pct > 0 ? 'In Progress' : 'Not Started');

// "09/2026" or a sheet named "092026" -> 2026-09-01
function toPeriod(raw) {
  const s = clean(raw);
  let m = s.match(/^(\d{2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1]}-01`;
  m = s.match(/^(\d{2})(\d{4})$/);
  if (m) return `${m[2]}-${m[1]}-01`;
  return null;
}

(async () => {
  const wb = XLSX.readFile(FILE);
  const sheetName = wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null });

  // "Reporting Period :" wherever it sits, else the sheet name
  let period = null;
  for (const r of rows) {
    const i = (r || []).findIndex(c => /reporting\s*period/i.test(clean(c)));
    if (i >= 0) { period = toPeriod(r[i + 1]); break; }
  }
  period = period || toPeriod(sheetName);
  if (!period) { console.error('Could not read the reporting period from the file.'); process.exit(1); }

  const project = /lcch|coastal/i.test(clean(rows[0]?.[0])) ? 'LCCH' : clean(rows[0]?.[0]) || 'LCCH';

  // The sub-section codes sit on the row under the SECTION banner; find it by
  // looking for the row whose cells read like "1A (%)".
  let headerRow = -1;
  for (let i = 0; i < rows.length; i++) {
    const hits = (rows[i] || []).filter(c => /^\s*\d[A-Z]?\s*\n?\(%\)/i.test(String(c ?? ''))).length;
    if (hits >= 4) { headerRow = i; break; }
  }
  if (headerRow < 0) { console.error('Could not find the sub-section header row.'); process.exit(1); }

  const cols = [];
  (rows[headerRow] || []).forEach((c, idx) => {
    const code = clean(c).replace(/\(%\)/i, '').trim().toUpperCase();
    if (SUB_NAMES[code]) cols.push({ idx, code });
  });

  // Component rows: numbered 1..n in the first column, name in the second
  const entries = [];
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (!/^\d+$/.test(clean(r[0]))) continue;
    const component = clean(r[1]);
    const key_activities = clean(r[2]);
    if (!component) continue;
    for (const { idx, code } of cols) {
      const raw = r[idx];
      const pct = raw === null || clean(raw) === '' ? null : Number(raw);
      if (pct !== null && (isNaN(pct) || pct < 0 || pct > 100)) {
        console.error(`  ! ${component} / ${code}: "${raw}" is not a percentage — skipped`);
        continue;
      }
      entries.push({
        reporting_period: period, project,
        section: SECTION_OF[code], sub_section: SUB_NAMES[code],
        component, key_activities, pct_progress: pct,
      });
    }
  }

  console.log(`${path.basename(FILE)} — ${project}, period ${period}`);
  console.log(`${cols.map(c => c.code).join(', ')}  ·  ${entries.length} cells read\n`);

  const { data: existing, error } = await supabase.from('construction_progress')
    .select('id,sub_section,component,pct_progress,section,key_activities')
    .eq('reporting_period', period).eq('project', project);
  if (error) throw error;
  const byKey = new Map((existing || []).map(r => [`${r.sub_section}||${r.component}`, r]));

  const toInsert = [], toUpdate = [];
  for (const e of entries) {
    const cur = byKey.get(`${e.sub_section}||${e.component}`);
    if (!cur) { toInsert.push(e); continue; }
    const changes = [];
    if (String(cur.pct_progress ?? '') !== String(e.pct_progress ?? '')) changes.push(`${cur.pct_progress ?? '—'} → ${e.pct_progress ?? '—'}`);
    if (cur.section !== e.section)                                       changes.push(`section "${cur.section}" → "${e.section}"`);
    if (clean(cur.key_activities) !== e.key_activities)                  changes.push('key activities');
    if (changes.length) toUpdate.push({ ...e, id: cur.id, changes });
  }

  if (toInsert.length) {
    console.log(`NEW (${toInsert.length}):`);
    toInsert.forEach(e => console.log(`  + ${e.sub_section.padEnd(12)} ${e.component.padEnd(42)} ${e.pct_progress ?? '— not reported'}`));
  }
  if (toUpdate.length) {
    console.log(`\nCHANGED (${toUpdate.length}):`);
    toUpdate.forEach(e => console.log(`  ~ ${e.sub_section.padEnd(12)} ${e.component.padEnd(42)} ${e.changes.join(' · ')}`));
  }
  const untouched = entries.length - toInsert.length - toUpdate.length;
  console.log(`\nunchanged: ${untouched}   new: ${toInsert.length}   changed: ${toUpdate.length}`);

  // Anything already recorded for this period that the return does not mention
  const mentioned = new Set(entries.map(e => `${e.sub_section}||${e.component}`));
  const orphans = (existing || []).filter(r => !mentioned.has(`${r.sub_section}||${r.component}`));
  if (orphans.length) {
    console.log(`\nIn the tracker but not in this return (left alone): ${orphans.length}`);
    orphans.forEach(r => console.log(`  ? ${r.sub_section} / ${r.component} = ${r.pct_progress}`));
  }

  if (!COMMIT) { console.log('\nDry run — nothing written. Re-run with --commit to apply.'); return; }

  for (const e of toUpdate) {
    const { changes, id, ...row } = e;
    const { error: err } = await supabase.from('construction_progress').update({
      pct_progress: row.pct_progress,
      status: row.pct_progress === null ? 'Not Started' : statusOf(row.pct_progress),
      section: row.section, key_activities: row.key_activities,
      updated_at: new Date().toISOString(),
    }).eq('id', id);
    if (err) throw err;
  }
  if (toInsert.length) {
    const { error: err } = await supabase.from('construction_progress').insert(
      toInsert.map(e => ({
        ...e,
        status: e.pct_progress === null ? 'Not Started' : statusOf(e.pct_progress),
        prepared_by: 'monthly return',
      })));
    if (err) throw err;
  }
  console.log(`\nWritten: ${toUpdate.length} updated, ${toInsert.length} inserted.`);
})();
