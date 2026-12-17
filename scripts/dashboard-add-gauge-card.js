#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * La carte jauge: chaque releve face a ses bornes et a la reference ESIA.
 *
 * Le dessin existait depuis longtemps dans sk-section-charts.js et ne vivait
 * QUE dans l'export PDF Section: personne ne le voyait a l'ecran. Le fichier
 * est deja l'une des balises <script> de index.html, donc SK.secChart existe
 * dans le cadre a l'execution -- il n'y a rien a telecharger, seulement une
 * carte a poser et un dash.draw a brancher.
 *
 * Elle entre dans le groupe "Compliance readings", pleine largeur, sous les
 * deux cartes qui remplissent deja exactement une rangee: une carte pleine
 * largeur s'empile dessous sans laisser de case vide.
 *
 *   node scripts/dashboard-add-gauge-card.js [--dry]
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');

const CIBLE = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'index.html');
const SEC = process.argv.includes('--dry');

// On s'accroche a la fin de la carte en-exceed, derniere du groupe.
// PAS au seul libelle "Month by month": il existe dans HSE comme dans
// Environment, et viser le texte seul posait la carte dans le mauvais
// panneau. On vise la fermeture de grille qui suit en-exceed.
const ANCRE = '<p class="sk-label">ESIA baseline</p>';

const CARTE = '<article class="sk-card sk-chart sk-wide" id="en-gauge">'
  + '<div class="sk-chart-head"><h3 class="sk-h3"><span class="sk-card-ic">'
  + '<svg class="sk-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<path d="M3 12h4"/><path d="M10 12h11"/><path d="M8 7v10"/></svg></span>'
  + 'Each reading against its bounds and the ESIA reference</h3></div>'
  + '<div data-draw="gauge" data-src="monitoring_station_vs_baseline" data-max="16" class="dash-skeleton"></div>'
  + '<p class="sk-empty" hidden>No readings with a limit in this selection.</p>'
  + '<p class="sk-failed" hidden>Failed to load.</p></article>';

let html = fs.readFileSync(CIBLE, 'utf8');
const avant = html.length;

if (html.includes('id="en-gauge"')) {
  console.log('La carte en-gauge est deja la. Rien a faire.');
  process.exit(0);
}
// en-exceed est unique, lui. On part de la et on cherche la PREMIERE
// fermeture de grille suivie du libelle, c'est-a-dire la fin de son groupe.
const iExceed = html.indexOf('id="en-exceed"');
if (iExceed < 0) {
  console.error('REFUS: la carte en-exceed est introuvable; le groupe a change.');
  process.exit(1);
}
const iPanel = html.indexOf('id="esg-environment"');
if (iPanel < 0 || iExceed < iPanel) {
  console.error('REFUS: en-exceed n est pas dans le panneau Environment.');
  process.exit(1);
}
const fermeture = '</div>' + ANCRE;
const iFerm = html.indexOf(fermeture, iExceed);
if (iFerm < 0) {
  console.error('REFUS: aucune fermeture de grille suivie du libelle apres en-exceed.');
  process.exit(1);
}
// La carte se glisse AVANT le </div> qui ferme la grille du groupe.
html = html.slice(0, iFerm) + CARTE + html.slice(iFerm);

const compte = (s, a, b) => [s.split(a).length - 1, s.split(b).length - 1];
const [oa, fa] = compte(html, '<article', '</article>');
const [od, fd] = compte(html, '<div', '</div>');
if (oa !== fa || od !== fd) {
  console.error('REFUS: balisage desequilibre apres insertion. article ' + oa + '/' + fa + ', div ' + od + '/' + fd);
  process.exit(1);
}

console.log('Carte en-gauge inseree dans le groupe "Compliance readings".');
console.log('  source  : monitoring_station_vs_baseline');
console.log('  dessin  : data-draw="gauge", plafonnee a 16 lignes');
console.log('  articles: ' + oa + ' (equilibre), div: ' + od + ' (equilibre)');
console.log('  taille  : ' + avant + ' -> ' + html.length + ' octets');

if (SEC) { console.log('\n--dry: rien ecrit.'); process.exit(0); }
fs.writeFileSync(CIBLE, html);
console.log('\nEcrit.');
