/* Le flux E&S (contrat skykapital-es/1), cote consommateur.
 *
 * Ces essais portent sur les deux fonctions pures de scripts/pull-es-feed.js :
 * validateFeed (la porte -- rien de personnel, rien d'illisible) et mapFeed
 * (l'estampillage par espace de travail, la ou le cloisonnement se joue).
 * Toutes les valeurs ci-dessous sont INVENTEES.
 */
const test = require('node:test');
const assert = require('node:assert');
const { validateFeed, mapFeed, FORMAT } = require('../scripts/pull-es-feed.js');

const feedOk = () => ({
  format: FORMAT,
  organisation: 'Client Test',
  generated_at: '2026-12-01T00:00:00.000Z',
  window: { from: '2026-10', to: '2026-11' },
  indicators: [{ key: 'manhours', label: 'Manhours', unit: 'h', derived: false }],
  sites: [
    { code: 'YARD-A', name: 'Yard A', project: 'P1', section: null, state: 'Lagos', segment: 'construction', active: true, headcount_now: 10 },
    { code: 'YARD-B', name: 'Yard B', project: null, section: null, state: null, segment: 'plant', active: false, headcount_now: 0 },
  ],
  site_months: [
    {
      site: 'YARD-A', month: '2026-11',
      weeks_expected: 5, weeks_approved_hse: 4, weeks_approved_hr: 4,
      hse: { manhours: 800, lost_time_incidents: 0, near_misses: 2 },
      hr: { headcount: 10, transfers_in: 1, transfers_out: 0, resignations: 0, terminations: 0, grievances_raised: 1, grievances_closed: 1, grievances_open: 2 },
    },
    { site: 'YARD-A', month: '2026-10', weeks_expected: 4, weeks_approved_hse: 0, weeks_approved_hr: 1, hse: null, hr: { headcount: 9 } },
  ],
});

test('un flux conforme passe', () => {
  assert.deepStrictEqual(validateFeed(feedOk()), { ok: true });
});

test('un format inconnu est refuse', () => {
  const f = feedOk();
  f.format = 'autre-chose/9';
  assert.strictEqual(validateFeed(f).ok, false);
});

test('un mois illisible est refuse', () => {
  const f = feedOk();
  f.site_months[0].month = '2026-13';
  assert.strictEqual(validateFeed(f).ok, false);
});

test('un mois pour un chantier inconnu est refuse', () => {
  const f = feedOk();
  f.site_months[0].site = 'YARD-FANTOME';
  assert.strictEqual(validateFeed(f).ok, false);
});

test('une valeur hse non numerique est refusee', () => {
  const f = feedOk();
  f.site_months[0].hse.manhours = 'beaucoup';
  assert.strictEqual(validateFeed(f).ok, false);
});

test('une cle hr hors contrat est refusee -- la porte aux donnees personnelles', () => {
  const f = feedOk();
  f.site_months[0].hr.complainant_name = 'Quelqu un';
  const r = validateFeed(f);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /complainant_name/);
});

test('une liste dans hr est refusee, meme sous une cle admise', () => {
  const f = feedOk();
  f.site_months[0].hr.grievances_raised = [{ ref: 'GRV-001' }];
  assert.strictEqual(validateFeed(f).ok, false);
});

test('mapFeed estampille chaque ligne de l espace de travail', () => {
  const { sites, months } = mapFeed(feedOk(), 7, '2026-12-21T00:00:00.000Z');
  assert.strictEqual(sites.length, 2);
  assert.strictEqual(months.length, 2);
  assert.ok(sites.every((s) => s.workspace_id === 7));
  assert.ok(months.every((m) => m.workspace_id === 7));
  const a = sites.find((s) => s.code === 'YARD-A');
  assert.strictEqual(a.headcount_now, 10);
  const nov = months.find((m) => m.month === '2026-11');
  assert.strictEqual(nov.site_code, 'YARD-A');
  assert.strictEqual(nov.hse.manhours, 800);
  assert.strictEqual(nov.hr.headcount, 10);
});

test('mapFeed garde l absence comme absence, jamais 0', () => {
  const { months } = mapFeed(feedOk(), 7, '2026-12-21T00:00:00.000Z');
  const oct = months.find((m) => m.month === '2026-10');
  assert.strictEqual(oct.hse, null, 'aucune semaine HSE approuvee : null, pas {}');
  assert.strictEqual(oct.hr.headcount, 9);
});

test('un nom libre comme cle hse est refuse : la porte aux textes et aux noms', () => {
  const f = feedOk();
  f.site_months[0].hse = { 'John Smith licencie le 3 nov': 1 };
  const r = validateFeed(f);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /cle hse illisible/);
});

test('une cle hse honnete passe, une MAJUSCULE non', () => {
  const f = feedOk();
  f.site_months[0].hse = { lost_time_injuries: 0 };
  assert.strictEqual(validateFeed(f).ok, true);
  f.site_months[0].hse = { Lost_Time: 0 };
  assert.strictEqual(validateFeed(f).ok, false);
});

test('un deluge de cles hse est refuse (plafond)', () => {
  const f = feedOk();
  const gros = {};
  for (let i = 0; i < 201; i++) gros['cle_' + i] = 0;
  f.site_months[0].hse = gros;
  const r = validateFeed(f);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /plafond/);
});
