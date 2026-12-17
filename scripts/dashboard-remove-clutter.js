#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Retire du tableau de bord deux choses demandees:
 *
 *   1. la rangee de pastilles bleues sous le grand chiffre de Workforce
 *      ("Direct employees 15 401 · Subcontractor workers 87 · Expatriates —"),
 *      avec le <span data-draw="pick"> qui ne servait qu a la montrer ou la
 *      cacher selon le filtre;
 *   2. la carte "Needs attention" du panneau Workforce (id wf-attention).
 *
 * Ce que ce script NE retire PAS, et pourquoi: la carte "Priority action ·
 * escalated and overdue" (id cm-priority). Malgre son nom elle n est pas une
 * carte d alerte decorative mais un TABLEAU de doleances reellement escaladees
 * ou en retard, avec references et dates. La retirer enleverait de l ecran des
 * elements de suivi, pas du decor. Si elle doit partir, c est une decision a
 * prendre sciemment, pas un effet de bord d un nettoyage visuel.
 *
 * Le script refuse d ecrire si une borne n est pas trouvee exactement une
 * fois, et verifie l equilibre du balisage apres coup.
 *
 *   node scripts/dashboard-remove-clutter.js [--dry]
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'index.html');
const DRY = process.argv.includes('--dry');
let s = fs.readFileSync(PAGE, 'utf8');
const avant = s;

const compte = (t, sub) => t.split(sub).length - 1;
const balance = (t) => ({
  article: [compte(t, '<article'), compte(t, '</article>')],
  div: [compte(t, '<div'), compte(t, '</div>')],
  span: [compte(t, '<span'), compte(t, '</span>')],
});
const b0 = balance(s);

// --- 1. la rangee de pastilles ---------------------------------------------
// Elle vit dans une enveloppe qui la montre quand le tableau de bord n est PAS
// filtre: <span data-draw="pick" ... data-chipscope></span><span data-value="no"
// hidden><div class="sk-chips"> ... </div></span><span data-value="yes" hidden></span>
// On retire l enveloppe entiere, sinon il reste un interrupteur sans lampe.
const d1 = s.indexOf('<span data-draw="pick" data-source="hr_now" data-field="scoped" data-chipscope>');
if (d1 === -1) { console.error('pastilles: enveloppe introuvable'); process.exit(1); }
const marqueFin = '<span data-value="yes" hidden></span>';
const f1 = s.indexOf(marqueFin, d1);
if (f1 === -1) { console.error('pastilles: fin introuvable'); process.exit(1); }
const bloc1 = s.slice(d1, f1 + marqueFin.length);
if (compte(bloc1, 'sk-keypill') !== 3) {
  console.error('pastilles: attendu 3 sk-keypill dans le bloc, trouve ' + compte(bloc1, 'sk-keypill'));
  process.exit(1);
}
s = s.slice(0, d1) + s.slice(f1 + marqueFin.length);
console.log('1. rangee de pastilles retiree (' + bloc1.length + ' caracteres)');

// --- 2. la carte "Needs attention" -----------------------------------------
const d2 = s.indexOf('<article class="sk-card" id="wf-attention"');
if (d2 === -1) { console.error('wf-attention: carte introuvable'); process.exit(1); }
const f2 = s.indexOf('</article>', d2);
if (f2 === -1) { console.error('wf-attention: fin introuvable'); process.exit(1); }
const bloc2 = s.slice(d2, f2 + '</article>'.length);
if (bloc2.indexOf('Needs attention') === -1) {
  console.error('wf-attention: la carte trouvee ne porte pas le titre attendu');
  process.exit(1);
}
if (compte(bloc2, '<article') !== 1) {
  console.error('wf-attention: le bloc contient ' + compte(bloc2, '<article') + ' articles, attendu 1');
  process.exit(1);
}
s = s.slice(0, d2) + s.slice(f2 + '</article>'.length);
console.log('2. carte "Needs attention" retiree (' + bloc2.length + ' caracteres)');

// --- verification -----------------------------------------------------------
const b1 = balance(s);
let faute = 0;
for (const k of Object.keys(b0)) {
  const [o0, c0] = b0[k]; const [o1, c1] = b1[k];
  const attenduO = k === 'article' ? o0 - 1 : null;
  if (o1 !== c1) { console.error('DESEQUILIBRE ' + k + ': ' + o1 + ' ouverts, ' + c1 + ' fermes'); faute++; }
  if (attenduO !== null && o1 !== attenduO) {
    console.error('articles: ' + o1 + ' apres, attendu ' + attenduO); faute++;
  }
  console.log('   ' + k + ': ' + o0 + '/' + c0 + ' -> ' + o1 + '/' + c1);
}
if (compte(s, 'sk-keypill') !== 0) { console.error('il reste des sk-keypill'); faute++; }
if (compte(s, 'wf-attention') !== 0) { console.error('il reste des wf-attention'); faute++; }
if (compte(s, 'cm-priority') !== 1) { console.error('cm-priority a bouge, il devait rester'); faute++; }
if (faute) { console.error('\nRIEN ECRIT.'); process.exit(1); }

if (DRY) { console.log('\n[dry] rien ecrit, ' + (avant.length - s.length) + ' caracteres seraient retires.'); }
else { fs.writeFileSync(PAGE, s); console.log('\necrit: ' + (avant.length - s.length) + ' caracteres retires.'); }
