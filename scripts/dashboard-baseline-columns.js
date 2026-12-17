#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Les colonnes de la carte "Latest campaign against the ESIA baseline".
 *
 * La carte montrait sept colonnes et jetait tout le reste. Surtout, elle
 * imprimait "above" / "below" / "inside" en texte gris, sans couleur et sans
 * sens: le lecteur devait savoir de tete si monter etait bon ou mauvais pour
 * ce parametre-la. Et quand le calcul refusait de comparer -- unites
 * incoherentes, reference absente -- la case restait VIDE, ce qui se lit
 * comme une absence de donnee et non comme un refus motive.
 *
 * Dix colonnes apres: l'etendue de reference (sans elle on relit le verdict
 * comme un ecart a la moyenne), le verdict en toutes lettres et colore, le
 * MOTIF quand il n'y a pas de verdict, et le nombre de stations moyennees.
 *
 * ATTENTION AU NOMMAGE, c'est un piege de ce fichier: la carte id="en-baseline"
 * porte data-source="monitoring_vs_baseline", et c'est id="en-baseline-ref"
 * qui porte data-source="env_baseline". Une modification faite sur l'id se
 * trompe de carte. On vise donc la SOURCE, pas l'id.
 *
 *   node scripts/dashboard-baseline-columns.js [--dry]
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');

const CIBLE = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'index.html');
const SEC = process.argv.includes('--dry');

const ANCIEN = '<thead><tr><th scope="col" data-field="parameter" data-kind="title" data-sub="unit" data-icon-map="param">Parameter</th>'
  + '<th scope="col" data-field="domain" data-fmt="text">Domain</th>'
  + '<th scope="col" data-field="value_now" data-fmt="d1" class="sk-num">Now</th>'
  + '<th scope="col" data-field="baseline_avg" data-fmt="d1" class="sk-num">Baseline</th>'
  + '<th scope="col" data-field="direction" data-fmt="text">Vs baseline</th>'
  + '<th scope="col" data-field="exceedances" data-fmt="d0" class="sk-num">Over limit</th>'
  + '<th scope="col" data-field="baseline_trusted" data-fmt="text">Baseline reliable</th></tr></thead>';

const NOUVEAU = '<thead><tr><th scope="col" data-field="parameter" data-kind="title" data-sub="unit" data-icon-map="param">Parameter</th>'
  + '<th scope="col" data-field="domain" data-fmt="text">Domain</th>'
  + '<th scope="col" data-field="value_now" data-fmt="d1" class="sk-num">Now</th>'
  + '<th scope="col" data-field="baseline_avg" data-fmt="d1" class="sk-num">Baseline avg</th>'
  // L'etendue est la tolerance: c'est contre elle que le verdict est rendu,
  // pas contre la moyenne affichee a sa gauche.
  + '<th scope="col" data-field="baseline_range" data-fmt="text">Baseline range</th>'
  // Le fait, toujours present, en gris.
  + '<th scope="col" data-field="direction" data-fmt="text">Position</th>'
  // Le jugement, seulement quand il est merite. data-flag="field:verdict_tone"
  // fait passer SK.flagTone par sa branche field:, qui rend sk-cell-bad en
  // rouge gras, sk-cell-warn en ambre gras, sk-cell-good en vert, et ne pose
  // aucune classe quand verdict_tone est null. Le MOT porte le verdict; la
  // couleur ne fait que le confirmer -- la carte part aussi dans un PDF
  // imprime en noir et blanc.
  + '<th scope="col" data-field="verdict" data-fmt="text" data-flag="field:verdict_tone">Vs baseline</th>'
  // Le motif du tiret, en toutes lettres. sk-wrap laisse la phrase revenir a
  // la ligne au lieu de pousser le tableau hors ecran.
  + '<th scope="col" data-field="why" data-fmt="text" class="sk-wrap">Why</th>'
  // Sur combien de stations la moyenne repose, et combien ont rendu une
  // non-detection, qui n'est pas dans cette moyenne.
  + '<th scope="col" data-field="stations_text" data-fmt="text" class="sk-num">Stations</th>'
  // int, pas d0: d0 n'existe pas dans SK.format et tombait dans la branche par
  // defaut. La valeur est desormais null pour les parametres sans aucune
  // limite, donc la colonne rend un tiret au lieu d'un 0 rassurant -- 39 des
  // 64 parametres n'ont ni plancher ni plafond.
  + '<th scope="col" data-field="exceedances" data-fmt="int" class="sk-num">Over limit</th>'
  + '<th scope="col" data-field="baseline_trusted" data-fmt="text">Baseline reliable</th></tr></thead>';

let html = fs.readFileSync(CIBLE, 'utf8');
const avant = html.length;

// Verifier qu'on vise la bonne carte: l'ancien thead doit suivre la source.
const iSource = html.indexOf('data-source="monitoring_vs_baseline"');
if (iSource < 0) {
  console.error('REFUS: aucune table data-source="monitoring_vs_baseline" dans le fichier.');
  process.exit(1);
}
const occurrences = html.split(ANCIEN).length - 1;
if (occurrences !== 1) {
  console.error('REFUS: l en-tete attendu apparait ' + occurrences + ' fois, pas une.');
  console.error('Le fichier a change depuis l ecriture de ce script. Relire la carte avant de forcer.');
  process.exit(1);
}
// L'en-tete trouve doit bien appartenir a cette table-la.
const iThead = html.indexOf(ANCIEN);
if (iThead < iSource || iThead - iSource > 200) {
  console.error('REFUS: l en-tete trouve n appartient pas a la table monitoring_vs_baseline.');
  process.exit(1);
}

html = html.replace(ANCIEN, NOUVEAU);

// Le nombre de <th> doit avoir augmente de exactement trois.
const thAvant = (ANCIEN.match(/<th /g) || []).length;
const thApres = (NOUVEAU.match(/<th /g) || []).length;
console.log('Colonnes: ' + thAvant + ' -> ' + thApres);
console.log('Ajoutees : Baseline range, Why, Stations');
console.log('Renommees: Baseline -> Baseline avg, Vs baseline -> Position');
console.log('Corrigee : Over limit passe de data-fmt="d0" (inexistant) a "int"');
console.log('Taille   : ' + avant + ' -> ' + html.length + ' octets');

if (SEC) { console.log('\n--dry: rien ecrit.'); process.exit(0); }
fs.writeFileSync(CIBLE, html);
console.log('\nEcrit.');
