/* Le SMR : ce que chaque ligne mesure vraiment.
 *
 * sk-smr.js est un script de navigateur, pas un module. On lui fabrique ici le
 * minimum dont il a besoin -- un `window`, un `dash` et des jeux de donnees --
 * puis on lit les lignes qu il produit.
 *
 * Ces tests portent sur le SENS des chiffres, pas sur leur mise en forme. Un
 * libelle qui promet autre chose que ce que le champ mesure est le defaut le
 * plus couteux dans un rapport preteur, parce que le lecteur ne peut pas le
 * voir : il lit un nombre sous un intitule et le croit.
 *
 * Aucune donnee reelle ici. Tout est invente.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'js', 'sk-smr.js');

/* Monte sk-smr.js sur des donnees fabriquees et rend ses lignes a plat. */
function build(data, params) {
  const win = {};
  const dash = {
    params: () => Object.assign({ org: '', site: '', period: 'ytd' }, params || {}),
    data: (id) => (Object.prototype.hasOwnProperty.call(data, id)
      ? { status: 'ok', data: data[id] }
      : { status: 'missing', data: null }),
  };
  const ctx = { window: win, dash, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, 'utf8'), ctx, { filename: 'sk-smr.js' });
  const out = win.SK.smrRows();
  const flat = [];
  (out.groups || []).forEach((g) => (g.rows || []).forEach((r) => flat.push(r)));
  return { out, flat, byLabel: (s) => flat.find((r) => r.label && r.label.indexOf(s) >= 0) };
}

/* Un mois de registre HSE, sans deces, et un mois de clinique avec un deces.
   Le second ne doit JAMAIS alimenter la ligne PS2.2. */
const BASE = () => ({
  // La fenetre de periode : c est elle qui donne ses colonnes au tableau.
  // Sans elle, sk-smr rend 41 lignes toutes vides -- ce qui est correct, mais
  // ne teste rien.
  period: [{ window: 'current', from: '2026-11', to: '2026-11', label: 'Nov 2026' }],
  erp_sites: [
    { site: 'Y1', site_name: 'Yard One', project: 'ROAD1', project_name: 'Road Number One', org: 'Contractor' },
    { site: 'Y2', site_name: 'Yard Two', project: 'ROAD2', project_name: 'Road Number Two', org: 'Contractor' },
  ],
  hse_month: [{ month: '2026-11', org: 'Contractor', site: null, fatalities: 0, diesel_l: 100 }],
  ohs_month: [{ month: '2026-11', org: 'Contractor', site: 'Y1', ohs_fatalities: 1 }],
  dd_grievances: [],
  dd_env_monitoring: [],
  hr_month: [],
  hr_nationality: [],
});

test('un deces vu par la clinique ne devient pas un deces professionnel', () => {
  const { byLabel } = build(BASE(), {});
  const r = byLabel('Fatalities (worker)');
  assert.ok(r, 'la ligne des deces doit exister');
  // Le registre HSE dit 0. La clinique dit 1, sans lien au travail etabli.
  // La ligne PS2.2 doit suivre le registre HSE.
  assert.strictEqual(r.total, 0,
    'la ligne doit valoir 0 (le registre HSE), pas 1 (la clinique)');
});

test('sans releve HSE la ligne des deces rend un tiret, pas un zero', () => {
  const d = BASE();
  d.hse_month = [];
  const { byLabel } = build(d, {});
  const r = byLabel('Fatalities (worker)');
  assert.strictEqual(r.total, null,
    'aucun registre HSE : la valeur est inconnue, donc null, jamais 0');
});

test('les depassements comptent des releves et le disent', () => {
  const { flat } = build(BASE(), {});
  const labels = flat.map((r) => r.label || '');
  assert.ok(labels.some((l) => l.indexOf('readings outside limit') >= 0),
    'le libelle doit dire "readings outside limit"');
  assert.ok(!labels.some((l) => l.indexOf('exceedance incidents') >= 0),
    'plus aucun libelle ne doit dire "exceedance incidents" : une ligne est un releve, pas un evenement');
});

