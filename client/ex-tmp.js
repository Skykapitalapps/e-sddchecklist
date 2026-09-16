const XLSX = require('xlsx'); const fs = require('fs');
const wb = XLSX.readFile('/c/Users/roudy/Desktop/Important Documents/Pre_FC_ESAP_Tracker_SBS_Kebbi_Section2_07Sep2026.xlsx'.replace(/^\/c/, 'C:'));
const rows = XLSX.utils.sheet_to_json(wb.Sheets['Pre-FC ESAP Tracker'], { header: 1, blankrows: false, defval: '' });
const hdr = rows[3].map(h => String(h).replace(/\s+/g, ' ').trim());
console.log('COLUMNS: ' + hdr.map((h,i) => i + '=' + h).join(' | ') + '\n');
const items = rows.slice(4).filter(r => String(r[1] || '').trim()).map(r => {
  const o = {}; hdr.forEach((h, i) => { o[h] = String(r[i] ?? '').replace(/\s+/g, ' ').trim(); });
  return o;
});
fs.writeFileSync('C:/Users/roudy/AppData/Local/Temp/claude/C--Users-roudy/79186478-369e-4deb-aa0e-25a3496afebb/scratchpad/esap.json', JSON.stringify(items, null, 1));
console.log(`${items.length} items written to scratchpad\n`);
items.forEach(o => {
  console.log(`[${o['ESAP Item Ref.']}] ${o['IFC PS']} | ${o['Topic'].slice(0,40)} | FC:${o['FC Status']}`);
  console.log(`    action : ${o['Pre-FC Deliverable / Action Required'].slice(0,110)}`);
  console.log(`    due    : "${o['Due Date']}"`);
  console.log(`    who    : "${o['Responsible Party']}"   status: "${o['Status']}"`);
  if (o['Related Lender Comment Ref.']) console.log(`    lender : ${o['Related Lender Comment Ref.']}`);
});
