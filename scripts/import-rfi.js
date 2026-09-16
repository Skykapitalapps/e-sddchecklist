/**
 * Imports an ESDD Request for Information workbook.
 *
 *   node scripts/import-rfi.js "<file.xlsx>" [--commit]
 *
 * An RFI item is a DOCUMENT REQUEST, not an action, so it lands on the
 * request-tracking fields: date requested, date received, reviewer and where
 * the file lives. "Received? = YES" is what closes it.
 *
 * Each sheet becomes its own register, because the master list and the
 * post-site-visit list are separate rounds of requests.
 */
require('dotenv').config();
const path = require('path');
const XLSX = require(path.join(__dirname, '..', 'client', 'node_modules', 'xlsx'));
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const PROJECT_ID = 2;      // Sokoto Badagry
const SUB_SECTION_ID = 9;  // Kebbi Section 2 -- the workbook's content references Kebbi throughout

const PEOPLE = {
  carlos: 'carlos.silva@skykapital.com', rudy: 'rudy.choufani@skykapital.com',
  andrea: 'andrea.corkal@skykapital.com', tom: 'tommaso.pagliani@skykapital.com',
  tommaso: 'tommaso.pagliani@skykapital.com', placide: 'placide.dougah@skykapital.com',
  jad: 'jad.hajj@skykapital.com', karim: 'karim.ezzeddine@skykapital.com',
  tarek: 'tarek.raidan@skykapital.com',
};

const txt = v => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')).replace(/\s+/g, ' ').trim();

// Accepts a real Date, "27/07/2026" or "2026-07-19"; anything else is not a date.
function asDate(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  const s = txt(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return s;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

// Task owners are written as instructions ("Check folder (Jabbour)", "Check w
// Placide"), so only a clearly named colleague becomes an assignee. The original text
// is always kept so nothing is lost.
function owner(raw) {
  const s = txt(raw);
  if (!s) return { assigned_to: null, note: null };
  const hit = Object.keys(PEOPLE).find(k => new RegExp(`\\b${k}\\b`, 'i').test(s));
  return { assigned_to: hit ? PEOPLE[hit] : null, note: `Task owner (as written): ${s}` };
}

function statusOf(received, dateReceived) {
  const r = txt(received).toUpperCase();
  if (r.startsWith('Y')) return 'complete';
  if (r === 'N/A') return 'na';
  return dateReceived ? 'complete' : 'not_started';
}

const REGISTER_NAME = 'Sokoto Section 2 ESDD RFI';
// One workbook = one document; each sheet becomes a part (a tab) inside it.
const SHEETS = [
  { sheet: 'RFI_Master ', part: 'Master list', titleCol: 'Document type/title' },
  { sheet: 'RFI_Post Site Visit', part: 'Post site visit', titleCol: 'Document name/description' },
];

(async () => {
  const file = process.argv[2];
  const commit = process.argv.includes('--commit');
  if (!file) { console.error('Usage: node scripts/import-rfi.js "<file.xlsx>" [--commit]'); process.exit(1); }
  const wb = XLSX.readFile(file, { cellDates: true });
  const all = [];

  for (const spec of SHEETS) {
    const sheetName = wb.SheetNames.find(n => n.trim() === spec.sheet.trim());
    if (!sheetName) { console.log(`\n(sheet "${spec.sheet}" not found, skipped)`); continue; }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false, defval: '' });
    const hi = rows.findIndex(r => r.some(c => /IFC PS|Item #/i.test(txt(c))));
    const cols = rows[hi].map(txt);
    const at = label => cols.findIndex(c => c.toLowerCase().startsWith(label.toLowerCase()));

    const items = rows.slice(hi + 1).map(r => {
      const get = label => { const i = at(label); return i < 0 ? '' : r[i]; };
      const title = txt(get(spec.titleCol));
      if (!title) return null;
      const who = owner(get('Task Owner'));
      const reviewer = txt(get('Lead ESDD Team reviewer'));
      const received = asDate(get('Date received'));
      return {
        reference:   txt(get('Item #')) || null,
        ifc_ps:      /^PS\d$/i.test(txt(get('IFC PS'))) ? txt(get('IFC PS')).toUpperCase() : null,
        title,
        description: txt(get('Reason for request')) || null,
        // category is reserved for a document's section heading; an
        // abbreviation is not one, so it goes in the comments instead
        category:    null,
        date_requested: asDate(get('Date requested')),
        date_received:  received,
        // the column sometimes holds a stray date instead of a name
        reviewer:    reviewer && !asDate(reviewer) ? reviewer : null,
        document_location: [txt(get('Document name')), txt(get('File Location')) || txt(get('Document access'))]
          .filter(Boolean).join(' — ') || null,
        assigned_to: who.assigned_to,
        status:      statusOf(get('Received?'), received),
        comments:    [txt(get('Abbreviation')) && `Abbreviation: ${txt(get('Abbreviation'))}`,
                      who.note,
                      txt(get('Hitech (')) && `Hitech: ${txt(get('Hitech ('))}`].filter(Boolean).join(' | ') || null,
        priority:    'medium',
        part:        spec.part,
      };
    }).filter(Boolean);

    all.push(...items);
    const counts = items.reduce((a, i) => { a[i.status] = (a[i.status] || 0) + 1; return a; }, {});
    console.log(`\n=== ${spec.part} ===`);
    console.log(`  ${items.length} requests  |  ${JSON.stringify(counts)}`);
    console.log(`  with a requested date: ${items.filter(i => i.date_requested).length}, `
      + `with a file location: ${items.filter(i => i.document_location).length}, `
      + `assigned: ${items.filter(i => i.assigned_to).length}`);
    items.slice(0, 4).forEach(i => console.log(`   - [${i.ifc_ps || '--'}] ${i.status.padEnd(12)} ${i.title.slice(0, 66)}`));
  }

  console.log(`\nTOTAL ${all.length} requests across ${SHEETS.length} parts of "${REGISTER_NAME}"`);
  if (!commit) { console.log('\nDry run. Re-run with --commit to write.'); return; }

  const { data: dupe } = await sb.from('esg_registers').select('id').eq('name', REGISTER_NAME).maybeSingle();
  if (dupe) { console.log(`Already imported as register ${dupe.id}.`); return; }

  const { data: reg, error: e1 } = await sb.from('esg_registers').insert({
    project_id: PROJECT_ID, sub_section_id: SUB_SECTION_ID, type: 'ESDD RFI', name: REGISTER_NAME,
    iesc: 'Earth Active', contractor: 'Hitech Construction Company Limited',
    description: 'Imported from the ESDD Request for Information workbook.',
    created_by: 'import',
  }).select().single();
  if (e1) { console.error('register: ' + e1.message); return; }

  const { data: made, error: e2 } = await sb.from('esg_checklist_items').insert(
    all.map(i => ({ ...i, register_id: reg.id, project_id: PROJECT_ID, sub_section_id: SUB_SECTION_ID, created_by: 'import' }))
  ).select();
  if (e2) { console.error('items: ' + e2.message); return; }
  console.log(`Imported register ${reg.id} with ${made.length} items.`);
})();
