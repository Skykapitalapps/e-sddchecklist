#!/usr/bin/env node
/**
 * Folds the free-text grievance categories into the canonical list.
 *
 *   node scripts/normalise-grievance-natures.js            # dry run
 *   node scripts/normalise-grievance-natures.js --commit   # write
 *
 * Dry run by default: prints every value it would change and writes nothing.
 * Safe to re-run -- values already canonical are left alone.
 *
 * Writes a before/after record to scripts/.nature-backup.json on the first
 * commit, so the original text of every row can be put back if needed.
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const { toCanonical, isCanonical, NATURES } = require('../server/config/grievanceNatures');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const COMMIT = process.argv.includes('--commit');
const BACKUP = path.join(__dirname, '.nature-backup.json');

(async () => {
  const { data, error } = await supabase
    .from('grievances').select('id, reference_no, nature_of_grievance').order('id');
  if (error) throw error;

  const changes = [];
  const unmapped = new Map();
  for (const g of data) {
    const raw = g.nature_of_grievance;
    if (!raw) continue;
    const canon = toCanonical(raw);
    if (!canon) { unmapped.set(raw, (unmapped.get(raw) || 0) + 1); continue; }
    if (canon !== raw) changes.push({ id: g.id, ref: g.reference_no, from: raw, to: canon });
  }

  // Group the changes by the rewrite, so the output is readable at 300 rows.
  const byPair = new Map();
  for (const c of changes) {
    const k = `${c.from}\u0000${c.to}`;
    byPair.set(k, (byPair.get(k) || 0) + 1);
  }

  console.log(`${data.length} grievances, ${NATURES.length} categories\n`);
  if (byPair.size) {
    console.log('WOULD MERGE:');
    [...byPair.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([k, n]) => {
        const [from, to] = k.split('\u0000');
        console.log(`  ${String(n).padStart(4)}  ${JSON.stringify(from)}  ->  ${to}`);
      });
  }
  if (unmapped.size) {
    console.log('\nNOT RECOGNISED (left untouched — add an alias for these):');
    for (const [v, n] of unmapped) console.log(`  ${String(n).padStart(4)}  ${JSON.stringify(v)}`);
  }

  const already = data.filter(g => g.nature_of_grievance && isCanonical(g.nature_of_grievance)).length;
  const blank = data.filter(g => !g.nature_of_grievance).length;
  console.log(`\nto change: ${changes.length}   already correct: ${already}   blank: ${blank}   unrecognised: ${[...unmapped.values()].reduce((a, b) => a + b, 0)}`);

  if (!COMMIT) { console.log('\nDry run — nothing written. Re-run with --commit to apply.'); return; }
  if (!changes.length) { console.log('\nNothing to do.'); return; }

  if (!fs.existsSync(BACKUP)) {
    fs.writeFileSync(BACKUP, JSON.stringify(
      data.map(({ id, reference_no, nature_of_grievance }) => ({ id, reference_no, nature_of_grievance })), null, 1));
    console.log(`\nOriginal values saved to ${path.relative(process.cwd(), BACKUP)}`);
  }

  // One update per distinct rewrite rather than per row: 20 statements, not 200.
  let written = 0;
  for (const k of byPair.keys()) {
    const [from, to] = k.split('\u0000');
    const ids = changes.filter(c => c.from === from).map(c => c.id);
    const { error: err } = await supabase.from('grievances')
      .update({ nature_of_grievance: to }).in('id', ids);
    if (err) throw err;
    written += ids.length;
  }
  console.log(`\nWritten: ${written} grievances recategorised.`);
})();
