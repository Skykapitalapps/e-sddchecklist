/* Le filtre du tableau de bord, dit en sections du corridor.
 *
 * Ces essais portent sur corridorSectionsFor : quelle selection restreint les
 * trois figures, laquelle ne restreint pas, et surtout ce que la phrase
 * d explication raconte. Les trois defauts qu ils verrouillent :
 *   - un code ROLLUP sans ligne au registre (section a sous-section unique,
 *     Sokoto-Badagry 1 et 2) repondait "does not appear in the corridor files" ;
 *   - une section jamais echantillonnee (Sokoto-Badagry 3) vidait les trois
 *     figures sous une pastille "exacte" ;
 *   - un chantier rattache a cette section etait declare "not attached".
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'client', 'src', 'components', 'CorridorPanel.jsx');
const src = fs.readFileSync(SRC, 'utf8');
const i = src.indexOf('const AXIS_ALIASES');
const j = src.indexOf('// La fenetre du tableau de bord');
assert.ok(i !== -1 && j > i, 'les ancres du bloc extrait existent dans CorridorPanel.jsx');
const corridorSectionsFor = new Function(
  src.slice(i, j).replace(/^export /gm, '') + '\nreturn corridorSectionsFor;',
)();

// La forme des lignes reprend le serveur (esg-dashboard.js) : des chantiers
// erp_sites, et des rollups qui n existent que pour les groupes a plusieurs
// sous-sections. Tout est invente.
const ROWS = [
  { site: 'MARUWA', site_name: 'Maruwa Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1A - Victoria Island' },
  { site: 'SOKOTO1', site_name: 'Sokoto Yard', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway', section: '1A - Sokoto' },
  { site: 'ATAN', site_name: 'Atan Yard', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry Super Highway', section: '3A - Atan' },
  { site: 'ABUJA', site_name: 'Abuja Office', org: 'Hitech Construction' },
  { site: 'ROLLUP:LCCH:2', org: 'Lagos-Calabar Coastal Road', site_type: 'Section rollup', rollup_project: 'LCCH', rollup_digit: '2' },
  { site: 'ROLLUP:SBSH:3', org: 'Sokoto-Badagry Super Highway', site_type: 'Section rollup', rollup_project: 'SBSH', rollup_digit: '3' },
];

test('aucun filtre : tout le corridor, sans phrase', () => {
  const r = corridorSectionsFor({ org: '', site: '' }, ROWS);
  assert.strictEqual(r.sections, null);
  assert.strictEqual(r.exact, true);
});

test('un code ROLLUP sans ligne au registre restreint quand meme -- le code porte tout', () => {
  const r = corridorSectionsFor({ org: 'Sokoto-Badagry Super Highway', site: 'ROLLUP:SBSH:1' }, ROWS);
  assert.deepStrictEqual(r.sections, ['SBS-S1'],
    'Section 1 de Sokoto-Badagry est mesuree : le filtre doit la trouver sans ligne de rollup');
  assert.strictEqual(r.exact, true);
});

test('un rollup present au registre restreint comme avant', () => {
  const r = corridorSectionsFor({ org: 'Lagos-Calabar Coastal Road', site: 'ROLLUP:LCCH:2' }, ROWS);
  assert.deepStrictEqual(r.sections, ['LCCH-S2']);
  assert.strictEqual(r.exact, true);
});

test('une section jamais echantillonnee ne vide pas les figures, et le dit', () => {
  const r = corridorSectionsFor({ org: 'Sokoto-Badagry Super Highway', site: 'ROLLUP:SBSH:3' }, ROWS);
  assert.strictEqual(r.sections, null, 'restreindre sur SBS-S3 viderait les trois figures');
  assert.strictEqual(r.exact, false);
  assert.match(r.why, /no sampling point/);
});

test('un code ROLLUP d une route inconnue garde l ancien message', () => {
  const r = corridorSectionsFor({ org: 'Autre route', site: 'ROLLUP:AUTRE:9' }, ROWS);
  assert.strictEqual(r.sections, null);
  assert.match(r.why, /does not appear in the corridor files/);
});

test('un chantier d une section mesuree remonte a sa section', () => {
  const r = corridorSectionsFor({ org: 'Hitech Construction', site: 'MARUWA' }, ROWS);
  assert.deepStrictEqual(r.sections, ['LCCH-S1']);
  assert.strictEqual(r.exact, false);
  assert.match(r.why, /stop at the section/);
});

test('un chantier rattache a une section sans mesure n est plus dit "not attached"', () => {
  const r = corridorSectionsFor({ org: 'Hitech Construction', site: 'ATAN' }, ROWS);
  assert.strictEqual(r.sections, null);
  assert.match(r.why, /no sampling point/);
  assert.match(r.why, /Atan Yard/);
  assert.doesNotMatch(r.why, /not attached/,
    'ce chantier EST rattache : l ancien message etait faux pour lui');
});

test('un chantier sans projet ni section garde le message "not attached"', () => {
  const r = corridorSectionsFor({ org: 'Hitech Construction', site: 'ABUJA' }, ROWS);
  assert.strictEqual(r.sections, null);
  assert.match(r.why, /not attached/);
});

test('un projet entier ecarte ses sections sans mesure, et le compte est dit', () => {
  const r = corridorSectionsFor({ org: 'Sokoto-Badagry Super Highway', site: '' }, ROWS);
  assert.deepStrictEqual(r.sections, ['SBS-S1'], 'S1 mesuree gardee, S3 sans mesure ecartee');
  assert.strictEqual(r.exact, true);
  assert.match(r.why, /1 section of this road has no sampling point/);
});
