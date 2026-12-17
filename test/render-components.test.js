// Les composants React se rendent-ils vraiment?
//
// POURQUOI CE FICHIER EXISTE. Une version est partie en production avec un
// tableau de dependances de useCallback qui lisait une const declaree dix
// lignes plus bas. Le code compilait -- la zone morte temporelle est une
// erreur d EXECUTION, pas de compilation -- et tout l onglet Environment du
// tableau de bord tombait sur la page d erreur, avec
// "Cannot access 'sectionsKey' before initialization".
//
// Rien dans la chaine ne l avait vu: le build passe, les tests du serveur ne
// touchent pas au React, et la page statique du corridor avait ete verifiee a
// fond dans un navigateur... sans jamais monter le composant React qui
// l entoure. Un rendu, meme sans DOM, aurait suffi.
//
// C est donc ce que fait ce fichier: il transpile le composant et le rend avec
// react-dom/server. Pas d assertion sur ce qui sort -- le but n est pas de
// figer un balisage qui changera, mais de prouver que le rendu NE LEVE PAS.
//
// Les effets (useEffect) ne tournent pas en rendu serveur, donc ceci ne couvre
// pas ce qui se passe apres le montage. Ce qu il couvre: le corps du composant
// et tout ce qui est evalue pendant le rendu, zones mortes comprises.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');
const CLIENT = path.join(ROOT, 'client');
const SRC = path.join(CLIENT, 'src');

// Babel et React vivent dans client/node_modules: on resout depuis la.
const depuisClient = Module.createRequire(path.join(CLIENT, 'package.json'));
let babel; let React; let renderToString;
try {
  babel = depuisClient('@babel/core');
  React = depuisClient('react');
  renderToString = depuisClient('react-dom/server').renderToString;
} catch (e) {
  // Sans les dependances du client (installation partielle, CI qui ne fait que
  // le serveur), on ne fait pas echouer la suite pour autant.
  test('render: dependances du client absentes, test ignore', { skip: e.message }, () => {});
}

// Un require maison: il transpile le JSX, remplace les modules qui ne nous
// interessent pas ici (axios, CSS, images), et garde un cache.
const cache = new Map();
function charger(abs) {
  if (cache.has(abs)) return cache.get(abs);
  const code = fs.readFileSync(abs, 'utf8');
  const { code: js } = babel.transformSync(code, {
    filename: abs,
    presets: [
      [depuisClient.resolve('@babel/preset-env'), { targets: { node: 'current' } }],
      [depuisClient.resolve('@babel/preset-react'), { runtime: 'automatic' }],
    ],
    babelrc: false,
    configFile: false,
  });
  const mod = { exports: {} };
  cache.set(abs, mod.exports);
  const faux = (spec) => {
    // axios part en reseau: on n en veut pas ici, et api.js n est pas le sujet.
    if (spec === 'axios') return { create: () => ({ get: () => new Promise(() => {}), interceptors: { request: { use() {} }, response: { use() {} } } }) };
    if (/\.(css|scss|png|jpe?g|svg|gif|webp)$/i.test(spec)) return {};
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(abs), spec);
      for (const c of [base, base + '.jsx', base + '.js', path.join(base, 'index.jsx'), path.join(base, 'index.js')]) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return charger(c);
      }
      throw new Error('introuvable: ' + spec + ' depuis ' + abs);
    }
    return depuisClient(spec);
  };
  // eslint-disable-next-line no-new-func
  new Function('require', 'module', 'exports', '__filename', '__dirname', js)(
    faux, mod, mod.exports, abs, path.dirname(abs),
  );
  cache.set(abs, mod.exports);
  return mod.exports;
}

// Les composants a rendre, et les proprietes a leur donner. On vise ceux qui
// recoivent des donnees du serveur ou des proprietes calculees: c est la que
// le rendu peut lever.
const CAS = [
  { fichier: 'components/CorridorPanel.jsx', nom: 'CorridorPanel', props: [
    { nom: 'sans propriete (page autonome)', p: {} },
    { nom: 'scope nul', p: { scope: null } },
    { nom: 'scope exact, une section', p: { scope: { sections: ['LCCH-S1'], label: 'Section 1', exact: true, why: null } } },
    { nom: 'scope large, plusieurs sections', p: { scope: { sections: ['LCCH-S1', 'LCCH-S2'], label: 'LCCH', exact: true, why: null } } },
    { nom: 'scope approximatif avec explication', p: { scope: { sections: ['SBS-S2'], label: 'Kebbi Yard', exact: false, why: 'the corridor files stop at the section' } } },
    { nom: 'scope sans sections mais avec explication', p: { scope: { sections: null, label: 'All sections', exact: false, why: 'not attached to a project yet' } } },
    { nom: 'onglet inactif', p: { active: false, scope: null } },
    { nom: 'compact', p: { compact: true, scope: null } },
  ] },
  // La page qui est tombee. Elle ne prend aucune propriete: tout son etat vient
  // de ses hooks, donc un seul rendu suffit a couvrir le corps du composant.
  { fichier: 'pages/GlobalDashboard.jsx', nom: 'GlobalDashboard', props: [
    { nom: 'premier rendu', p: {} },
  ] },
];

if (babel && React && renderToString) {
  for (const cas of CAS) {
    const abs = path.join(SRC, cas.fichier);
    for (const jeu of cas.props) {
      test(`${cas.nom} se rend: ${jeu.nom}`, () => {
        const mod = charger(abs);
        const C = mod.default || mod[cas.nom];
        assert.ok(typeof C === 'function', `${cas.nom} n est pas un composant`);
        // Le seul vrai test: ceci ne doit pas lever. Une zone morte, un acces
        // a une propriete de undefined, un import qui vaut undefined -- tout
        // cela tombe ici.
        const html = renderToString(React.createElement(C, jeu.p));
        assert.equal(typeof html, 'string');
      });
    }
  }

  // La traduction du filtre vit dans le meme module et doit rester exportee:
  // GlobalDashboard l importe nommement, et un import casse vaut undefined,
  // qui ne leve qu a l appel.
  test('corridorSectionsFor reste exportee et appelable', () => {
    const mod = charger(path.join(SRC, 'components/CorridorPanel.jsx'));
    assert.equal(typeof mod.corridorSectionsFor, 'function');
    const r = mod.corridorSectionsFor({ org: '', site: '' }, null);
    assert.ok(r && typeof r === 'object');
    assert.equal(r.sections, null);
  });
}
