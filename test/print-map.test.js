// ---------------------------------------------------------------------------
// La carte du PDF, et le perimetre qu elle partage avec la carte a l ecran.
//
// Il n existait aucun test ici, alors qu un commentaire de printMap.js en
// promettait ("which the print-map tests do"). Le defaut repare le
// 21 decembre 2026 est exactement celui qu un test aurait attrape: la carte
// du PDF recevait la liste complete des chantiers et les dessinait tous,
// quel que soit le filtre.
//
// Les deux modules sont du code client en ES modules. On les transpile avec
// le Babel du client, comme render-components.test.js, plutot que de les
// dupliquer ici -- un test qui lit une copie ne teste rien.
// ---------------------------------------------------------------------------
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const CLIENT = path.join(__dirname, '..', 'client');
const SRC = path.join(CLIENT, 'src', 'pages');
const depuisClient = Module.createRequire(path.join(CLIENT, 'package.json'));
let babel;
try {
  babel = depuisClient('@babel/core');
} catch (e) {
  // Comme render-components.test.js: le job serveur de la CI n installe que
  // les paquets du serveur. On ignore ce fichier au lieu de faire echouer
  // toute la suite (et de masquer les autres resultats).
  test('carte imprimee: dependances du client absentes, test ignore', { skip: e.message }, () => {});
}

if (!babel) return;

const cache = new Map();
function charger(abs) {
  if (cache.has(abs)) return cache.get(abs);
  const { code } = babel.transformSync(fs.readFileSync(abs, 'utf8'), {
    filename: abs,
    presets: [[depuisClient.resolve('@babel/preset-env'), { targets: { node: 'current' } }]],
    babelrc: false,
    configFile: false,
  });
  const mod = { exports: {} };
  cache.set(abs, mod.exports);
  const faux = (spec) => {
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(abs), spec);
      for (const c of [base, base + '.js', base + '.jsx']) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return charger(c);
      }
      throw new Error('introuvable: ' + spec);
    }
    return depuisClient(spec);
  };
  // eslint-disable-next-line no-new-func
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    faux, mod, mod.exports, abs, path.dirname(abs),
  );
  cache.set(abs, mod.exports);
  return mod.exports;
}

const { buildPrintMap } = charger(path.join(SRC, 'printMap.js'));
const { resolveScope } = charger(path.join(SRC, 'mapScope.js'));

// Un jeu minuscule mais de la meme FORME que le vrai: deux routes, quatre
// chantiers dont un sans position, deux niveaux de precision. Aucune donnee
// reelle: des coordonnees inventees dans la bonne fourchette nigeriane.
const DONNEES = () => ({
  tiers: { surveyed: 2, geocoded: 1, unplaced: 1 },
  alignments: {
    features: [
      {
        properties: { id: 10, road: 'LCCH', label: 'Lagos-Calabar section 1', sections: [{ site: 'Section 1a', org: 'LCCH' }] },
        geometry: { type: 'LineString', coordinates: [[3.4, 6.5], [4.0, 6.2], [4.6, 5.9]] },
      },
      {
        properties: { id: 20, road: 'SBSH', label: 'Sokoto-Badagry section 2', sections: [{ site: 'Kebbi Section 2', org: 'Sokoto Badagry' }] },
        geometry: { type: 'LineString', coordinates: [[5.2, 12.4], [5.8, 12.1], [6.3, 11.8]] },
      },
    ],
  },
  places: [
    { site: 'ELEKO-YARD', site_name: 'Eleko Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar', section: 'Section 1a', alignment_id: 10, lng: 3.9, lat: 6.3, tier: 'surveyed', located: 'Eleko' },
    { site: 'EPE-YARD', site_name: 'Epe Yard', org: 'Hitech Construction', project: 'LCCH', project_name: 'Lagos-Calabar', section: 'Section 1b', alignment_id: 10, lng: 4.4, lat: 6.0, tier: 'geocoded', located: 'Epe' },
    { site: 'KEBBI-YARD', site_name: 'Kebbi Yard', org: 'Hitech Construction', project: 'SBSH', project_name: 'Sokoto-Badagry', section: 'Kebbi Section 2', alignment_id: 20, lng: 5.6, lat: 12.2, tier: 'surveyed', located: 'Kebbi' },
    { site: 'SANS-POS', site_name: 'Unplaced Yard', org: 'Hitech Construction', project: 'LCCH', alignment_id: 10, lng: null, lat: null, tier: 'unplaced' },
  ],
});

