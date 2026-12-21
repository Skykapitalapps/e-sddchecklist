/* La fenetre du tableau de bord, dite en campagnes du corridor.
 *
 * Les releves du corridor sont trimestriels, le filtre raisonne en mois. Ces
 * essais portent sur la traduction entre les deux: ce qui est garde, ce qui est
 * ecarte, et surtout ce qui ne doit JAMAIS disparaitre.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'client', 'src', 'components', 'CorridorPanel.jsx');
const src = fs.readFileSync(SRC, 'utf8');
const i = src.indexOf('export function corridorPeriodsFor');
const j = src.indexOf('export default function');
const corridorPeriodsFor = new Function(
  src.slice(i, j).replace(/^export /m, '') + '\nreturn corridorPeriodsFor;',
)();

const CAMPAGNES = [
  'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026',
  'Baseline 2024', 'Baseline 2026', 'Baseline 2024\u201325',
];

test('une annee en cours ne garde que ses trimestres', () => {
  const r = corridorPeriodsFor('2026-01', '2026-11', CAMPAGNES);
  assert.deepStrictEqual(r, ['Q1 2026', 'Q2 2026', 'Q3 2026']);
});

test('un seul mois garde le trimestre qui le contient', () => {
  const r = corridorPeriodsFor('2026-05', '2026-05', CAMPAGNES);
  assert.deepStrictEqual(r, ['Q2 2026'], 'mai tombe dans Q2, et seulement Q2');
});

test('un trimestre a cheval sur la bordure est garde', () => {
  // Fevrier a avril touche Q1 (jan-mar) et Q2 (avr-juin).
  const r = corridorPeriodsFor('2026-02', '2026-04', CAMPAGNES);
  assert.deepStrictEqual(r, ['Q1 2026', 'Q2 2026'],
    'une campagne mesuree en partie dans la fenetre reste: la jeter viderait la page');
});

test('une fenetre a cheval sur deux annees prend les deux', () => {
  const r = corridorPeriodsFor('2025-11', '2026-02', CAMPAGNES);
  assert.deepStrictEqual(r, ['Q4 2025', 'Q1 2026']);
});

test('les lignes de reference ne sont jamais listees', () => {
  const r = corridorPeriodsFor('2026-01', '2026-12', CAMPAGNES);
  assert.ok(!r.some((x) => /baseline/i.test(x)),
    'la reference n est pas une mesure de la periode: la page la garde toujours, de son cote');
});

test('sans bornes lisibles on ne restreint pas', () => {
  assert.strictEqual(corridorPeriodsFor('', '', CAMPAGNES), null);
  assert.strictEqual(corridorPeriodsFor('2026-01', '', CAMPAGNES), null);
  assert.strictEqual(corridorPeriodsFor('pas-une-date', '2026-05', CAMPAGNES), null);
  assert.strictEqual(corridorPeriodsFor('2026-01', '2026-05', null), null);
});

test('une fenetre sans aucune campagne ne restreint pas plutot que de tout vider', () => {
  const r = corridorPeriodsFor('2030-01', '2030-03', CAMPAGNES);
  assert.strictEqual(r, null,
    'rien de date dans la fenetre: mieux vaut ne pas restreindre que rendre une page vide');
});
