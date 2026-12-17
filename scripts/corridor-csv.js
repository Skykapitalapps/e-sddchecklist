// Un lecteur CSV honnete: guillemets, guillemets doubles, virgules et sauts
// de ligne DANS les champs. Un parseur naif en split(',') casserait sur la
// moitie de ce paquet, ou les references legales et les notes contiennent
// des virgules et des guillemets.
const fs = require('fs');

function parse(text) {
  // Un BOM en tete ferait de la premiere colonne un nom que personne ne
  // retrouve ensuite.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i += 1; continue;
      }
      field += c; i += 1; continue;
    }
    if (c === '"') { quoted = true; i += 1; continue; }
    if (c === ',') { row.push(field); field = ''; i += 1; continue; }
    if (c === '\r') { i += 1; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 1; continue; }
    field += c; i += 1;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function read(file) {
  const rows = parse(fs.readFileSync(file, 'utf8'));
  if (!rows.length) return { head: [], rows: [] };
  const head = rows[0].map((h) => h.trim());
  const out = [];
  for (let r = 1; r < rows.length; r += 1) {
    // Une ligne entierement vide en fin de fichier n est pas une donnee.
    if (rows[r].length === 1 && rows[r][0] === '') continue;
    const o = {};
    for (let c = 0; c < head.length; c += 1) o[head[c]] = rows[r][c] === undefined ? '' : rows[r][c];
    o.__cols = rows[r].length;
    out.push(o);
  }
  return { head, rows: out };
}

const num = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  const f = Number(s);
  return Number.isFinite(f) ? f : null;
};

const tally = (rows, pick) => {
  const t = Object.create(null);
  rows.forEach((r) => { const k = pick(r); const s = (k === '' || k === undefined || k === null) ? '(vide)' : String(k); t[s] = (t[s] || 0) + 1; });
  return t;
};

const top = (t, n) => Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, n || 999);

module.exports = { parse, read, num, tally, top };