test('un mois dont aucun releve n est evaluable rend un tiret, pas zero', () => {
  const d = BASE();
  // Deux relevés d air sans aucune limite : ni conformes ni non conformes.
  d.dd_env_monitoring = [
    { domain: 'air_quality', campaign_date: '2026-11-10', value: 7, limit_max: null, limit_min: null, scorable: false, is_baseline: false, org: 'Contractor', site: 'Y1' },
    { domain: 'air_quality', campaign_date: '2026-11-10', value: 9, limit_max: null, limit_min: null, scorable: false, is_baseline: false, org: 'Contractor', site: 'Y1' },
  ];
  const { byLabel } = build(d, {});
  const r = byLabel('Air-quality / dust readings outside limit');
  assert.ok(r, 'la ligne air doit exister');
  assert.strictEqual(r.total, null,
    'rien n etait evaluable : la valeur est inconnue, pas un zero rassurant');
});

test('un releve evaluable hors limite est bien compte', () => {
  const d = BASE();
  d.dd_env_monitoring = [
    { domain: 'air_quality', campaign_date: '2026-11-10', value: 50, limit_max: 10, limit_min: null, scorable: true, is_baseline: false, org: 'Contractor', site: 'Y1' },
    { domain: 'air_quality', campaign_date: '2026-11-10', value: 2, limit_max: 10, limit_min: null, scorable: true, is_baseline: false, org: 'Contractor', site: 'Y1' },
  ];
  const { byLabel } = build(d, {});
  const r = byLabel('Air-quality / dust readings outside limit');
  assert.strictEqual(r.total, 1, 'un seul des deux releves depasse sa limite');
});

test('aucune ligne ne promet un Scope 2 qui n est pas calcule', () => {
  const { flat } = build(BASE(), {});
  const ghg = flat.find((r) => (r.label || '').indexOf('GHG emissions') >= 0);
  assert.ok(ghg, 'la ligne GHG doit exister');
  assert.ok(ghg.label.indexOf('Scope 2') < 0,
    'le libelle ne doit pas promettre un Scope 2 : electricity_kwh est nul et le facteur reseau n est jamais lu');
});

test('la nationalite n est plus presentee comme de la main d oeuvre locale', () => {
  const { flat } = build(BASE(), {});
  const labels = flat.map((r) => r.label || '');
  assert.ok(!labels.some((l) => l.indexOf('% local workforce') >= 0),
    'plus de "% local workforce" : le champ lit la nationalite, pas la commune d origine');
  assert.ok(labels.some((l) => l.indexOf('% Nigerian nationals') >= 0),
    'le libelle doit nommer ce qui est reellement mesure');
});

test('la ligne RAP dit qu elle compte l etat actuel', () => {
  const { flat } = build(BASE(), {});
  const r = flat.find((x) => (x.label || '').indexOf('RAP/LRP') >= 0);
  assert.ok(r, 'la ligne RAP doit exister');
  assert.ok(r.label.indexOf('NOW') >= 0 || r.label.indexOf('no status history') >= 0,
    'le registre ne garde pas d historique : le libelle ne doit pas promettre un etat a la cloture');
});

test('la ligne securite ne compare plus un compte a une cible "substantiated"', () => {
  const { flat } = build(BASE(), {});
  const r = flat.find((x) => (x.label || '').indexOf('security') >= 0);
  assert.ok(r, 'la ligne securite doit exister');
  assert.ok(String(r.target || '').indexOf('substantiated') < 0,
    'rien n enregistre le caractere fonde d une doleance : la cible ne peut pas le supposer');
});

/* --- le defaut de vocabulaire entre les deux registres --- */

test('choisir le nom long d une route trouve les doleances enregistrees sous son code', () => {
  const d = BASE();
  d.dd_grievances = [
    { org: 'ROAD1', site: 'Section A', received_on: '2026-11-05', status: 'open', nature: 'Other' },
    { org: 'ROAD1', site: 'Section A', received_on: '2026-11-08', status: 'open', nature: 'Other' },
  ];
  // Le menu propose le nom long ; le registre porte le code.
  const { byLabel } = build(d, { org: 'Road Number One' });
  const r = byLabel('Community grievances received');
  assert.strictEqual(r.total, 2,
    'les deux doleances doivent etre vues : "Road Number One" et "ROAD1" sont la meme route');
});

