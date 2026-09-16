/**
 * Merges the two Sokoto Section 2 RFI registers into one document with two
 * parts, since they came from one workbook with two sheets.
 *
 *   node scripts/merge-rfi-registers.js [--commit]
 *
 * Needs scripts/add-item-part.sql to have been run.
 */
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const KEEP_NAME  = 'Sokoto Section 2 ESDD RFI — Master list';
const MERGE_NAME = 'Sokoto Section 2 ESDD RFI — Post site visit';
const NEW_NAME   = 'Sokoto Section 2 ESDD RFI';
const PARTS = { [KEEP_NAME]: 'Master list', [MERGE_NAME]: 'Post site visit' };

(async () => {
  const commit = process.argv.includes('--commit');

  const probe = await sb.from('esg_checklist_items').select('part').limit(1);
  if (probe.error) {
    console.error('The "part" column is missing — run scripts/add-item-part.sql first.');
    process.exit(1);
  }

  const { data: regs } = await sb.from('esg_registers').select('id, name')
    .in('name', [KEEP_NAME, MERGE_NAME, NEW_NAME]);
  const keep  = regs.find(r => r.name === KEEP_NAME || r.name === NEW_NAME);
  const merge = regs.find(r => r.name === MERGE_NAME);

  if (!keep) { console.log('Nothing to do — the master register was not found.'); return; }
  if (!merge) { console.log('Already merged.'); return; }

  const counts = {};
  for (const r of [keep, merge]) {
    const { count } = await sb.from('esg_checklist_items')
      .select('id', { count: 'exact', head: true }).eq('register_id', r.id);
    counts[r.name] = count;
  }
  console.log(`keep  ${keep.id}  ${keep.name}  (${counts[keep.name]} items)`);
  console.log(`merge ${merge.id}  ${merge.name}  (${counts[merge.name]} items)`);
  console.log(`\nResult: one document "${NEW_NAME}" with parts ` +
    `"${PARTS[KEEP_NAME]}" and "${PARTS[MERGE_NAME]}".`);

  if (!commit) { console.log('\nDry run. Re-run with --commit to write.'); return; }

  // Label the items that are staying put
  const a = await sb.from('esg_checklist_items').update({ part: PARTS[KEEP_NAME] })
    .eq('register_id', keep.id).is('part', null).select('id');
  // Move the others across, labelled with their own part
  const b = await sb.from('esg_checklist_items')
    .update({ register_id: keep.id, part: PARTS[MERGE_NAME] })
    .eq('register_id', merge.id).select('id');
  if (a.error || b.error) { console.error((a.error || b.error).message); process.exit(1); }

  await sb.from('esg_registers').update({ name: NEW_NAME }).eq('id', keep.id);
  const { error: delErr } = await sb.from('esg_registers').delete().eq('id', merge.id);
  if (delErr) { console.error(delErr.message); process.exit(1); }

  console.log(`\nLabelled ${a.data.length}, moved ${b.data.length}. Register ${merge.id} removed.`);
})();
