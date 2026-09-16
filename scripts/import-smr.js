/**
 * Imports an E&S Self-Monitoring Report (SMR) .docx.
 *
 *   node scripts/import-smr.js "<file.docx>" [--commit]
 *
 * Two things come out of it:
 *   1. the report itself, with its cover-page metadata (report number, period,
 *      lenders, borrower, contractor, standards, revision);
 *   2. its corrective action register, whose columns are split IESC | SPONSOR:
 *      the left half is what the consultant asked for, the right half is
 *      Hitech's action with its own deadline and status. The trackable item is
 *      the Hitech action; the IESC requirement is carried onto it as context.
 *
 * The table uses merged cells, so Ref No., Topic and the corrective action
 * carry forward until the next one appears -- otherwise most rows would lose
 * the requirement they belong to.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const JSZip = require(path.join(__dirname, '..', 'client', 'node_modules', 'jszip'));
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const PROJECT_ID = 1;   // LCCH. The SMR covers Section 1 as a whole (1a/1b/1c),
                        // which is not one sub-section, so it stays at project level.

// Word stores text as XML, so "H&S" arrives as "H&amp;S". Decode it or the
// ampersands end up on screen.
const decode = s => String(s ?? '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
  .replace(/&amp;/g, '&');
const clean = s => decode(s).replace(/\s+/g, ' ').trim();

const RISK = { high: 'high', medium: 'medium', low: 'low' };
function statusOf(s) {
  const t = clean(s).toLowerCase();
  if (!t) return 'not_started';
  if (/closed|complete/.test(t)) return 'complete';
  if (/ongoing|progress|open/.test(t)) return 'in_progress';
  if (/n\/?a/.test(t)) return 'na';
  return 'not_started';
}
// "31/03/25" is a date; "ASAP" and "Before the end of the first Quarter 2025"
// are not, and are kept as written rather than invented.
function asDate(s) {
  const m = clean(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

(async () => {
  const file = process.argv[2];
  const commit = process.argv.includes('--commit');
  if (!file) { console.error('Usage: node scripts/import-smr.js "<file.docx>" [--commit]'); process.exit(1); }

  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const xml = await zip.file('word/document.xml').async('string');

  const tables = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
  const parse = t => [...t.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map(r =>
    [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c =>
      clean([...c[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(x => x[1]).join(''))));

  // Join the runs inside each paragraph: Word splits "Federal Ministry of Public
  // Works" across several <w:t> nodes, so reading runs alone returns fragments.
  const paras = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
    .map(m => clean([...m[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(x => x[1]).join('')))
    .filter(Boolean);
  const after = label => {
    const i = paras.findIndex(p => p.toLowerCase().startsWith(label.toLowerCase()));
    return i >= 0 ? paras[i + 1] : null;
  };

  // ---- the report itself -------------------------------------------------
  const lendersLine = paras.find(p => /Deutsche Bank/i.test(p)) || '';
  const reportNo = (paras.find(p => /^SMR-\d+/i.test(p)) || '').split('|')[0].trim();
  const register = {
    project_id: PROJECT_ID,
    type: 'SMR',
    name: `LCCH Section 1 — ${reportNo || 'SMR'} (Jun–Aug 2026)`,
    report_number: reportNo || null,
    revision: /_V(\d+)/i.test(file) ? 'V' + file.match(/_V(\d+)/i)[1] : null,
    phase: 'Construction Phase',
    period_start: '2026-06-01',
    period_end: '2026-08-31',
    lenders: lendersLine.replace(/\band\b/g, ',').split(',').map(clean).filter(Boolean),
    borrower: after('Borrower:') || 'Federal Ministry of Public Works (FMW)',
    contractor: after('Contractor:') || 'Hitech Construction Company Limited',
    standards: paras.find(p => /IFC Performance Standards/i.test(p) && /Equator|EHS/i.test(p)) || null,
    description: 'Environmental and Social Self-Monitoring Report. Covers LCCH Section 1 (1a, 1b and 1c).',
    created_by: 'import',
  };

  // ---- its corrective actions -------------------------------------------
  const actionTable = tables
    .map(parse)
    .find(rows => rows.some(r => r.join(' ').includes('Corrective Actions') && r.join(' ').includes("Hitech's Action")));
  if (!actionTable) { console.error('No corrective action table found.'); process.exit(1); }

  const head = actionTable.find(r => r.includes('Corrective Actions'));
  const col = name => head.findIndex(h => h.toLowerCase().startsWith(name.toLowerCase()));
  const C = {
    ref: col('Ref No'), topic: col('Topics'), action: col('Corrective Action'), risk: col('Risk Ranking'),
    deliverable: col('Expected Deliverable'), timeframe: col('Expected Timeframe'),
    no: head.lastIndexOf('No'), hitech: col("Hitech's Action"), deadline: col('Deadline'),
    status: col('Status'), pct: col('Status percentage'), comments: col('Comments'),
  };

  let ref = '', topic = '', requirement = '', risk = '', deliverable = '', timeframe = '';
  let heading = '';   // the numbered section the items sit under
  const items = [];
  for (const r of actionTable.slice(actionTable.indexOf(head) + 1)) {
    const g = i => (i >= 0 ? clean(r[i]) : '');
    // A section banner is a lone cell at the START of the row ("Local Laws and
    // Regulations", "PS 2 - Labour and Working Conditions"). Requiring it in
    // the first columns keeps a stray deliverable line sitting alone further
    // right from being mistaken for a heading.
    const filled = r.map((c, n) => (clean(c) ? n : -1)).filter(n => n >= 0);
    if (filled.length === 1 && filled[0] <= 1 && !g(C.hitech)) {
      heading = clean(r[filled[0]]) || heading;
      continue;
    }
    if (g(C.ref)) ref = g(C.ref);
    if (g(C.topic)) topic = g(C.topic);
    if (g(C.action)) requirement = g(C.action);
    if (g(C.risk)) risk = g(C.risk);
    if (g(C.deliverable)) deliverable = g(C.deliverable);
    if (g(C.timeframe)) timeframe = g(C.timeframe);

    const hitech = g(C.hitech);
    if (!hitech) continue;   // only rows carrying an action are trackable

    const pct = g(C.pct);
    // "1.1" -> category 1, so the heading reads as it does in the report
    const major = (ref.match(/^(\d+)/) || [])[1];
    items.push({
      reference: [ref, g(C.no)].filter(Boolean).join('-') || null,
      // Some headings already carry their own number; don't add a second one.
      category: heading ? (major && !/^\d+\./.test(heading) ? `${major}. ${heading}` : heading) : null,
      topic: topic || null,
      title: hitech,
      description: requirement || null,
      finding: requirement || null,
      evidence_reference: deliverable || null,
      due_date_text: [g(C.deadline), timeframe && `IESC timeframe: ${timeframe}`].filter(Boolean).join(' | ') || null,
      deadline: asDate(g(C.deadline)),
      priority: RISK[clean(risk).toLowerCase()] || 'medium',
      status: statusOf(g(C.status)),
      comments: [pct && `Progress: ${pct}`, g(C.comments)].filter(Boolean).join(' | ') || null,
    });
  }

  const counts = items.reduce((a, i) => { a[i.status] = (a[i.status] || 0) + 1; return a; }, {});
  console.log(`\nREPORT: ${register.name}`);
  console.log(`  period ${register.period_start} to ${register.period_end} | ${register.lenders.length} lenders: ${register.lenders.join(', ')}`);
  console.log(`  borrower=${register.borrower} | contractor=${register.contractor} | rev=${register.revision}`);
  console.log(`\n${items.length} corrective actions  |  ${JSON.stringify(counts)}`);
  console.log(`  with a real deadline: ${items.filter(i => i.deadline).length}, with a topic: ${items.filter(i => i.topic).length}, ` +
              `with the IESC requirement attached: ${items.filter(i => i.finding).length}`);
  const cats = [...new Set(items.map(i => i.category).filter(Boolean))];
  console.log(`\n  ${cats.length} categories:`);
  cats.forEach(c => console.log(`    ${c}  (${items.filter(i => i.category === c).length} items)`));
  items.slice(0, 5).forEach(i => console.log(`   - ${String(i.reference).padEnd(8)} ${i.status.padEnd(12)} ${i.title.slice(0, 62)}`));

  if (!commit) { console.log('\nDry run. Re-run with --commit to write.'); return; }

  const { data: dupe } = await sb.from('esg_registers').select('id').eq('name', register.name).maybeSingle();
  if (dupe) { console.log(`\nAlready imported as register ${dupe.id}.`); return; }

  const { data: reg, error: e1 } = await sb.from('esg_registers').insert(register).select().single();
  if (e1) { console.error('register: ' + e1.message); process.exit(1); }
  const { data: made, error: e2 } = await sb.from('esg_checklist_items').insert(
    items.map(i => ({ ...i, register_id: reg.id, project_id: PROJECT_ID, created_by: 'import' }))
  ).select();
  if (e2) { console.error('items: ' + e2.message); process.exit(1); }
  console.log(`\nImported register ${reg.id} with ${made.length} corrective actions.`);
})();