const ORIGIN = 'https://example.invalid';
const compte = (h, sub) => h.split(sub).length - 1;
// Une epingle = un lien .sk-printmap-pin. Le compte des <circle> melerait les
// deux cercles d un meme point selon le niveau de precision.
const epingles = (h) => compte(h, 'class="sk-printmap-pin"');

test('sans filtre, la carte dessine tous les chantiers positionnes', () => {
  const h = buildPrintMap(DONNEES(), ORIGIN);
  assert.equal(epingles(h), 3, 'trois chantiers portent une position');
  ['Eleko Yard', 'Epe Yard', 'Kebbi Yard'].forEach((n) => assert.ok(h.includes(n), n + ' doit etre la'));
  assert.ok(h.includes('Unplaced Yard'), 'le chantier sans position est liste dessous');
});

test('sans filtre, rien ne change si on passe un perimetre nul', () => {
  const a = buildPrintMap(DONNEES(), ORIGIN);
  const b = buildPrintMap(DONNEES(), ORIGIN, null);
  assert.equal(a, b, 'un perimetre nul doit se comporter comme aucun argument');
});

test('filtre sur UN chantier: lui seul est dessine', () => {
  const d = DONNEES();
  const scope = resolveScope(d, '', 'KEBBI-YARD');
  assert.equal(scope.kind, 'yard');
  const h = buildPrintMap(d, ORIGIN, scope);
  assert.equal(epingles(h), 1, 'une seule epingle');
  assert.ok(h.includes('Kebbi Yard'), 'le chantier choisi est la');
  assert.ok(!h.includes('Eleko Yard'), 'Eleko ne doit PAS etre dessine');
  assert.ok(!h.includes('Epe Yard'), 'Epe ne doit PAS etre dessine');
  assert.ok(!h.includes('Unplaced Yard'), 'un chantier hors perimetre ne doit pas etre liste');
});

test('filtre sur un chantier: la legende se recompte sur le perimetre', () => {
  const d = DONNEES();
  const h = buildPrintMap(d, ORIGIN, resolveScope(d, '', 'KEBBI-YARD'));
  // Le registre entier a 2 surveyed; le perimetre n en a qu un.
  assert.ok(/Surveyed position <b>1<\/b>/.test(h), 'la legende doit dire 1, pas 2');
  assert.ok(!/<b>2<\/b>/.test(h.split('sk-printmap-key')[1] || ''),
    'aucun compte du registre entier ne doit survivre dans la legende');
});

test('filtre sur un chantier: la carte dit sur quoi elle est filtree', () => {
  const d = DONNEES();
  const h = buildPrintMap(d, ORIGIN, resolveScope(d, '', 'KEBBI-YARD'));
  assert.ok(/shown alone because the dashboard was filtered/.test(h),
    'le lecteur du PDF n a pas le filtre sous les yeux: la carte doit le dire');
  assert.ok(h.includes('Kebbi Yard'), 'le titre du perimetre nomme le chantier');
});

test('filtre sur une section: les chantiers de son trace, pas les autres', () => {
  const d = DONNEES();
  const scope = resolveScope(d, '', 'Section 1a');
  assert.equal(scope.kind, 'section');
  const h = buildPrintMap(d, ORIGIN, scope);
  assert.ok(h.includes('Eleko Yard'), 'Eleko est sur ce trace');
  assert.ok(h.includes('Epe Yard'), 'Epe aussi: le registre ne descend pas sous la section');
  assert.ok(!h.includes('Kebbi Yard'), 'Kebbi est sur l autre route');
  assert.equal(epingles(h), 2);
});

test('filtre sur une route: seuls ses chantiers et son trace', () => {
  const d = DONNEES();
  const scope = resolveScope(d, 'Sokoto Badagry', '');
  const h = buildPrintMap(d, ORIGIN, scope);
  assert.ok(h.includes('Kebbi Yard'));
  assert.ok(!h.includes('Eleko Yard'));
  assert.equal(epingles(h), 1);
});

