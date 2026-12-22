/* Le filtre Projet du tableau de bord atteint les chantiers de la route.
 *
 * Les releves cliniques et le registre des chantiers portent l organisation
 * ("Hitech Construction"), jamais la route : orgOk comparait r.org au projet
 * choisi, ne trouvait jamais d egalite, et toutes les cartes OHS
 * s eteignaient pendant que l effectif repondait. Ces essais extraient
 * orgOk/roadKeys du source de la page (comme test/corridor-sections.test.js)
 * et verifient la doctrine : une route atteint ses chantiers rattaches, un
 * chiffre d entreprise (ligne sans chantier) ne sort jamais sous son nom.
 *
 * Toutes les valeurs ci-dessous sont inventees pour l essai.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'js', 'sk-calcs.js'),
  'utf8'
);

// La tranche qui definit DESIG, sectionCoverage, siteKeys, siteOfOrg,
// roadKeys et orgOk -- bornee par deux ancres stables du fichier.
const debut = source.indexOf('const DESIG =');
const fin = source.indexOf('// What the current filter means for the grievance register');
assert.ok(debut >= 0 && fin > debut, 'les ancres de la tranche existent');
const tranche = source.slice(debut, fin);

// Un petit monde : deux routes, un chantier rattache, un chantier sans
// projet, et les parametres du tableau de bord sous notre controle.
const monde = (params) => {
  const SK_DATA = {
    erp_sites: [
      { site: 'YARD-A', site_name: 'Yard A', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road' },
      { site: 'YARD-B', site_name: 'Yard B', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway' },
      { site: 'YARD-SANS', site_name: 'Yard sans projet', org: 'Hitech Construction', project: null, project_name: null },
    ],
    dd_sites: [],
  };
  const fab = new Function('dash', 'window', 'globalThis',
    tranche + '\nreturn { orgOk, roadKeys };');
  const faux = { params: () => params };
  const glob = { SK_DATA };
  return fab(faux, glob, glob);
};

test('sans filtre, tout passe', () => {
  const { orgOk } = monde({ org: '', site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: null }), true);
});

test('une route atteint ses chantiers rattaches, pas ceux des autres', () => {
  const { orgOk } = monde({ org: 'LCCH', site: '' });
  // La ligne clinique d un chantier de la route passe...
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), true);
  // ...pas celle d un chantier de l autre route, ni d un chantier non rattache.
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-B' }), false);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-SANS' }), false);
});

test('un chiffre d entreprise (ligne sans chantier) ne sort jamais sous une route', () => {
  const { orgOk } = monde({ org: 'LCCH', site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: null }), false);
});

test('le nom long de la route atteint les memes chantiers que son code', () => {
  const { orgOk } = monde({ org: 'Sokoto Badagry', site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-B' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), false);
});

test('une ligne qui porte deja l org choisie passe sans detour (doleances)', () => {
  const { orgOk } = monde({ org: 'LCCH', site: '' });
  assert.equal(orgOk({ org: 'LCCH', site: 'Kebbi Section 2' }), true);
});
