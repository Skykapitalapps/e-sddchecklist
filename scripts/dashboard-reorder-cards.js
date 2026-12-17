// Reordonne et regroupe les cartes du dashboard ESG.
//
// Pourquoi un script et pas une edition a la main: index.html fait 126 Ko sur
// des lignes enormes, et il y a 105 cartes. Une edition a la main y perd une
// balise sans que rien ne le dise, et le dashboard tombe a l ouverture.
//
// Ce que le script garantit, et verifie avant d ecrire:
//   - aucune carte creee, aucune supprimee: les memes ids entrent et sortent;
//   - chaque carte apparait exactement une fois;
//   - le balisage reste equilibre.
// Si l une de ces trois choses est fausse, il n ecrit rien.
//
// Workforce n est PAS touche: ses cartes vivent dans des div.sk-block
// imbriques que ce script aplatirait, et c est le seul panneau qui ne
// presente aucune case vide. On ne reecrit pas ce qui marche.
//
// Usage:  node scripts/dashboard-reorder-cards.js [--dry]

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'client', 'public', 'esg-dash', 'index.html');
const DRY = process.argv.includes('--dry');

// ---------------------------------------------------------------------------
// L ordre voulu. Un groupe = un intertitre (ou rien) et des cartes.
// L ordre de lecture est le meme partout: DE QUOI on parle, puis COMMENT ca
// evolue, puis OU ca se passe.
// ---------------------------------------------------------------------------
const PLAN = {
  // Deux graphiques de meme gabarit puis le tableau pleine largeur. En trois
  // colonnes la paire laisserait une case vide; sk-cols-2 donne exactement
  // deux colonnes (minmax 620px), donc les deux rangees sont pleines.
  'esg-overview': [
    { label: null, cls: 'sk-grid sk-cols-2', ids: ['ov-yoy', 'ov-rolling', 'ov-heat'] },
  ],

  'esg-hse': [
    { label: 'Harm to people', ids: [
      'c-fatalities', 'c-lti', 'c-ltifr', 'c-tri', 'c-trir', 'c-hpi', 'c-near_misses'] },
    { label: 'Coverage', ids: [
      'c-hse_reporting', 'c-manhours_all_staff', 'c-manhours_hitech_staff'] },
    { label: 'Occupational health', ids: [
      'c-consultations', 'c-referrals', 'c-recorded_injuries', 'c-major_injuries',
      'c-medical_treatment_cases', 'c-first_aid_cases', 'c-lost_working_days',
      'c-occupational_diseases'] },
    { label: 'Observations and readiness', ids: [
      'c-unsafe_acts', 'c-unsafe_conditions', 'c-ambulance'] },
    { label: 'Open at the cut-off date', ids: [
      'c-open_high_risk', 'c-grade_a', 'c-ca_open', 'c-ca_overdue', 'c-days_since_lti'] },
    { label: 'Prevention', ids: [
      'ov-activity',
      'c-trainings', 'c-persons_trained', 'c-toolbox_talks', 'c-pep_talks',
      'c-inspections', 'c-emergency_drills'] },
    { label: 'Month by month', ids: [
      'sf-injuries', 'sf-rates', 'sf-nm', 'sf-leading', 'hl-clinic', 'hl-injuries'] },
    { label: 'Clinic caseload', ids: ['hl-depts', 'hl-conditions'] },
    { label: 'By site', ids: [
      'hl-occ', 'hl-lost', 'sf-open-sites', 'sf-days-sites'] },
  ],

  'esg-environment': [
    { label: 'Carbon and energy', ids: [
      'c-scope1', 'c-diesel', 'c-scope2', 'c-electricity'] },
    { label: 'Resources and waste', ids: [
      'c-water', 'c-effluent', 'c-haz_waste', 'c-nonhaz_waste', 'c-vegetation'] },
    { label: 'Ambient readings', ids: [
      'c-noise', 'c-dust', 'c-exceedances', 'c-env_complaints'] },
    { label: 'Month by month', ids: ['en-carbon', 'en-resources'] },
    { label: 'By site', ids: ['en-carbon-sites', 'en-sites'] },
    { label: 'Compliance readings', ids: ['en-monitoring', 'en-exceed'] },
    { label: 'ESIA baseline', ids: [
      'en-baseline-ref', 'en-baseline-domains', 'en-baseline'] },
  ],

  'esg-communities': [
    { label: 'Raised and closed', ids: ['c-received', 'c-closed', 'c-closure_rate'] },
    { label: 'Open at the cut-off date', ids: [
      'c-open', 'c-overdue', 'c-escalated', 'cm-priority'] },
    { label: 'By nature', ids: [
      'c-security_grievances', 'c-rap_grievances_open', 'cm-nature'] },
    { label: 'Month by month and by site', ids: ['cm-trend', 'cm-sites'] },
  ],
};

