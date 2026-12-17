// Retire les alertes du dashboard ESG.
//
// Ce que l utilisateur appelle "alertes", ce sont trois choses:
//   1. les pastilles chiffrees sur chaque onglet      (source tab_flags)
//   2. la carte "Board attention" de l Overview        (source attention)
//   3. le bloc "needs attention" du Workforce          (source hr_attention)
//
// Le script retire le BALISAGE, pas les calculs. Les fonctions dash.calc()
// restent: sk-export.js lit tab_flags pour l export PDF, et supprimer le calcul
// casserait l export sans que rien ne le dise. Du code non appele ne coute
// rien; une reference morte, si.
//
// Usage:  node scripts/dashboard-remove-alerts.js [--dry]
//         --dry n ecrit rien et dit seulement ce qui serait retire.

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'index.html');
const DRY = process.argv.includes('--dry');

let html = fs.readFileSync(FILE, 'utf8');
const avant = html.length;
const compte = {};

function dire(quoi, n) {
  compte[quoi] = n;
  console.log('  ' + String(n).padStart(3) + '  ' + quoi);
}

// ---------------------------------------------------------------------------
// 1. Les pastilles d onglet.
//    <span class="sk-badge ..."> ... tab_flags ... </span></span>
//    Elles sont toutes ecrites sur le meme moule, sans imbrication d un autre
//    sk-badge, donc une expression non gourmande suffit et ne peut pas deborder
//    sur la suivante.
// ---------------------------------------------------------------------------
const PASTILLE = /<span class="sk-badge[^"]*">(?:(?!<span class="sk-badge)[\s\S])*?tab_flags[\s\S]*?<\/span><\/span>/g;
const pastilles = html.match(PASTILLE) || [];
html = html.replace(PASTILLE, '');
dire('pastilles d onglet retirees', pastilles.length);

// ---------------------------------------------------------------------------
// 1b. Les tuiles de l Overview (sk-pillar) portent la meme alerte sous une
//     autre forme: une teinte appliquee a toute la tuile, et une pastille
//     d etat. La tuile reste -- c est un bouton de navigation utile -- mais
//     elle cesse de crier.
// ---------------------------------------------------------------------------
const TEINTE_TUILE = /<span data-draw="tone" data-source="tab_flags"[^>]*data-scope="\.sk-pillar"[^>]*><\/span>/g;
const nTeinte = (html.match(TEINTE_TUILE) || []).length;
html = html.replace(TEINTE_TUILE, '');
dire('teintes d alerte sur les tuiles retirees', nTeinte);

// La pastille d etat de la tuile, avec ses variantes cachees (empty, ok,
// flagged). Elle est bornee par sa propre classe, donc on compte les <span>
// pour retrouver sa fermeture plutot que de deviner.
function retirerSpanClasse(classe) {
  let n = 0;
  for (;;) {
    const ouverture = '<span class="' + classe + '">';
    const debut = html.indexOf(ouverture);
    if (debut < 0) return n;
    let profondeur = 0;
    let j = debut;
    let fini = false;
    while (j < html.length) {
      const ouvre = html.indexOf('<span', j + 1);
      const ferme = html.indexOf('</span>', j + 1);
      if (ferme < 0) return n;
      if (ouvre >= 0 && ouvre < ferme) { profondeur += 1; j = ouvre; continue; }
      if (profondeur === 0) {
        html = html.slice(0, debut) + html.slice(ferme + '</span>'.length);
        n += 1; fini = true; break;
      }
      profondeur -= 1;
      j = ferme;
    }
    if (!fini) return n;
  }
}
dire('pastilles d etat des tuiles retirees', retirerSpanClasse('sk-pillar-status'));

// ---------------------------------------------------------------------------
// 2. Les <article> entiers dont la source est une alerte.
//    On compte les <article> ouverts pour trouver la vraie balise fermante,
//    parce qu une carte peut en contenir une autre.
// ---------------------------------------------------------------------------
function retirerArticle(marqueur) {
  const i = html.indexOf(marqueur);
  if (i < 0) return 0;
  // Remonter au <article qui ouvre la carte.
  const debut = html.lastIndexOf('<article', i);
  if (debut < 0) return 0;
  let profondeur = 0;
  let j = debut;
  while (j < html.length) {
    const ouvre = html.indexOf('<article', j + 1);
    const ferme = html.indexOf('</article>', j + 1);
    if (ferme < 0) return 0;
    if (ouvre >= 0 && ouvre < ferme) { profondeur += 1; j = ouvre; continue; }
    if (profondeur === 0) {
      html = html.slice(0, debut) + html.slice(ferme + '</article>'.length);
      return 1;
    }
    profondeur -= 1;
    j = ferme;
  }
  return 0;
}

let cartes = 0;
// La carte "Board attention" de l Overview.
cartes += retirerArticle('id="ov-attention"');
// Toute autre carte accrochee a une source d alerte.
for (const src of ['data-source="attention"', 'data-source="attention_summary"',
  'data-source="hr_attention"']) {
  let n;
  do { n = retirerArticle(src); cartes += n; } while (n);
}
dire('cartes d alerte retirees', cartes);

// ---------------------------------------------------------------------------
// 3. Ce qui reste accroche a une source d alerte, hors carte: on le signale
//    plutot que de le deviner. Un reste silencieux afficherait un tiret
//    perpetuel, ce qui est pire que rien.
// ---------------------------------------------------------------------------
const restes = [];
for (const src of ['tab_flags', 'attention', 'attention_summary', 'hr_attention']) {
  const n = (html.match(new RegExp('data-source="' + src + '"', 'g')) || []).length;
  if (n) restes.push(src + ' x' + n);
}
// Le declencheur d affichage du bloc d alertes, s il subsiste.
const attnVis = (html.match(/<span data-draw="attn_vis"><\/span>/g) || []).length;
html = html.replace(/<span data-draw="attn_vis"><\/span>/g, '');
dire('declencheurs attn_vis retires', attnVis);

console.log('');
if (restes.length) {
  console.log('  RESTE ENCORE: ' + restes.join(', '));
  console.log('  (a regarder a la main: ces liaisons afficheraient un tiret perpetuel)');
} else {
  console.log('  plus aucune liaison vers une source d alerte');
}

console.log('');
console.log('  ' + Math.round(avant / 1024) + ' Ko  ->  ' + Math.round(html.length / 1024)
  + ' Ko   (' + (avant - html.length) + ' octets retires)');

if (DRY) {
  console.log('');
  console.log('  --dry: rien ecrit.');
} else {
  fs.writeFileSync(FILE, html);
  console.log('');
  console.log('  ecrit dans ' + FILE);
}