test('filtre sur le contractant: ne retrecit rien, et le dit', () => {
  const d = DONNEES();
  const scope = resolveScope(d, 'Hitech Construction', '');
  assert.equal(scope.kind, 'org');
  assert.equal(scope.inSet.size, 4, 'le contractant possede tout');
  const h = buildPrintMap(d, ORIGIN, scope);
  assert.equal(epingles(h), 3, 'tous les chantiers positionnes restent');
});

test('un filtre que rien ne satisfait rend une section vide, pas une carte vide', () => {
  const d = DONNEES();
  const scope = resolveScope(d, '', 'CHANTIER-INEXISTANT');
  assert.equal(scope.kind, 'nothing');
  assert.equal(scope.inSet.size, 0);
  const h = buildPrintMap(d, ORIGIN, scope);
  assert.equal(h, '', 'mieux vaut aucune carte qu une carte du Nigeria sans epingle');
});

test('les liens de chaque epingle pointent vers le chantier, pas vers la vue societe', () => {
  const d = DONNEES();
  const h = buildPrintMap(d, ORIGIN, resolveScope(d, '', 'KEBBI-YARD'));
  assert.ok(h.includes('site=KEBBI-YARD'), 'le lien porte le code du chantier');
  assert.ok(h.includes(ORIGIN), 'le lien est absolu, sinon il ne resout pas depuis un PDF');
});

test('le perimetre est le MEME objet que celui de la carte a l ecran', () => {
  // La garantie qui compte: PlacesMap et printMap lisent resolveScope. Si un
  // jour quelqu un reecrit l un des deux, ce test ne le verra pas -- mais
  // celui-ci verifie au moins que le module expose bien la forme attendue.
  const d = DONNEES();
  const s = resolveScope(d, '', 'KEBBI-YARD');
  ['key', 'kind', 'inSet', 'alignSet', 'fitAligns', 'title', 'note'].forEach((k) => {
    assert.ok(k in s, 'le perimetre doit porter ' + k);
  });
  assert.ok(s.inSet instanceof Set && s.alignSet instanceof Set);
});

// ---------------------------------------------------------------------------
// Le filtre "section entiere" sur la carte
//
// ROLLUP:<route>:<chiffre> n est le code d aucun chantier: c est une etiquette
// de regroupement. Sans branche dediee, resolveScope tombait sur 'nothing' et
// la carte disparaissait de l ecran ET du PDF -- alors que les cartes chiffrees
// du cadre agregeaient correctement la meme section.
// ---------------------------------------------------------------------------

test('une section entiere garde les chantiers de cette section', () => {
  const s = resolveScope(DONNEES(), 'LCCH', 'ROLLUP:LCCH:1');
  assert.notStrictEqual(s.kind, 'nothing',
    'le code de regroupement doit etre decode, pas tombe au rebut');
  assert.ok(s.inSet.size > 0, 'la carte ne doit pas se vider');
  assert.ok([...s.inSet].every((c) => c.indexOf('ROLLUP') < 0),
    'ce sont des codes de chantier qui sortent, pas le code de regroupement');
});

test('une section entiere ne ramasse pas l autre route', () => {
  const s = resolveScope(DONNEES(), 'LCCH', 'ROLLUP:LCCH:1');
  const tout = resolveScope(DONNEES(), '', '');
  assert.ok(s.inSet.size < tout.inSet.size,
    'une section est plus etroite que le registre entier');
});

test('une section sans chantier retombe sur la route, pas sur le vide', () => {
  const s = resolveScope(DONNEES(), 'LCCH', 'ROLLUP:LCCH:9');
  assert.notStrictEqual(s.kind, 'nothing');
  assert.ok(s.inSet.size > 0,
    'une carte vide se lit comme une panne: on montre la route et on le dit');
  assert.ok(/whole road/i.test(s.title), 'et la legende doit l annoncer');
});

test('le PDF dessine bien une carte sous un filtre de section entiere', () => {
  const s = resolveScope(DONNEES(), 'LCCH', 'ROLLUP:LCCH:1');
  const html = buildPrintMap(DONNEES(), ORIGIN, s);
  assert.ok(html && html.length > 0,
    'sans cela le PDF sortait sans carte et sans phrase disant pourquoi');
});