test('une route ne ramasse pas les doleances de l autre', () => {
  const d = BASE();
  d.dd_grievances = [
    { org: 'ROAD1', site: 'Section A', received_on: '2026-11-05', status: 'open', nature: 'Other' },
    { org: 'ROAD2', site: 'Section B', received_on: '2026-11-06', status: 'open', nature: 'Other' },
  ];
  const { byLabel } = build(d, { org: 'Road Number Two' });
  const r = byLabel('Community grievances received');
  assert.strictEqual(r.total, 1,
    'seule la doleance de la deuxieme route compte');
});

test('un nom abrege rejoint le nom complet sans melanger deux routes', () => {
  const d = BASE();
  d.erp_sites = [
    { site: 'Y1', site_name: 'Yard One', project: 'SB', project_name: 'Sokoto-Badagry Super Highway', org: 'Contractor' },
  ];
  d.dd_grievances = [
    { org: 'Sokoto Badagry', site: 'Sec', received_on: '2026-11-05', status: 'open', nature: 'Other' },
  ];
  const { byLabel } = build(d, { org: 'Sokoto-Badagry Super Highway' });
  const r = byLabel('Community grievances received');
  assert.strictEqual(r.total, 1,
    '"Sokoto Badagry" et "Sokoto-Badagry Super Highway" sont la meme route');
});

test('le tableau garde ses 41 lignes', () => {
  const { flat } = build(BASE(), {});
  assert.strictEqual(flat.length, 41,
    'le modele du SMR a 41 lignes : aucune correction ne doit en ajouter ni en retirer');
});

// ---------------------------------------------------------------------------
// Le filtre "section entiere"
//
// Le menu offre "Section 1 (whole section)", dont le code -- ROLLUP:<route>:<n>
// -- n existe dans AUCUN registre: c est une etiquette de regroupement. Une
// comparaison litterale rendait donc une feuille de 41 lignes entierement en
// tirets sous un en-tete qui nommait correctement la section.
// ---------------------------------------------------------------------------