// Cartes a passer en pleine largeur, pour qu une rangee ne finisse pas sur une
// case vide. sk-wide existe deja (grid-column: 1 / -1).
const PLEINE_LARGEUR = new Set([
  'en-carbon-sites',      // deja large par son contenu, mais pas par sa classe
  'en-baseline-domains',
  'cm-priority',
  // Seule carte de son groupe, au-dessus des six tuiles dont elle est le
  // total: pleine largeur, sinon elle laisse deux cases vides a sa droite.
  'ov-activity',
  // Quatrieme d un groupe de quatre en trois colonnes: pleine largeur, et la
  // rangee se ferme au lieu de finir sur deux trous.
  'sf-days-sites',
]);

let html = fs.readFileSync(FILE, 'utf8');
const avant = html.length;

// ---------------------------------------------------------------------------
// Extraction: chaque <article id="..."> avec sa fermeture reelle, en comptant
// les <article> imbriques.
// ---------------------------------------------------------------------------
function articleAt(debut) {
  let profondeur = 0;
  let j = debut;
  while (j < html.length) {
    const ouvre = html.indexOf('<article', j + 1);
    const ferme = html.indexOf('</article>', j + 1);
    if (ferme < 0) return null;
    if (ouvre >= 0 && ouvre < ferme) { profondeur += 1; j = ouvre; continue; }
    if (profondeur === 0) return { debut, fin: ferme + '</article>'.length };
    profondeur -= 1;
    j = ferme;
  }
  return null;
}

const cartes = new Map();   // id -> { html, kpi, conteneur }
{
  const re = /<article\b[^>]*\bid="([^"]+)"[^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    const bornes = articleAt(m.index);
    if (!bornes) continue;
    const brut = html.slice(bornes.debut, bornes.fin);
    const classe = (/class="([^"]*)"/.exec(m[0]) || [])[1] || '';
    // Le conteneur d origine, pour garder sk-kpis-lg la ou il etait.
    const avantCarte = html.slice(Math.max(0, m.index - 400), m.index);
    const dernierDiv = /<div class="(sk-kpis[^"]*|sk-grid[^"]*)"[^>]*>\s*$/.exec(avantCarte);
    cartes.set(m[1], {
      html: brut,
      kpi: /\bsk-kpi\b/.test(classe),
      conteneur: dernierDiv ? dernierDiv[1] : null,
    });
    re.lastIndex = bornes.fin;
  }
}

// Les intertitres existants, pour reutiliser leur balisage (ils portent une
// icone) quand le libelle est le meme.
const labels = new Map();
{
  const re = /<p class="sk-label"[^>]*>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html))) {
    const texte = m[1].replace(/<[^>]*>/g, '').trim();
    if (texte && !labels.has(texte)) labels.set(texte, m[0]);
  }
}

// ---------------------------------------------------------------------------
// Reconstruction panneau par panneau.
// ---------------------------------------------------------------------------
const bornesPanneau = (id) => {
  const ouvre = new RegExp('<section class="sk-panel"[^>]*id="' + id + '"[^>]*>');
  const m = ouvre.exec(html);
  if (!m) return null;
  let profondeur = 0;
  let j = m.index;
  while (j < html.length) {
    const o = html.indexOf('<section', j + 1);
    const f = html.indexOf('</section>', j + 1);
    if (f < 0) return null;
    if (o >= 0 && o < f) { profondeur += 1; j = o; continue; }
    if (profondeur === 0) {
      return { debut: m.index, ouverture: m[0], corpsDebut: m.index + m[0].length, corpsFin: f, fin: f + '</section>'.length };
    }
    profondeur -= 1;
    j = f;
  }
  return null;
};

// Ce qui ouvre un panneau et n est pas une carte: la note de perimetre, et
// pour l Overview le bandeau des quatre tuiles de navigation.
function enTete(corps) {
  let out = '';
  const note = /<p class="sk-scopenote"[^>]*>[\s\S]*?<\/p>/.exec(corps);
  if (note) out += note[0];
  const pil = /<div class="sk-pillars"[^>]*>/.exec(corps);
  if (pil) {
    let profondeur = 0, j = pil.index;
    while (j < corps.length) {
      const o = corps.indexOf('<div', j + 1);
      const f = corps.indexOf('</div>', j + 1);
      if (f < 0) break;
      if (o >= 0 && o < f) { profondeur += 1; j = o; continue; }
      if (profondeur === 0) { out += corps.slice(pil.index, f + 6); break; }
      profondeur -= 1; j = f;
    }
  }
  return out;
}

const rapport = [];
let echec = null;

// Toutes les cartes que le plan place, TOUS panneaux confondus. Le filet qui
// rattrape les oubliees doit regarder ce plan entier et pas seulement le
// panneau courant: ov-activity quitte l Overview pour HSE, et un filet myope
// la remettait dans l Overview pendant que HSE la plaçait.
const PLACEES_PARTOUT = new Set(
  Object.values(PLAN).flatMap(gs => gs.flatMap(g => g.ids)));

