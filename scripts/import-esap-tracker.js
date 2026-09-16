/**
 * Imports a Pre-FC ESAP tracker spreadsheet into the ESG check-list.
 *
 *   node scripts/import-esap-tracker.js "<path to .xlsx>" [--commit]
 *
 * Without --commit it prints what it would create and changes nothing.
 *
 * Deliberate choices, so nothing is invented:
 *   - The action text is stored word for word as the item title.
 *   - The due date is kept verbatim in due_date_text. The real deadline is the
 *     EARLIEST date found in it, so a range ("12-Oct-2026 to 7-Dec-2026")
 *     surfaces at the first commitment rather than the last. Undated items get
 *     no deadline at all rather than a guessed one.
 *   - "SK <first name>" is matched to a real account; anyone without one keeps
 *     the tracker's own wording.
 */
require('dotenv').config();
const path = require('path');
const XLSX = require(path.join(__dirname, '..', 'client', 'node_modules', 'xlsx'));
const { createClient } = require('@supabase/supabase-js');

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const PEOPLE = {
  carlos:   'carlos.silva@skykapital.com',
  rudy:     'rudy.choufani@skykapital.com',
  andrea:   'andrea.corkal@skykapital.com',
  tom:      'tommaso.pagliani@skykapital.com',
  tommaso:  'tommaso.pagliani@skykapital.com',
  placide:  'placide.dougah@skykapital.com',
  jad:      'jad.hajj@skykapital.com',
  karim:    'karim.ezzeddine@skykapital.com',
  tarek:    'tarek.raidan@skykapital.com',
};

const STATUS = {
  'not started': 'not_started',
  'in progress': 'in_progress',
  'evidence submitted': 'submitted',
  'complete / closed': 'complete',
  'complete': 'complete',
  'closed': 'complete',
};

const MONTHS = { jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12' };

// Pulls every "4-Sep-2026" style date out of a cell and returns the earliest.
function earliestDate(text) {
  const found = [...String(text || '').matchAll(/(\d{1,2})-([A-Za-z]{3})-(\d{4})/g)]
    .map(m => `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${String(m[1]).padStart(2, '0')}`)
    .filter(d => !d.includes('undefined'))
    .sort();
  return found[0] || null;
}

// "SK Carlos / SK Siloise (SEP)" -> the first named person, with the rest kept
// as a note so a shared action does not quietly lose its second owner.
function resolvePerson(raw) {
  const text = String(raw || '').trim();
  if (!text) return { assigned_to: null, note: null };
  const first = text.split('/')[0].replace(/\(.*?\)/g, '').replace(/\bSK\b/i, '').trim();
  const key = first.toLowerCase().replace(/[^a-z]/g, '');
  const account = PEOPLE[key];
  const extra = text.includes('/') ? `Shared with: ${text.split('/').slice(1).join('/').trim()}` : null;
  if (account) return { assigned_to: account, note: extra };
  // No account: keep exactly what the tracker said, flagging any uncertainty.
  return { assigned_to: first.endsWith('?') ? `${first.slice(0, -1)} (to confirm)` : first, note: extra };
}

(async () => {
  const file = process.argv[2];
  const commit = process.argv.includes('--commit');
  if (!file) { console.error('Usage: node scripts/import-esap-tracker.js "<file.xlsx>" [--commit]'); process.exit(1); }

  const wb = XLSX.readFile(file);
  const sheet = wb.SheetNames.find(n => /tracker/i.test(n));
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, blankrows: false, defval: '' });

  const header = rows.findIndex(r => String(r[1] || '').toLowerCase().includes('esap item ref'));
  const cols = rows[header].map(h => String(h).replace(/\s+/g, ' ').trim());
  const col = name => cols.findIndex(c => c.toLowerCase().startsWith(name.toLowerCase()));

  const titleRow = String(rows[0]?.[0] || '');
  const metaRow  = String(rows[1]?.[0] || '');

  const register = {
    project_id: 2,          // Sokoto Badagry
    sub_section_id: 9,      // Kebbi Section 2
    type: 'ESAP',
    name: 'Pre-FC ESAP Tracker — SBS Kebbi Section 2',
    phase: 'Pre-FC',
    revision: /Rev\s*\d+/i.test(titleRow) ? (titleRow.match(/Rev\s*\d+/i) || [])[0] : null,
    fc_target_date: earliestDate((metaRow.match(/FC target date:[^|]*/i) || [''])[0]),
    as_of_date:     earliestDate((metaRow.match(/as of:[^|]*/i) || [''])[0]),
    contractor: 'Hitech Construction Company Limited',
    iesc: 'Earth Active',
    description: [titleRow, metaRow].filter(Boolean).join(' — '),
  };

  const items = rows.slice(header + 1)
    .filter(r => String(r[col('ESAP Item Ref')] || '').trim())
    .map(r => {
      const get = n => String(r[col(n)] ?? '').replace(/\s+/g, ' ').trim();
      const who = resolvePerson(get('Responsible Party'));
      const notes = [get('Notes / Flags'), who.note].filter(Boolean).join(' | ');
      return {
        reference:          get('ESAP Item Ref'),
        ifc_ps:             get('IFC PS') || null,
        topic:              get('Topic') || null,
        fc_status:          get('FC Status') || null,
        title:              get('Pre-FC Deliverable / Action Required'),
        due_date_text:      get('Due Date') || null,
        deadline:           earliestDate(get('Due Date')),
        assigned_to:        who.assigned_to,
        status:             STATUS[get('Status').toLowerCase()] || 'not_started',
        evidence_reference: get('Evidence / Documentation Reference') || null,
        evidence_sent_date: earliestDate(get('Date Evidence Sent to Lenders')),
        lender_comment_ref: get('Related Lender Comment Ref') || null,
        comments:           notes || null,
        priority:           'medium',
      };
    });

  console.log(`\nREGISTER: ${register.name}`);
  console.log(`  phase=${register.phase} revision=${register.revision} FC target=${register.fc_target_date} as of=${register.as_of_date}`);
  console.log(`\n${items.length} ITEMS:`);
  items.forEach(i => console.log(
    `  ${String(i.reference).padEnd(8)} ${String(i.ifc_ps).padEnd(4)} ${String(i.deadline || 'no date').padEnd(11)} ` +
    `${String(i.assigned_to || 'unassigned').split('@')[0].padEnd(16)} ${i.status.padEnd(12)} ${i.title.slice(0, 58)}`));

  const unassigned = items.filter(i => !i.assigned_to).length;
  const undated = items.filter(i => !i.deadline).length;
  console.log(`\n  ${unassigned} unassigned, ${undated} with no parsable date (kept as text).`);

  if (!commit) { console.log('\nDry run. Re-run with --commit to write.'); return; }

  const { data: dupe } = await sb.from('esg_registers').select('id').eq('name', register.name).maybeSingle();
  if (dupe) { console.log(`\nAlready imported as register ${dupe.id}. Nothing written.`); return; }

  const { data: reg, error: e1 } = await sb.from('esg_registers')
    .insert({ ...register, created_by: 'import' }).select().single();
  if (e1) { console.error('register: ' + e1.message); process.exit(1); }

  const { data: made, error: e2 } = await sb.from('esg_checklist_items').insert(
    items.map(i => ({ ...i, register_id: reg.id, project_id: reg.project_id, sub_section_id: reg.sub_section_id, created_by: 'import' }))
  ).select();
  if (e2) { console.error('items: ' + e2.message); process.exit(1); }

  console.log(`\nImported register ${reg.id} with ${made.length} items.`);
})();