const scenarioRollup = () => ({
  period: [{ window: 'current', from: '2026-11', to: '2026-11', label: 'Nov 2026' }],
  erp_sites: [
    { site: 'Y1A', site_name: 'Yard 1A', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1A' },
    { site: 'Y1B', site_name: 'Yard 1B', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '1B' },
    { site: 'Y2', site_name: 'Yard 2', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar Coastal Road', section: '2' },
  ],
  dd_sites: [
    { site: 'LCCH-S1', site_name: 'Section 1', org: 'LCCH', org_name: 'Lagos-Calabar Coastal Road' },
    { site: 'LCCH-S2', site_name: 'Section 2', org: 'LCCH', org_name: 'Lagos-Calabar Coastal Road' },
  ],
  dd_grievances: [
    { org: 'LCCH', site: 'LCCH-S1', received_on: '2026-11-03', status: 'open', category: 'noise' },
    { org: 'LCCH', site: 'LCCH-S1', received_on: '2026-11-08', status: 'closed', category: 'dust' },
    { org: 'LCCH', site: 'LCCH-S2', received_on: '2026-11-09', status: 'open', category: 'access' },
  ],
});
const valeurs = (flat) => flat.flatMap((r) => (r.cells || [])
  .filter((c) => typeof c === 'number'));

test('une section entiere atteint les doleances de ses sous-sections', () => {
  const { flat } = build(scenarioRollup(), { org: 'LCCH', site: 'ROLLUP:LCCH:1' });
  assert.ok(valeurs(flat).some((n) => n > 0),
    'le code ROLLUP n existe dans aucun registre: sans expansion la feuille sort entierement en tirets');
});

test('une section entiere ne ramasse pas les doleances de la voisine', () => {
  const s1 = build(scenarioRollup(), { org: 'LCCH', site: 'ROLLUP:LCCH:1' });
  const tout = build(scenarioRollup(), { org: 'LCCH', site: '' });
  const somme = (b) => valeurs(b.flat).reduce((a, n) => a + n, 0);
  assert.ok(somme(s1) > 0, 'la section 1 porte deux doleances: elle doit compter');
  assert.ok(somme(s1) < somme(tout),
    'deux doleances sur trois: la section doit compter moins que la route entiere');
});

test('un code ROLLUP sans correspondance ne vide pas la feuille', () => {
  const vide = build(scenarioRollup(), { org: 'LCCH', site: 'ROLLUP:LCCH:9' });
  const tout = build(scenarioRollup(), { org: 'LCCH', site: '' });
  assert.deepStrictEqual(valeurs(vide.flat), valeurs(tout.flat),
    'une section inexistante garde la route pour perimetre plutot que de tout vider');
});

/* ------------------------------------------------------- notes de couverture
   La feuille imprime ce que chaque silence veut dire. Chaque note doit sortir
   quand son cas se presente, se taire sinon, et porter les chiffres du
   registre -- jamais un texte ecrit d avance. */

test('le rapport HSE partiel imprime sa couverture en note', () => {
  const d = BASE();
  d.hse_month = [{ month: '2026-11', org: 'Contractor', site: null, fatalities: 0, sites_reported: 3, sites_expected: 9 }];
  const { out } = build(d, {});
  const n = (out.notes || []).find((s) => s.indexOf('consolidated HSE report') >= 0);
  assert.ok(n, 'une note de couverture HSE doit exister');
  assert.ok(n.indexOf('3 of 9') >= 0, 'la note porte les chiffres du registre');
  assert.ok(n.indexOf('floor') >= 0, 'la note dit que c est un plancher');
});

test('un rapport HSE complet ne fabrique pas de note de couverture', () => {
  const d = BASE();
  d.hse_month = [{ month: '2026-11', org: 'Contractor', site: null, fatalities: 0, sites_reported: 9, sites_expected: 9 }];
  const { out } = build(d, {});
  assert.ok(!(out.notes || []).some((s) => s.indexOf('consolidated HSE report covers') >= 0),
    'couverture complete : rien a signaler');
});

test('un registre de doleances jamais atteint se dit inconnu, pas propre', () => {
  const { out } = build(BASE(), {});
  assert.ok((out.notes || []).some((s) => s.indexOf('grievance register') >= 0
    && s.indexOf('unknown, not zero') >= 0),
    'la note doleances doit dire inconnu plutot que zero');
  const d = BASE();
  d.dd_grievances = [{ received_on: '2026-11-03', status: 'open', nature: 'Noise', nature_group: 'Other', org: 'Contractor', site: 'Y1' }];
  const { out: out2 } = build(d, {});
  assert.ok(!(out2.notes || []).some((s) => s.indexOf('unknown, not zero') >= 0),
    'le registre atteint : la note se tait');
});

test('une part que les non-renseignes empechent de chiffrer s explique en note', () => {
  const d = BASE();
  d.hr_month = [{ month: '2026-11', active: 100 }];
  d.hr_nationality = [
    { month: '2026-11', name: 'Nigerian', headcount: 80 },
    { month: '2026-11', name: 'Not recorded', headcount: 12 },
  ];
  const { out, byLabel } = build(d, {});
  assert.strictEqual(byLabel('% Nigerian nationals').total, null,
    '12 % de non-renseignes : la part ne se chiffre pas');
  const n = (out.notes || []).find((s) => s.indexOf('no recorded nationality') >= 0);
  assert.ok(n, 'la note nationalite doit exister');
  assert.ok(n.indexOf('12 of 100') >= 0, 'la note porte les chiffres du registre');
});

test('des non-renseignes marginaux ne fabriquent pas de note', () => {
  const d = BASE();
  d.hr_month = [{ month: '2026-11', active: 1000 }];
  d.hr_nationality = [
    { month: '2026-11', name: 'Nigerian', headcount: 995 },
    { month: '2026-11', name: 'Not recorded', headcount: 5 },
  ];
  const { out, byLabel } = build(d, {});
  assert.strictEqual(byLabel('% Nigerian nationals').total, 99.5,
    '0,5 % de non-renseignes : la part se chiffre');
  assert.ok(!(out.notes || []).some((s) => s.indexOf('no recorded nationality') >= 0),
    'sous le seuil, pas de note');
});
