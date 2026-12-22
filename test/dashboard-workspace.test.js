/* Les chiffres Hitech ne sortent QUE dans l espace hitech.
 *
 * Le tableau de bord global et le corridor sont nourris, pour partie, de
 * fichiers transcrits a la main depuis les rapports de Hitech (config/*,
 * bucket prive). Ils ignorent les espaces de travail : c est donc la route qui
 * doit fermer la porte. Pilote sur un autre espace, le proprietaire recoit
 * 204 -- rien -- et jamais les chiffres d un client sous le nom d un autre.
 */
const H = require('./helpers/harness');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { call, sign, U } = H;
let owner;

before(() => { H.start(); owner = sign(U('owner')); });
after(() => H.stop());

test('chez hitech, le tableau de bord repond avec des donnees', async () => {
  const r = await call('GET', '/esg-dashboard', owner);
  assert.equal(r.status, 200);
  assert.ok(r.data && typeof r.data === 'object');
});

test('pilote sur un autre espace : 204, aucun corps', async () => {
  const r = await call('GET', '/esg-dashboard', owner, undefined, { 'x-workspace-id': '2' });
  assert.equal(r.status, 204);
  assert.equal(r.data, null);
});

test('la carte des lieux suit la meme regle', async () => {
  const r = await call('GET', '/esg-dashboard/places', owner, undefined, { 'x-workspace-id': '2' });
  assert.equal(r.status, 204);
});

test('le corridor suit la meme regle', async () => {
  const r = await call('GET', '/corridor', owner, undefined, { 'x-workspace-id': '2' });
  assert.equal(r.status, 204);
});

test('un compte normal d un autre espace ne recoit rien non plus du corridor', async () => {
  // admin2 vit dans l espace 2 : l en-tete n y est pour rien, c est son
  // espace resolu qui decide. (Le tableau de bord, lui, le refuse deja plus
  // tot par canSeeDashboard.)
  const r = await call('GET', '/corridor', sign(U('admin2')));
  assert.equal(r.status, 204);
});

test('une panne passagere de la table workspaces ne colle pas au cache', async () => {
  // Pendant la panne : ferme par defaut, 204 plutot que des chiffres.
  H.workspace().forgetWorkspaces();
  H.tablesMissing.add('workspaces');
  let r = await call('GET', '/esg-dashboard', owner);
  assert.equal(r.status, 204);
  // La table revient : la reponse revient AUSSITOT, sans vider le cache.
  // Une erreur retenue 60 s dirait "rien de branche" a hitech lui-meme.
  H.tablesMissing.delete('workspaces');
  r = await call('GET', '/esg-dashboard', owner);
  assert.equal(r.status, 200);
});
