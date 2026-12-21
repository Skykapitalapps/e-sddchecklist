/* Choisir une ROUTE seule doit renseigner filter_scope.
 *
 * C est le verrou qui vidait tout: filter_scope posait covers_operational a
 * partir de erp.length, et faute de chantier choisi le repli comparait org a
 * une ligne du registre ERP -- laquelle porte le CONTRACTANT, jamais la route.
 * Aucune ligne ne passait, donc covers_operational etait faux, donc
 * hrOutOfScope vidait TOUTES les cartes RH. Un tableau de bord entierement en
 * tirets pour une route dont le registre nomme chaque chantier.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'js', 'sk-calcs.js');
const src = fs.readFileSync(SRC, 'utf8');

const ERP = [
  { site: 'MARUWA', site_name: 'Maruwa Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1A' },
  { site: 'SIRIWON', site_name: 'Siriwon Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1B' },
  { site: 'KATAMI', site_name: 'Katami Yard', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway', section: '1A' },
  { site: 'AKURE', site_name: 'Akure Yard', org: 'Hitech Construction' },
];

// On extrait les deux predicats et on rejoue la ligne exacte de filter_scope.
function outils(params) {
  const ctx = {
    SK_DATA: { erp_sites: ERP },
    dash: { params: () => Object.assign({ org: '', site: '', period: 'ytd' }, params) },
  };
  const i = src.indexOf('const siteOfOrg = ');
  const j = src.indexOf('const orgOk = (r) => {');
  const code = src.slice(i, j) + '\nreturn { siteOfOrg, roadKeys };';
  const f = new Function('window', 'dash', code);
  return f(ctx, ctx.dash);
}

const erpSousRoute = (org) => {
  const { siteOfOrg, roadKeys } = outils({ org });
  const keysEff = roadKeys();
  return keysEff ? ERP.filter((s) => keysEff.has(s.site)) : ERP.filter((s) => siteOfOrg(s, org));
};

test('une route seule atteint des chantiers, donc covers_operational est vrai', () => {
  const erp = erpSousRoute('Lagos-Calabar Coastal Road');
  assert.ok(erp.length > 0,
    'sans cela covers_operational est faux et hrOutOfScope vide toutes les cartes RH');
  assert.deepStrictEqual(erp.map((s) => s.site).sort(), ['MARUWA', 'SIRIWON']);
});

test('la route retrecit vraiment: moins que le registre entier', () => {
  const erp = erpSousRoute('Lagos-Calabar Coastal Road');
  assert.ok(erp.length < ERP.length,
    'narrowed exige un retrecissement reel, sinon le total reste celui de l entreprise');
});

test('les deux routes donnent des ensembles disjoints', () => {
  const l = erpSousRoute('Lagos-Calabar Coastal Road').map((s) => s.site);
  const s = erpSousRoute('Sokoto-Badagry Super Highway').map((s2) => s2.site);
  assert.ok(!l.some((x) => s.includes(x)), 'aucun chantier ne doit compter deux fois');
  assert.deepStrictEqual(s, ['KATAMI']);
});

test('le chantier sans projet ne tombe sous aucune route', () => {
  const l = erpSousRoute('Lagos-Calabar Coastal Road').map((s) => s.site);
  const s = erpSousRoute('Sokoto-Badagry Super Highway').map((x) => x.site);
  assert.ok(!l.includes('AKURE') && !s.includes('AKURE'));
});

test('le code court atteint autant que le nom long', () => {
  assert.deepStrictEqual(
    erpSousRoute('LCCH').map((s) => s.site).sort(),
    erpSousRoute('Lagos-Calabar Coastal Road').map((s) => s.site).sort(),
  );
});

test('sans filtre, tout le registre reste', () => {
  assert.strictEqual(erpSousRoute('').length, ERP.length);
});

/* Les essais ci-dessus rejouent la ligne a la main: ils prouvent que les
   predicats sont bons, PAS que filter_scope les emploie. Sans cet ancrage on
   pourrait remettre orgOk dans filter_scope sans qu un seul essai bronche --
   et c est exactement le defaut d origine qui reviendrait. */

test('filter_scope emploie bien roadKeys et siteOfOrg, pas orgOk', () => {
  const i = src.indexOf('const keys = siteKeys();\n    // ROUTE SEULE');
  assert.ok(i > 0, 'le bloc de filter_scope doit rester reperable');
  const bloc = src.slice(i, i + 900);
  assert.ok(bloc.includes('const keysEff = keys || roadKeys();'),
    'une route seule doit produire des cles, sinon covers_operational reste faux');
  assert.ok(bloc.includes('erpAll.filter((s) => siteOfOrg(s, org))'),
    'le repli doit passer par siteOfOrg: orgOk compare le contractant et ne rend jamais rien');
  assert.ok(!/const erp = keys \? erpAll\.filter\(\(s\) => keys\.has\(s\.site\)\) : erpAll\.filter\(\(s\) => orgOk\(s\)\)/.test(src),
    'l ancienne ligne ne doit pas revenir');
});

test('narrowed se declenche sur une route, pas seulement sur un chantier', () => {
  const i = src.indexOf('const narrowed =');
  assert.ok(i > 0);
  const ligne = src.slice(i, src.indexOf('\n', i));
  assert.ok(ligne.includes('keysEff'),
    'narrowed sur `site` seul laissait le total de l entreprise sous un nom de route');
  assert.ok(!/const narrowed = site &&/.test(src), 'l ancienne condition ne doit pas revenir');
});
