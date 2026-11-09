#!/usr/bin/env node
/**
 * Collapses the duplicate escalation levels.
 *
 *   node scripts/normalise-escalation-levels.js            # dry run
 *   node scripts/normalise-escalation-levels.js --commit   # write
 *
 * Two generations of the submission form stored the same rung differently --
 * "level_1___site_team" and "level_1_site_team" -- which split the ladder in
 * two and made the dashboard's "Escalated" count read far too low.
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const { toCanonicalLevel, ESCALATED_LEVELS } = require('../server/config/escalationLevels');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const COMMIT = process.argv.includes('--commit');
const BACKUP = path.join(__dirname, '.escalation-backup.json');

(async () => {
  const { data, error } = await supabase
    .from('grievances').select('id, reference_no, escalation_level').order('id');
  if (error) throw error;

  const changes = [], unmapped = new Map();
  for (const g of data) {
    const raw = g.escalation_level;
    if (!raw) continue;
    const canon = toCanonicalLevel(raw);
    if (!canon) { unmapped.set(raw, (unmapped.get(raw) || 0) + 1); continue; }
    if (canon !== raw) changes.push({ id: g.id, from: raw, to: canon });
  }

  const byPair = new Map();
  for (const c of changes) {
    const k = `${c.from}\u0000${c.to}`;
    byPair.set(k, (byPair.get(k) || 0) + 1);
  }

  console.log(`${data.length} grievances\n`);
  if (byPair.size) {
    console.log('WOULD MERGE:');
    [...byPair.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
      const [from, to] = k.split('\u0000');
      console.log(`  ${String(n).padStart(4)}  ${from}  ->  ${to}`);
    });
  }
  if (unmapped.size) {
    console.log('\nNOT RECOGNISED (left untouched):');
    for (const [v, n] of unmapped) console.log(`  ${String(n).padStart(4)}  ${JSON.stringify(v)}`);
  }

  const escBefore = data.filter(g => ESCALATED_LEVELS.includes(g.escalation_level)).length;
  const escAfter  = data.filter(g => ESCALATED_LEVELS.includes(toCanonicalLevel(g.escalation_level))).length;
  console.log(`\nto change: ${changes.length}`);
  console.log(`"Escalated" count: ${escBefore} now -> ${escAfter} after merging`);

  if (!COMMIT) { console.log('\nDry run — nothing written. Re-run with --commit to apply.'); return; }
  if (!changes.length) { console.log('\nNothing to do.'); return; }

  if (!fs.existsSync(BACKUP)) {
    fs.writeFileSync(BACKUP, JSON.stringify(
      data.map(({ id, reference_no, escalation_level }) => ({ id, reference_no, escalation_level })), null, 1));
    console.log(`\nOriginal values saved to ${path.relative(process.cwd(), BACKUP)}`);
  }

  let written = 0;
  for (const k of byPair.keys()) {
    const [from, to] = k.split('\u0000');
    const ids = changes.filter(c => c.from === from).map(c => c.id);
    const { error: err } = await supabase.from('grievances')
      .update({ escalation_level: to }).in('id', ids);
    if (err) throw err;
    written += ids.length;
  }
  console.log(`\nWritten: ${written} grievances.`);
})();
