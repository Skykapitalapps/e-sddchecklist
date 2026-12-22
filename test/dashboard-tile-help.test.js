/* Chaque tuile du tableau de bord explique son chiffre.
 *
 * sk-help.js porte le dictionnaire SK.tileHelp (cle -> {what, from}) et la
 * bulle de survol. Ces essais tiennent le dictionnaire et la page ensemble :
 * une tuile sans explication est un trou dans la promesse "chaque tuile
 * s explique", une explication sans tuile est un texte mort qui derivera.
 *
 * On monte sk-help.js avec un document factice : le fichier ne fait que
 * s abonner a des evenements au chargement.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..', 'client', 'public', 'esg-dash');

const clesPage = () => {
  const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8');
  const cles = new Set();
  const re = /data-where="key=([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) cles.add(m[1]);
  return cles;
};

const dico = () => {
  const src = fs.readFileSync(path.join(RACINE, 'js', 'sk-help.js'), 'utf8');
  const faux = { addEventListener: () => {}, documentElement: { classList: { contains: () => false } } };
  const win = { addEventListener: () => {} };
  const fab = new Function('window', 'document', src + '\nreturn window.SK.tileHelp;');
  return fab(win, faux);
};

test('chaque tuile de la page a son explication', () => {
  const cles = clesPage();
  const aide = dico();
  assert.ok(cles.size >= 60, 'la page porte bien ses tuiles (trouve ' + cles.size + ')');
  const manquantes = [...cles].filter((k) => !aide[k]);
  assert.deepEqual(manquantes, [], 'tuiles sans explication : ' + manquantes.join(', '));
});

test('aucune explication orpheline, et chacune dit quoi et d ou', () => {
  const cles = clesPage();
  const aide = dico();
  const orphelines = Object.keys(aide).filter((k) => !cles.has(k));
  assert.deepEqual(orphelines, [], 'explications sans tuile : ' + orphelines.join(', '));
  Object.entries(aide).forEach(([k, v]) => {
    assert.ok(v && typeof v.what === 'string' && v.what.trim().length >= 20, k + ' : "what" trop court');
    assert.ok(v && typeof v.from === 'string' && v.from.trim().length >= 20, k + ' : "from" trop court');
    assert.ok(v.what.length <= 260 && v.from.length <= 260, k + ' : une bulle se lit d un coup d oeil');
  });
});
