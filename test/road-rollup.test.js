/* Choisir une ROUTE seule doit donner les chiffres de cette route.
 *
 * Le tableau de bord retombait sur le chiffre entreprise -- donc sur un tiret
 * des qu une carte refusait un total global sous un nom de route. Le
 * proprietaire lisait une page vide pour une route ou des milliers de gens
 * travaillent, alors que le registre RH nomme bien chaque chantier.
 *
 * La regle: on additionne ce qui est reellement rattache, ET on dit ce que
 * cela couvre. Un total annonce comme partiel est une information; un tiret
 * n en est pas une.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'js', 'sk-calcs.js');

// Le registre reel, en miniature: des chantiers rattaches et des orphelins,
// les uns et les autres nommes dans le registre RH.
const DONNEES = () => ({
  erp_sites: [
    { site: 'MARUWA', site_name: 'Maruwa Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1A' },
    { site: 'SIRIWON', site_name: 'Siriwon Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '2B' },
    { site: 'KATAMI', site_name: 'Katami Yard', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway', section: '1A' },
    // Un orphelin: ni projet ni section. Il ne doit tomber sous aucune route.
    { site: 'AKURE', site_name: 'Akure Yard', org: 'Hitech Construction' },
  ],
  hr_sites: [
    { month: '2026-11', name: 'Maruwa Yard', headcount: 300 },
    { month: '2026-11', name: 'Siriwon Yard', headcount: 200 },
    { month: '2026-11', name: 'Katami Yard', headcount: 150 },
    { month: '2026-11', name: 'Akure Yard', headcount: 400 },
  ],
  reg_sites: [{ site_name: 'Maruwa Yard', snapshot_on: '2026-11-20' }],
  dd_sites: [],
});

function charge(data, params) {
  const win = {};
  const ctx = {
    window: win,
    SK_DATA: data,
    console,
    dash: {
      params: () => Object.assign({ org: '', site: '', period: 'ytd' }, params || {}),
      data: (id) => (Object.prototype.hasOwnProperty.call(data, id)
        ? { status: 'ok', data: data[id] } : { status: 'missing', data: null }),
      calc: () => {},
      draw: () => {},
    },
  };
  ctx.globalThis = ctx;
  win.SK_DATA = data;
  vm.createContext(ctx);
  // On extrait roadKeys seul: le fichier entier declare des calculs qui
  // demandent un runtime complet, et ce n est pas lui qu on teste ici.
  const src = fs.readFileSync(SRC, 'utf8');
  const i = src.indexOf('const roadKeys = () => {');
  const j = src.indexOf('const orgOk = (r) => {');
  const siteOfOrgSrc = src.slice(src.indexOf('const siteOfOrg = '), i);
  vm.runInContext(siteOfOrgSrc + src.slice(i, j) + '\nwindow.roadKeys = roadKeys;', ctx);
  return win.roadKeys;
}

test('une route seule atteint ses chantiers', () => {
  const keys = charge(DONNEES(), { org: 'Lagos-Calabar Coastal Road' })();
  assert.ok(keys, 'sans cela la carte retombe sur le chiffre entreprise, donc sur un tiret');
  assert.deepStrictEqual([...keys].sort(), ['MARUWA', 'SIRIWON']);
});

test('le code court atteint les memes chantiers que le nom long', () => {
  const parCode = charge(DONNEES(), { org: 'LCCH' })();
  const parNom = charge(DONNEES(), { org: 'Lagos-Calabar Coastal Road' })();
  assert.deepStrictEqual([...parCode].sort(), [...parNom].sort(),
    'les deux ecritures de la meme route doivent rendre la meme chose');
});

test('une route ne ramasse pas les chantiers de l autre', () => {
  const keys = charge(DONNEES(), { org: 'Sokoto-Badagry Super Highway' })();
  assert.deepStrictEqual([...keys], ['KATAMI']);
});

test('un chantier sans projet ne tombe sous aucune route', () => {
  const l = charge(DONNEES(), { org: 'Lagos-Calabar Coastal Road' })();
  const s = charge(DONNEES(), { org: 'Sokoto-Badagry Super Highway' })();
  assert.ok(!l.has('AKURE') && !s.has('AKURE'),
    '43 des 65 chantiers sont dans ce cas: les attribuer au hasard mettrait de vrais chiffres sous la mauvaise route');
});

test('un chantier choisi laisse la main a siteKeys', () => {
  const keys = charge(DONNEES(), { org: 'LCCH', site: 'MARUWA' })();
  assert.strictEqual(keys, null,
    'roadKeys ne doit agir que faute de chantier choisi, sinon il elargirait la selection');
});

test('sans filtre, rien n est restreint', () => {
  assert.strictEqual(charge(DONNEES(), {})(), null);
});

test('une route inconnue ne rend pas un ensemble vide', () => {
  assert.strictEqual(charge(DONNEES(), { org: 'Route Inexistante' })(), null,
    'null laisse le comportement entreprise; un ensemble vide viderait tout');
});