for (const [panneau, groupes] of Object.entries(PLAN)) {
  const b = bornesPanneau(panneau);
  if (!b) { echec = 'panneau introuvable: ' + panneau; break; }
  const corps = html.slice(b.corpsDebut, b.corpsFin);

  // Les cartes presentes aujourd hui dans ce panneau.
  const presentes = new Set();
  {
    const re = /<article\b[^>]*\bid="([^"]+)"/g;
    let m;
    while ((m = re.exec(corps))) presentes.add(m[1]);
  }
  const voulues = new Set(groupes.flatMap(g => g.ids));

  // Une carte du panneau que le plan oublie serait perdue en silence.
  const oubliees = [...presentes].filter(id => !PLACEES_PARTOUT.has(id));
  const inconnues = [...voulues].filter(id => !cartes.has(id));
  if (inconnues.length) { echec = panneau + ': ids inconnus -> ' + inconnues.join(', '); break; }

  let neuf = enTete(corps);
  for (const g of groupes) {
    const ids = g.ids.filter(id => cartes.has(id));
    if (!ids.length) continue;
    if (g.label) {
      neuf += labels.get(g.label) || ('<p class="sk-label">' + g.label + '</p>');
    }
    // Une tuile (article.sk-kpi) et une carte (article.sk-card) n ont pas le
    // meme conteneur ni la meme largeur de piste: sk-kpis cale des tuiles de
    // ~170 px, sk-grid des cartes de ~430 px. Un groupe qui melange les deux
    // -- Prevention a une carte de total au-dessus de six tuiles -- doit donc
    // ouvrir deux conteneurs, dans l ordre. Les mettre dans un seul etirait
    // les six tuiles a la largeur d un graphique.
    const tranches = [];
    for (const id of ids) {
      const kpi = cartes.get(id).kpi;
      const t = tranches[tranches.length - 1];
      if (t && t.kpi === kpi) t.ids.push(id);
      else tranches.push({ kpi, ids: [id] });
    }

    for (const t of tranches) {
      // Garder le gabarit d origine quand il en avait un (sk-kpis-lg).
      const origine = cartes.get(t.ids[0]).conteneur;
      const cls = g.cls && !t.kpi ? g.cls
        : t.kpi
          ? (origine && origine.startsWith('sk-kpis') ? origine : 'sk-kpis')
          : (origine && origine.startsWith('sk-grid') ? origine : 'sk-grid');
      neuf += '<div class="' + cls + '">';
      for (const id of t.ids) {
        let c = cartes.get(id).html;
        if (PLEINE_LARGEUR.has(id) && !/\bsk-wide\b/.test(c)) {
          c = c.replace(/class="(sk-card[^"]*)"/, 'class="$1 sk-wide"');
        }
        neuf += c;
      }
      neuf += '</div>';
    }
  }

  // Les cartes oubliees sont remises a la fin plutot que jetees: le plan a pu
  // en manquer une, et une carte deplacee au mauvais endroit se corrige; une
  // carte disparue ne se voit pas.
  if (oubliees.length) {
    const restes = oubliees.filter(id => cartes.has(id));
    if (restes.length) {
      const tuiles = restes.every(id => cartes.get(id).kpi);
      neuf += '<div class="' + (tuiles ? 'sk-kpis' : 'sk-grid') + '">';
      restes.forEach(id => { neuf += cartes.get(id).html; });
      neuf += '</div>';
    }
  }

  html = html.slice(0, b.corpsDebut) + neuf + html.slice(b.corpsFin);
  rapport.push({ panneau, groupes: groupes.length, placees: voulues.size, oubliees });
}

// ---------------------------------------------------------------------------
// Verification avant ecriture.
// ---------------------------------------------------------------------------
if (!echec) {
  const compte = new Map();
  const re = /<article\b[^>]*\bid="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) compte.set(m[1], (compte.get(m[1]) || 0) + 1);

  const perdues = [...cartes.keys()].filter(id => !compte.has(id));
  const doublons = [...compte.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  if (perdues.length) echec = 'cartes perdues: ' + perdues.join(', ');
  else if (doublons.length) echec = 'cartes en double: ' + doublons.join(', ');
  else {
    for (const t of ['article', 'section', 'div', 'span', 'p']) {
      const o = (html.match(new RegExp('<' + t + '[\\s>]', 'g')) || []).length;
      const f = (html.match(new RegExp('</' + t + '>', 'g')) || []).length;
      if (o !== f) { echec = 'balisage desequilibre sur <' + t + '>: ' + o + ' / ' + f; break; }
    }
  }
}

rapport.forEach(r => {
  console.log('  ' + r.panneau.padEnd(18) + String(r.groupes).padStart(2) + ' groupes, '
    + String(r.placees).padStart(3) + ' cartes'
    + (r.oubliees.length ? '   (+' + r.oubliees.length + ' remises a la fin: ' + r.oubliees.join(', ') + ')' : ''));
});
console.log('');
console.log('  ' + cartes.size + ' cartes inventoriees dans tout le fichier');
console.log('  ' + Math.round(avant / 1024) + ' Ko -> ' + Math.round(html.length / 1024) + ' Ko');

if (echec) {
  console.log('');
  console.log('  REFUS D ECRIRE: ' + echec);
  process.exit(1);
}
console.log('  verifie: aucune carte perdue, aucune en double, balisage equilibre');
if (DRY) console.log('\n  --dry: rien ecrit.');
else { fs.writeFileSync(FILE, html); console.log('\n  ecrit dans ' + FILE); }
