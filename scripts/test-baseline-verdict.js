#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Les cas dangereux de baselineVerdict().
 *
 * Ce test existe parce qu un verdict faux ne se voit pas: "meilleur que la
 * reference" en vert sur un parametre que personne n a mesure se lit comme une
 * bonne nouvelle, pas comme un bug. Chaque cas ci-dessous vient de la revue
 * adverse qui a precede l ecriture de la fonction.
 *
 * La fonction est EXTRAITE du fichier reel, pas recopiee: si elle change
 * la-bas, ce test suit.
 *
 *   node scripts/test-baseline-verdict.js client/public/esg-dash/js/sk-calcs.js
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] || "client/public/esg-dash/js/sk-calcs.js", 'utf8');
const i = src.indexOf('const SENS_INCONNU');
const j = src.indexOf('dash.calc(', i);
const code = src.slice(i, j);
const baselineVerdict = new Function(code + '\nreturn baselineVerdict;')();

let ko = 0;
const cas = [];
function essai(nom, args, attendu) {
  const r = baselineVerdict(...args);
  const obtenu = (r.verdict || '-') + ' / ' + (r.tone || '-') + ' / ' + (r.why || '-') + ' / pos=' + (r.position || '-');
  const ok = obtenu === attendu;
  if (!ok) ko++;
  cas.push((ok ? '  ok  ' : '  KO  ') + nom + '\n        attendu: ' + attendu + '\n        obtenu : ' + obtenu);
}

// --- Les trois risques CRITIQUES de la revue ------------------------------
// 1. Un zero stocke ne doit JAMAIS produire un "meilleur" confiant.
essai('zero stocke, reference positive, plafond',
  [0, 10, 50, null, 100], '- / - / zero reported, not confirmed / pos=-');
essai('zero legitime quand la reference descend a zero',
  [0, 0, 50, null, 100], 'as before / - / - / pos=within');

// 3. Le sens: sans lui, pas de verdict.
essai('encadre des deux cotes (pH): pas de sens unique',
  [9, 6, 8, 5, 9.5], '- / - / ' + 'direction of harm not known' + ' / pos=above');
essai('aucune borne: le code ne sait rien',
  [80, 10, 50, null, null], '- / - / direction of harm not known / pos=above');
essai('plafond seul, au-dessus de la reference -> PIRE',
  [80, 10, 50, null, 100], 'worse than baseline / bad / - / pos=above');
essai('plafond seul, sous la reference -> MIEUX',
  [5, 10, 50, null, 100], 'better than baseline / ok / - / pos=below');
// L'oxygene dissous: plancher. Descendre est mauvais.
essai('plancher seul (oxygene dissous), en dessous -> PIRE',
  [2, 5, 9, 5, null], 'worse than baseline / bad / - / pos=below');
essai('plancher seul, au-dessus -> MIEUX',
  [11, 5, 9, 5, null], 'better than baseline / ok / - / pos=above');

// --- Les refus motives ----------------------------------------------------
essai('pas de chiffre de reference',
  [42, null, null, null, 100], '- / - / no ESIA figure / pos=-');
essai('unites incoherentes (CO etiquete µg saisi en mg)',
  [9000, 10, 50, null, 100], '- / - / unit mismatch / pos=-');
// bmin a 0: on ne peut pas etre SOUS un plancher de zero, donc une valeur
// positive minuscule est dans l etendue. La garde basse (value*100 < bmin) ne
// peut jamais se declencher ici, et c est pour cela qu elle est desactivee
// quand bmin vaut 0: sinon elle aurait avale toutes ces lignes.
essai('bmin a zero: une valeur minuscule est DANS l etendue, pas en dessous',
  [0.0001, 0, 50, null, 100], 'as before / - / - / pos=within');
// La garde HAUTE, elle, doit continuer a mordre quand bmin vaut 0.
essai('bmin a zero mais ecart de plus de cent fois en haut: toujours refuse',
  [9000, 0, 50, null, 100], '- / - / unit mismatch / pos=-');
essai('reference jugee NON CREDIBLE par le fichier ESIA',
  [80, 10, 50, null, 100, 'No'], '- / - / baseline not credible / pos=above');
essai('reference DOUTEUSE: le mot reste, la couleur passe a l ambre',
  [80, 10, 50, null, 100, 'Doubtful'], 'worse than baseline / watch / doubtful baseline / pos=above');
essai('etendue reduite a un point: aucune tolerance',
  [51, 50, 50, null, 100], '- / - / baseline is a single point / pos=above');

// --- Dans l etendue -------------------------------------------------------
essai('revenu dans l etendue: inchange, pas une victoire',
  [30, 10, 50, null, 100], 'as before / - / - / pos=within');
essai('pas de mesure',
  [null, 10, 50, null, 100], '- / - / no reading / pos=-');

console.log(cas.join('\n'));
console.log('\n' + (cas.length - ko) + '/' + cas.length + ' passent.');
process.exit(ko ? 1 : 0);
