// CSV cells that are safe to open in a spreadsheet.
//
// The exports used to wrap each value in JSON.stringify. That is not CSV
// quoting -- it escapes a quote as \" where CSV doubles it, so a value could
// close its cell and add more -- and it left formulas alone: Excel and
// LibreOffice evaluate a cell that starts with =, +, -, @, a tab or a carriage
// return even inside quotes. A grievance text or check-list comment beginning
// with "=HYPERLINK(...)" ran as a formula on whoever opened the export.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  // A leading apostrophe makes the spreadsheet show the text instead of
  // running it.
  if (FORMULA_START.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function csvRow(values) {
  return values.map(csvCell).join(',');
}
