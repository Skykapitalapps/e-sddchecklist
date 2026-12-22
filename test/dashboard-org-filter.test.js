/* Le filtre Projet du tableau de bord atteint tout ce que la route ventile.
 *
 * Le menu Projet emet le NOM LONG de la route ('Lagos-Calabar Coastal Road')
 * et reecrit toute autre graphie vers lui. Les registres, eux, ecrivent trois
 * choses : les releves cliniques portent l organisation ("Hitech
 * Construction") et un code de chantier ; les doleances et le suivi portent le
 * code court ('LCCH') ou une abreviation ('Sokoto Badagry') ; le registre des
 * chantiers porte le couple (project, project_name). orgOk doit relier les
 * trois : par roadKeys (les chantiers que la route atteint) pour les releves
 * par chantier, par sameRoad (la table d equivalences du menu, exposee en
 * SK.roadMatch) pour les registres qui nomment la route autrement.
 *
 * Ces essais extraient orgOk/roadKeys du source de sk-calcs.js et
 * pairsOf/sameRoad du source de sk-lib.js (comme test/corridor-sections),
 * et tournent avec les valeurs QUE LE MENU EMET -- la premiere version de ce
 * fichier testait 'LCCH' nu, une graphie que la page reecrit aussitot, donc
 * elle prouvait un contrat que la production n execute jamais.
 *
 * Toutes les valeurs ci-dessous sont inventees pour l essai.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const lis = (f) => fs.readFileSync(
  path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'js', f), 'utf8');

// La tranche de sk-calcs qui definit DESIG, siteOfOrg, roadKeys, roadPairs et
// orgOk -- bornee par deux ancres stables du fichier.
const calcs = lis('sk-calcs.js');
const dC = calcs.indexOf('const DESIG =');
const fC = calcs.indexOf('// What the current filter means for the grievance register');
assert.ok(dC >= 0 && fC > dC, 'les ancres de sk-calcs existent');
const trancheCalcs = calcs.slice(dC, fC);

// La tranche de sk-lib qui definit NRM, pairsOf, sameRoad et les expose.
const lib = lis('sk-lib.js');
const ANCRE_EXPO = 'SK.roadMatch = { pairsOf, sameRoad };';
const dL = lib.indexOf('const NRM =');
const fL = lib.indexOf(ANCRE_EXPO);
assert.ok(dL >= 0 && fL > dL, 'les ancres de sk-lib existent');
const trancheLib = lib.slice(dL, fL + ANCRE_EXPO.length);

const LCCH_LONG = 'Lagos-Calabar Coastal Road';
const SBSH_LONG = 'Sokoto-Badagry Super Highway';

// Un petit monde : deux routes sous leurs trois graphies, un chantier par
// route, un chantier sans rattachement, et les parametres sous controle.
const monde = (params) => {
  const SK_DATA = {
    erp_sites: [
      { site: 'YARD-A', site_name: 'Yard A', org: 'Hitech Construction', project: 'LCCH', project_name: LCCH_LONG },
      { site: 'YARD-B', site_name: 'Yard B', org: 'Hitech Construction', project: 'SBSH', project_name: SBSH_LONG },
      { site: 'YARD-SANS', site_name: 'Yard sans projet', org: 'Hitech Construction', project: null, project_name: null },
    ],
    dd_sites: [
      // Une ligne de rollup, comme le serveur les fabrique : le code court des
      // doleances d un cote, le nom long de l autre.
      { site: 'ROLLUP:LCCH:2', site_name: 'Section 2 (whole section)', site_type: 'Section rollup', rollup_project: 'LCCH', org: LCCH_LONG },
    ],
  };
  const glob = { SK_DATA };
  const fabLib = new Function('SK', trancheLib + '\nreturn SK;');
  glob.SK = fabLib({});
  const fab = new Function('dash', 'window', 'globalThis',
    trancheCalcs + '\nreturn { orgOk, roadKeys };');
  return fab({ params: () => params }, glob, glob);
};

test('sans filtre, tout passe', () => {
  const { orgOk } = monde({ org: '', site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: null }), true);
});

test('le NOM LONG (ce que le menu emet) atteint les releves cliniques de la route', () => {
  const { orgOk } = monde({ org: LCCH_LONG, site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-B' }), false);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-SANS' }), false);
});

test('le NOM LONG atteint aussi les doleances, ecrites en code court', () => {
  const { orgOk } = monde({ org: LCCH_LONG, site: '' });
  // Le registre doleances ecrit 'LCCH' ; la table d equivalences (erp + dd)
  // relie ce code au nom long que le menu emet.
  assert.equal(orgOk({ org: 'LCCH', site: 'Kebbi Section 2' }), true);
  // ...et l abreviation de l autre route ne passe pas sous ce nom-ci.
  assert.equal(orgOk({ org: 'Sokoto Badagry', site: 'Sokoto Section 1' }), false);
});

test('l abreviation des doleances passe sous le nom long de SA route', () => {
  const { orgOk } = monde({ org: SBSH_LONG, site: '' });
  assert.equal(orgOk({ org: 'Sokoto Badagry', site: 'Sokoto Section 1' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-B' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), false);
});

test('un chiffre d entreprise (ligne sans chantier) ne sort jamais sous une route', () => {
  const { orgOk } = monde({ org: LCCH_LONG, site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: null }), false);
});

test('une graphie abregee choisie (lien partage) atteint encore les chantiers', () => {
  // Avant la reecriture du menu, un lien partage peut porter l abreviation.
  const { orgOk } = monde({ org: 'Sokoto Badagry', site: '' });
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-B' }), true);
  assert.equal(orgOk({ org: 'Hitech Construction', site: 'YARD-A' }), false);
});

test('une ligne qui porte deja l org choisie passe sans detour', () => {
  const { orgOk } = monde({ org: 'LCCH', site: '' });
  assert.equal(orgOk({ org: 'LCCH', site: 'Kebbi Section 2' }), true);
});
