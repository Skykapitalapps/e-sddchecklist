#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Les motifs d exclusion du paquet de corridor, en anglais.
 *
 * Ces phrases ne sont pas dans la page: elles sont ECRITES DANS LE PAQUET, qui
 * vit dans le bucket prive et que la page se contente d afficher. Il y a donc
 * deux choses a faire, et ce script fait les deux:
 *
 *   1. le generateur ecrit desormais l anglais, pour les paquets a venir;
 *   2. la page sait traduire les anciennes phrases, pour le paquet deja verse.
 *
 * Le point 2 est un repli, pas une architecture: il disparait au prochain
 * versement. Il est la pour qu on n ait pas a regenerer et reverser 760 Ko de
 * mesures reelles juste pour des etiquettes.
 *
 *   node scripts/translate-corridor-reasons.js
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');

// Releve sur le paquet lui-meme (server/data/corridor/*.json), pas devine.
const MOTIFS = [
  ['Aucune limite chiffree pour ce parametre', 'No numeric limit for this parameter'],
  ['Ligne recopiee d un autre rapport', 'Row copied from another report'],
  ['Resume de section, pas une station', 'Section summary, not a station'],
  ['Pas de valeur convertie', 'No converted value'],
  ['Resume statistique (min, max, moyenne) et non une mesure',
    'Statistical summary (min, max, mean), not a reading'],
  ['Resume statistique (min, max, moyenne) et non une analyse',
    'Statistical summary (min, max, mean), not an analysis'],
  ['Resume statistique et non une mesure', 'Statistical summary, not a reading'],
  ['Valeur nulle ou negative: pas de place sur un axe logarithmique',
    'Zero or negative value: no place on a logarithmic axis'],
  ['Limite connue mais comparaison refusee a la source',
    'Limit known but comparison refused at the source'],
  ['Limite egale a zero: rapport incalculable',
    'Limit equal to zero: ratio cannot be computed'],
  ['Section SBS: autre axe, pas de profil cotier',
    'SBS section: different alignment, no coastal profile'],
  ['Station sans coordonnees utilisables', 'Station with no usable coordinates'],
  ['Triplet incomplet: sable, limon ou argile manquant',
    'Incomplete triplet: sand, silt or clay missing'],
];

// --- 1. le generateur -------------------------------------------------------
const GEN = path.join(__dirname, 'build-corridor-data.js');
let g = fs.readFileSync(GEN, 'utf8');
let touches = 0; const absents = [];
for (const [fr, en] of MOTIFS) {
  if (g.indexOf(fr) !== -1) { g = g.split(fr).join(en); touches++; continue; }
  if (g.indexOf(en) === -1) absents.push(fr);
}
fs.writeFileSync(GEN, g);
console.log('generateur: ' + touches + ' motif(s) traduit(s)'
  + (absents.length ? ', ' + absents.length + ' introuvable(s):' : ''));
absents.forEach((a) => console.log('    ' + JSON.stringify(a)));

// --- 2. le repli dans la page ----------------------------------------------
const UI = path.join(__dirname, '..', 'client', 'public', 'corridor-mon', 'js', 'ui.js');
let u = fs.readFileSync(UI, 'utf8');
if (u.indexOf('var MOTIFS_FR') !== -1) {
  console.log('page: le repli est deja la, rien a faire.');
} else {
  const bloc = '  // Les motifs d exclusion du paquet DEJA VERSE sont en francais: ils sont\n'
    + '  // ecrits dans le JSON, pas dans la page. Le generateur ecrit desormais\n'
    + '  // l anglais, donc cette table ne sert qu au paquet courant et pourra\n'
    + '  // partir au versement suivant. Un motif inconnu est rendu tel quel:\n'
    + '  // mieux vaut une phrase francaise qu une phrase inventee.\n'
    + '  var MOTIFS_FR = {\n'
    + MOTIFS.map(([fr, en]) => '    ' + JSON.stringify(fr) + ': ' + JSON.stringify(en) + ',').join('\n')
    + '\n  };\n'
    + '  function motif(why) { return MOTIFS_FR[String(why == null ? "" : why).trim()] || why; }\n\n';
  const ancre = '  return {\n';
  if (u.indexOf(ancre) === -1) { console.log('page: ancre introuvable, rien ecrit.'); process.exit(1); }
  u = u.replace(ancre, bloc + ancre);
  u = u.replace('fmt: fmt, plural: plural,', 'fmt: fmt, plural: plural, motif: motif,');
  fs.writeFileSync(UI, u);
  console.log('page: repli ajoute (' + MOTIFS.length + ' motifs), U.motif() exporte.');
}
