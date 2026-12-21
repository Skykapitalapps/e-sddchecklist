/* Le menu des projets doit offrir UNE entree par route.
 *
 * Il en affichait QUATRE pour deux routes, parce que trois registres ecrivent
 * la meme route de trois facons et que le menu groupait sur la valeur brute.
 * Et les deux entrees d une meme route ne rendaient PAS la meme chose: le code
 * court ne trouvait aucun chantier du registre ERP.
 */
const fs = require('fs');
const src = fs.readFileSync('client/public/esg-dash/js/sk-lib.js', 'utf8');
const i = src.indexOf('const NRM = (v) =>');
const j = src.indexOf("dash.draw('f_org'");
if (i < 0 || j < 0) { console.log('extraction impossible'); process.exit(1); }
const d3 = { ascending: (a, b) => (a < b ? -1 : a > b ? 1 : 0) };
const CONTRACTOR = 'Hitech Construction';
const roadsOf = new Function('d3', 'CONTRACTOR', src.slice(i, j) + '\nreturn roadsOf;')(d3, CONTRACTOR);

// Le registre reel, dans ses trois ecritures.
const rows = [
  { org: 'Hitech Construction', site: 'Y1', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1A' },
  { org: 'Hitech Construction', site: 'Y2', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway', section: '1' },
  { org: 'LCCH', org_name: 'LCCH', site: 'LCCH-S1', site_name: 'Section 1' },
  { org: 'Sokoto Badagry', org_name: 'Sokoto Badagry', site: 'SBS-S1', site_name: 'Sokoto Section 1' },
  { org: 'Lagos-Calabar Coastal Road', site: 'ROLLUP:LCCH:1', rollup_project: 'LCCH', rollup_digit: '1' },
  { org: 'Sokoto-Badagry Super Highway', site: 'ROLLUP:SBSH:1', rollup_project: 'SBSH', rollup_digit: '1' },
];

const got = roadsOf(rows);
let ko = 0;
let n = 0;
const essai = (nom, cond, detail) => {
  n++;
  if (!cond) { ko++; console.log('  KO  ' + nom + (detail ? '\n        ' + detail : '')); }
  else console.log('  ok  ' + nom);
};

essai('deux routes, pas quatre', got.length === 2, 'rendu: ' + got.join(' | '));
essai('le nom long est affiche, pas le code court',
  got.every((x) => !/^(LCCH|SBSH)$/.test(x)), 'rendu: ' + got.join(' | '));
essai('Lagos-Calabar apparait une seule fois',
  got.filter((x) => /lagos/i.test(x)).length === 1, 'rendu: ' + got.join(' | '));
essai('Sokoto apparait une seule fois',
  got.filter((x) => /sokoto/i.test(x)).length === 1, 'rendu: ' + got.join(' | '));
essai('le contractant n est pas une option',
  !got.some((x) => /hitech/i.test(x)), 'rendu: ' + got.join(' | '));
essai('Sokoto sort par son nom long, seul pivot entre SBSH et "Sokoto Badagry"',
  got.some((x) => /super highway/i.test(x)), 'rendu: ' + got.join(' | '));

// Un registre partiel ne doit pas faire disparaitre une route.
const sansErp = rows.filter((r) => r.org !== CONTRACTOR);
essai('sans le registre ERP, les deux routes restent proposees',
  roadsOf(sansErp).length === 2, 'rendu: ' + roadsOf(sansErp).join(' | '));



// --------------------------------------------------------------------------
// sameRoad: le nom long emis par le menu doit atteindre LES TROIS registres.
// --------------------------------------------------------------------------
const k = src.indexOf('const sameRoad = (r, org) =>');
const NRM = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const outils = new Function('NRM',
  src.slice(src.indexOf('const pairsOf = (rows) =>'), src.indexOf('const roadsOf ='))
  + '\nreturn { pairsOf, sameRoad };')(NRM);
const PAIRES = outils.pairsOf(rows);
const sameRoad = (r, org) => outils.sameRoad(r, org, PAIRES);

const LONG_L = 'Lagos-Calabar Coastal Road';
const LONG_S = 'Sokoto-Badagry Super Highway';

essai('le nom long atteint le chantier ERP (route dans project_name)',
  sameRoad(rows[0], LONG_L));
essai('le nom long atteint la ligne de doleances ecrite en code court',
  sameRoad(rows[2], LONG_L), 'org = LCCH');
essai('le nom long atteint la ligne de rollup',
  sameRoad(rows[4], LONG_L));
essai('le nom long de Sokoto atteint sa ligne de doleances abregee',
  sameRoad(rows[3], LONG_S), 'org = "Sokoto Badagry", que SBSH ne prefixe pas');
essai('le nom long de Sokoto atteint son chantier ERP',
  sameRoad(rows[1], LONG_S));

essai('Lagos ne ramasse pas une ligne de Sokoto',
  !sameRoad(rows[3], LONG_L) && !sameRoad(rows[1], LONG_L),
  'deux routes distinctes different des le premier mot');
essai('Sokoto ne ramasse pas une ligne de Lagos',
  !sameRoad(rows[2], LONG_S) && !sameRoad(rows[0], LONG_S));
essai('sans filtre, tout passe', rows.every((r) => sameRoad(r, '')));

console.log('\n' + (n - ko) + '/' + n + ' passent.');
process.exit(ko ? 1 : 0);
