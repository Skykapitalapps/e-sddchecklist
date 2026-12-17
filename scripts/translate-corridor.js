#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Le suivi de corridor en anglais.
 *
 * Seul le texte VU par le lecteur est traduit. Les commentaires du code
 * restent en francais: c est la convention de tout le depot, ils ne sont lus
 * que par nous, et les reecrire ferait 1 600 lignes de diff sans rien changer
 * a l ecran.
 *
 * Chaque remplacement est litteral et doit trouver sa cible: une chaine
 * absente est une ERREUR, pas un silence. C est la seule facon de savoir que
 * la traduction est complete plutot que partielle.
 *
 *   node scripts/translate-corridor.js            applique
 *   node scripts/translate-corridor.js --dry      montre sans ecrire
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..', 'client', 'public', 'corridor-mon');
const DRY = process.argv.includes('--dry');

const TRAVAUX = {
  'index.html': [
    ['<title>Suivi environnemental du corridor</title>',
      '<title>Corridor environmental monitoring</title>'],
    ['<h1 class="page-title">Suivi environnemental du corridor</h1>',
      '<h1 class="page-title">Corridor environmental monitoring</h1>'],
    ['LCCH sections 1 a 4, SBS sections 1 (Sokoto) et 2 (Kebbi). Chaque\n  valeur reste rattachee a sa page d origine : survolez un point pour voir la\n  station, la valeur imprimee et le document d ou elle vient.',
      'LCCH sections 1 to 4, SBS sections 1 (Sokoto) and 2 (Kebbi). Every\n  reading stays tied to the page it came from: hover a point to see the\n  station, the printed value and the source document.'],
    ['<p class="meta" id="stat">Chargement&hellip;</p>',
      '<p class="meta" id="stat">Loading&hellip;</p>'],

    ['<h2>A quelle distance chaque valeur est de sa limite</h2>',
      '<h2>How far each reading is from its limit</h2>'],
    ['Chaque point est une mesure divisee par la limite qui lui est\n    opposee. A gauche de la ligne rouge : sous la limite. A droite : au-dessus, et\n    la distance dit de combien de fois. Tous les parametres partagent la meme\n    echelle, quelle que soit leur unite.',
      'Each point is a reading divided by the limit it is held to. Left of\n    the red line: under the limit. Right of it: over, and the distance says by how\n    many times. Every parameter shares one scale, whatever its unit.'],
    ['<span>Limite</span>', '<span>Limit</span>'],
    ['<option value="ng" selected>Nigeriane (NESREA / FMEnv / SON)</option>',
      '<option value="ng" selected>Nigerian (NESREA / FMEnv / SON)</option>'],
    ['<option value="intl">IFC EHS / OMS</option>',
      '<option value="intl">IFC EHS / WHO</option>'],
    ['<span>Milieu</span>', '<span>Medium</span>'],

    ['<h2>Le profil le long du corridor</h2>',
      '<h2>The profile along the corridor</h2>'],
    ['Chaque station placee par sa distance vers l&rsquo;est, depuis la\n    plus occidentale. Un parametre a la fois : deux unites ne partagent pas un axe\n    vertical. Seul LCCH figure ici &mdash; les deux sections SBS sont onze degres\n    plus au nord, sur un autre axe, et six pour cent de leurs stations ont des\n    coordonnees.',
      'Each station placed by its distance eastward from the westernmost\n    one. One parameter at a time: two units do not share a vertical axis. Only LCCH\n    appears here &mdash; the two SBS sections are eleven degrees further north, on a\n    different alignment, and six per cent of their stations carry coordinates.'],
    ['<span>Parametre</span>', '<span>Parameter</span>'],
    ['<span>Echelle verticale</span>', '<span>Vertical scale</span>'],
    ['<option value="lin" selected>Lineaire</option>',
      '<option value="lin" selected>Linear</option>'],
    ['<option value="log">Logarithmique</option>',
      '<option value="log">Logarithmic</option>'],

    ['<h2>Le triangle de texture du sol</h2>',
      '<h2>The soil texture triangle</h2>'],
    ['Sable, limon et argile font cent pour cent a eux trois : un point\n    du triangle porte les trois a la fois, ce qu&rsquo;aucun graphique a deux axes ne sait\n    faire. Les douze classes sont celles de l&rsquo;USDA, gardees sous leur nom anglais\n    parce que c&rsquo;est la nomenclature des rapports et des normes internationales.',
      'Sand, silt and clay make a hundred per cent between them: one point in\n    the triangle carries all three at once, which no two-axis chart can do. The twelve\n    classes are the USDA ones, the nomenclature used by the reports and the\n    international standards.'],
    ['<span>Campagne</span>', '<span>Campaign</span>'],
    ['<option value="" selected>Reference et suivi</option>',
      '<option value="" selected>Baseline and monitoring</option>'],
    ['<option value="baseline">Reference seulement</option>',
      '<option value="baseline">Baseline only</option>'],
  ],

  'js/boot.js': [
    ['Cette page se nourrit de l’application : ouvrez-la depuis ',
      'This page is fed by the application: open it from '],
    ['En attente des donnees de l’application.',
      'Waiting for data from the application.'],
    ['Aucune donnee recue pour cette figure.',
      'No data received for this figure.'],
    [' valeurs comparables · ', ' comparable values · '],
    [' stations · ', ' stations · '],
  ],

  'js/ratio.js': [
    ['valeur ÷ limite (echelle logarithmique)',
      'value ÷ limit (logarithmic scale)'],
    ['limite = 1', 'limit = 1'],
    ['au-dessus / mesures', 'over / readings'],
    [' fois la limite</span>', ' times the limit</span>'],
    [' fois la limite', ' times the limit'],
    ['<span class="dim">Limite ', '<span class="dim">Limit '],
    [' le point marque la limite de detection.</span><br>',
      ' the point marks the detection limit.</span><br>'],
    ['Aucune n est au-dessus.', 'None is over.'],
    ['comparaison (cercle creux), mais aucune d elles ne depasse sa limite.',
      'comparison (hollow circle), but none of them is over its limit.'],
    ['Sans donnee comparable pour ce milieu : <b>',
      'No comparable data for this medium: <b>'],
    [' lignes du fichier source, ', ' rows of the source file, '],
    [' ne sont pas dessinees. Voir pourquoi.', ' are not drawn. See why.'],
  ],

  'js/profile.js': [
    ['Aucune serie a tracer.', 'No series to draw.'],
    [' vers l’est · ', ' eastward · '],
    [' stations LCCH placees, ', ' LCCH stations placed, '],
    [' sections : ', ' sections: '],
    ['Tous sont des valeurs de reference : <b>aucun suivi de chantier</b> pour ce parametre.',
      'All are baseline values: <b>no site monitoring</b> for this parameter.'],
    ['</b> viennent du suivi de chantier (anneaux), le reste est la reference ',
      '</b> come from site monitoring (rings), the rest is the baseline '],
    ['</b> sont des non-detections (croix) : la valeur reelle est sous le ',
      '</b> are non-detections (crosses): the true value is below the '],
    ['</b> viennent de stations dont les ',
      '</b> come from stations whose '],
    [' aux coordonnees douteuses · ', ' with doubtful coordinates · '],
    [' ce point est peut-etre a plusieurs kilometres de sa vraie place.</span><br>',
      ' this point may be several kilometres from its true place.</span><br>'],
    ['<br><span class="hot">Coordonnees signalees douteuses dans la source :',
      '<br><span class="hot">Coordinates flagged doubtful in the source:'],
    ['Echelle logarithmique demandee mais impossible ici : la serie contient des valeurs ',
      'Logarithmic scale asked for but impossible here: the series holds values '],
    ['L echelle lineaire est conservee, aucun point n a ete ecarte.',
      'The linear scale is kept, no point was dropped.'],
    [' lignes non tracees. Voir le detail.', ' rows not drawn. See the detail.'],
  ],

  'js/texture.js': [
    ['Aucun echantillon pour cette selection.', 'No sample for this selection.'],
    ['% de sable', '% sand'],
    ['% de limon', '% silt'],
    ['% d’argile', '% clay'],
    [' · profondeur ', ' · depth '],
    [' echantillons traces · ', ' samples drawn · '],
    [' lignes ecartees. Voir le detail.', ' rows dropped. See the detail.'],
    ['Un echantillon est defini par sa station, sa campagne, son code imprime, sa ',
      'A sample is defined by its station, its campaign, its printed code, its '],
    ['profondeur et sa page source. Sans la profondeur, les deux horizons de la ',
      'depth and its source page. Without the depth, the two horizons of '],
    ['section 3 se confondraient et soixante-quinze analyses disparaitraient.',
      'section 3 would merge and seventy-five analyses would disappear.'],
    ['Aucun echantillon de granulometrie n existe pour SBS-S1 ni SBS-S2 dans le paquet : ',
      'No particle-size sample exists for SBS-S1 or SBS-S2 in the pack: '],
    [' echantillon(s) ne tombent dans aucune classe USDA. C est impossible ',
      ' sample(s) fall in no USDA class. That is impossible '],
    ['<span class="hot">Les valeurs imprimees totalisent ',
      '<span class="hot">The printed values add up to '],
    ['a 100 % pour etre places. Leur position est une reconstruction, pas une mesure.',
      'to 100 % to be placed. Their position is a reconstruction, not a measurement.'],
    [' Tous sont des valeurs de reference.', ' All are baseline values.'],
    // Le nom USDA est deja en anglais; la glose francaise entre parentheses
    // n a plus de lecteur. Le libelle de la page le dit lui-meme: les douze
    // classes gardent la nomenclature des rapports internationaux.
    ["(cls ? cls.name + (cls.fr ? ' (' + cls.fr + ')' : '') : 'hors classification')",
      "(cls ? cls.name : 'outside any class')"],
    [" de ces echantillons portent une profondeur : la section 3 analyse deux ",
      " of these samples carry a depth: section 3 analyses two "],
  ],
};

// Pass 2: ce que la premiere passe a laisse, parce que ces chaines sont des
// fragments assembles a l execution plutot que des phrases entieres.
const COMMUN_2 = [
  ['U.plural(set.length, \'echantillon\', \'echantillons\')',
    'U.plural(set.length, \'sample\', \'samples\')'],
  ['U.plural(rescaled.length, \'echantillon\', \'echantillons\')',
    'U.plural(rescaled.length, \'sample\', \'samples\')'],
  ['plural(measured.length, \'mesure\', \'mesures\')',
    'plural(measured.length, \'reading\', \'readings\')'],
  ['plural(cav.length, \'mesure porte\', \'mesures portent\')',
    'plural(cav.length, \'reading carries\', \'readings carry\')'],
  ['[[\'plein\', \'reference, avant travaux\'], [\'anneau\', \'suivi de chantier\']]',
    '[[\'plein\', \'baseline, before works\'], [\'anneau\', \'site monitoring\']]'],
  ['[[\'plein\', \'reference, avant travaux\'], [\'anneau\', \'suivi de chantier\'],\n      [\'croix\', \'non detecte\'], [\'tirets\', \'limite\']]',
    '[[\'plein\', \'baseline, before works\'], [\'anneau\', \'site monitoring\'],\n      [\'croix\', \'not detected\'], [\'tirets\', \'limit\']]'],
  ["(s.phase === 'baseline' ? 'reference' : 'suivi de chantier')",
    "(s.phase === 'baseline' ? 'baseline' : 'site monitoring')"],
  ["(get(p, 'suivi') ? 'suivi de chantier' : 'reference')",
    "(get(p, 'suivi') ? 'site monitoring' : 'baseline')"],
  [".text('limite ' + L[1])", ".text('limit ' + L[1])"],
  ["'</b> comparee'", "'</b> compared'"],
  ["(measured.length === 1 ? '' : 's') + ' a une limite '",
    "' with a '"],
  ["'on ne peut pas dire d une valeur non detectee si elle respecte une limite '",
    "'a non-detected value cannot be said to meet a limit '"],
  ["'differente, ou prelevement ponctuel oppose a une limite de moyenne. '",
    "'different one, or a spot sample held against an average limit. '"],
  ["' une reserve de '", "' a caveat of '"],
  ["'d avant travaux (disques pleins).'", "'from before the works (solid discs).'"],
  ["'valeurs, elle ne dit rien d une conformite.'",
    "'values, it says nothing about compliance.'"],
  // Les nombres: 'fr-FR' met une espace insecable etroite comme separateur de
  // milliers. Sur une page anglaise on attend une virgule.
  ["return n.toLocaleString('fr-FR') + ' '", "return n.toLocaleString('en-US') + ' '"],

  // Pass 3: les derniers fragments, repris ligne a ligne sur le fichier.
  ["'Valeur imprimee : <b>'", "'Printed value: <b>'"],
  ["'tant qu on ne sait pas ou elle se trouve.'",
    "'while we do not know where it lies.'"],
  ["'comparaison qui porte une reserve ecrite dans la source : periode de moyenne '",
    "'comparison carrying a caveat written in the source: averaging period '"],
  ["'Ils sont traces en cercle creux. Ce ne sont pas des comparaisons annulees, '",
    "'They are drawn as hollow circles. These are not cancelled comparisons, '"],
  ["'mais elles ne valent pas une mesure faite dans les conditions de la norme.'",
    "'but they are not worth a reading taken under the standard conditions.'"],
  ["'comparaison avec reserve'", "'comparison with a caveat'"],
  ["'non detecte (valeur sous le seuil)'", "'not detected (value below the threshold)'"],
  ["'Sur les '", "'Of the '"],
  ["'periode'", "'period'"],
  ["'km vers l’est depuis la station la plus a l’ouest (projection, pas distance routiere)'",
    "'km eastward from the westernmost station (projection, not road distance)'"],
  ["'seuil trace, pas a sa hauteur.'", "'threshold drawn, not at its height.'"],
  ["'les lignes du paquet. La figure trace la premiere rencontree. A verifier dans '",
    "'the rows of the pack. The figure draws the first one met. To check in '"],
  ["'nulles ou negatives, qui n ont pas de place sur un axe logarithmique. '",
    "'that are zero or negative, which have no place on a logarithmic axis. '"],
  ["'coordonnees sont signalees douteuses dans la source : coordonnees empruntees a un '",
    "'coordinates are flagged doubtful in the source: coordinates borrowed from another '"],
  ["'autre point, inversees, ou laissees en gabarit. Leur position le long du corridor '",
    "'point, swapped, or left as a template. Their position along the corridor '"],
  ["' series comptent moins de huit points et ne figurent pas dans la liste : '",
    "' series hold fewer than eight points and are not in the list: '"],
  ["'a ce nombre, une figure montre quelques points, pas un profil.'",
    "'at that count, a figure shows a few points, not a profile.'"],
  ["fr: 'argile limoneuse'", "fr: ''"],
  ["fr: 'argile sableuse'", "fr: ''"],
  ["fr: 'argile'", "fr: ''"],
  ["fr: 'limon'", "fr: ''"],
  ["fr: 'sable'", "fr: ''"],
  ["' %, pas 100 : elles ont ete ramenees a 100 pour etre placees. '",
    "' %, not 100: they were rescaled to 100 to be placed. '"],
  ["'horizons par station, 0 a 15 cm et 15 a 30 cm. Ce sont deux analyses distinctes, '",
    "'horizons per station, 0 to 15 cm and 15 to 30 cm. Those are two distinct analyses, '"],
  ["'deux points, pas un doublon.'", "'two points, not a duplicate.'"],
  ["'</b> dont les trois parts ne totalisent pas 100 % dans la source : '",
    "'</b> whose three shares do not add up to 100 % in the source: '"],
  ["'. Un triangle suppose que les trois parts font le tout, donc ils ont ete ramenes '",
    "'. A triangle assumes the three shares make the whole, so they were rescaled '"],
  ["'pour un triplet valide : a verifier dans la source.'",
    "'for a valid triplet: to be checked in the source.'"],
  ["'le triangle ne couvre que LCCH.'", "'the triangle covers LCCH only.'"],
  ["'Cette figure n a pas pu etre tracee : '", "'This figure could not be drawn: '"],
];
// ui.js n avait pas de table a lui: il porte plural() et les libelles partages.
TRAVAUX['js/ui.js'] = TRAVAUX['js/ui.js'] || [];

// Ces chaines ne vivent pas toutes dans le fichier ou on les attend: une
// meme legende est ecrite par le graphique qui la porte, pas par celui dont
// elle parle. On les applique donc PARTOUT, et une absence n est une erreur
// que si aucun fichier ne la porte.
const COMMUN = [
    ['Chargement des mesures…', 'Loading readings…'],
    ['<span class="dim">Non detecte : la valeur reelle est sous ce seuil.</span><br>',
      '<span class="dim">Not detected: the true value is below this threshold.</span><br>'],
    ['Attention : plusieurs limites differentes sont appliquees a ce parametre selon ',
      'Careful: several different limits apply to this parameter depending on '],
    ['Aucune limite chiffree n existe pour ce parametre : la figure montre des ',
      'No numeric limit exists for this parameter: the figure shows '],
    ['<span class="dim">Non detecte. La valeur reelle est sous ce seuil,',
      '<span class="dim">Not detected. The true value is below this threshold,'],
    ['</b> viennent du suivi de chantier (anneaux).',
      '</b> come from site monitoring (rings).'],
    ['Aucune valeur de ce milieu n est comparee a une limite ',
      'No reading in this medium is compared with a '],
    [' depassements</b> reposent sur une ', ' exceedances</b> rest on a '],
].concat(COMMUN_2);
const vuesCommunes = new Set();

let erreurs = 0; let faits = 0;
for (const [fichier, paires] of Object.entries(TRAVAUX)) {
  const chemin = path.join(RACINE, fichier);
  if (!fs.existsSync(chemin)) { console.log('  ABSENT ' + fichier); erreurs++; continue; }
  let s = fs.readFileSync(chemin, 'utf8');
  const manques = [];
  // index.html est en CRLF, les .js en LF. Plutot que d ecrire deux tables,
  // on essaie la chaine telle quelle puis sa variante CRLF: le fichier garde
  // ses propres fins de ligne, et une table en \n marche pour les deux.
  const crlf = (t) => t.replace(/\n/g, '\r\n');
  const toutes = fichier === 'index.html' ? paires : paires.concat(COMMUN);
  for (const [de, vers] of toutes) {
    const commune = COMMUN.some((c) => c[0] === de);
    const cible = s.indexOf(de) !== -1 ? de
      : s.indexOf(crlf(de)) !== -1 ? crlf(de) : null;
    if (cible === null) {
      // Deja traduit? Alors ce n est pas une erreur.
      if (s.indexOf(vers) !== -1 || s.indexOf(crlf(vers)) !== -1) {
        if (commune) vuesCommunes.add(de);
        continue;
      }
      // Une chaine commune absente d UN fichier est normale: on ne s en
      // plaint qu a la fin, si aucun fichier ne l a portee.
      if (!commune) manques.push(de.slice(0, 60));
      continue;
    }
    s = s.split(cible).join(cible === de ? vers : crlf(vers));
    if (commune) vuesCommunes.add(de);
    faits++;
  }
  if (manques.length) {
    console.log('  ' + fichier + ' : ' + manques.length + ' chaine(s) introuvable(s)');
    manques.forEach((m) => console.log('      ' + JSON.stringify(m)));
    erreurs += manques.length;
  }
  if (!DRY) fs.writeFileSync(chemin, s);
  console.log((DRY ? '  [dry] ' : '  ecrit ') + fichier);
}
// Une chaine commune qu AUCUN fichier ne porte: la traduction est incomplete.
for (const [de] of COMMUN) {
  if (vuesCommunes.has(de)) continue;
  console.log('  COMMUNE INTROUVABLE PARTOUT : ' + JSON.stringify(de.slice(0, 60)));
  erreurs++;
}
console.log('\n' + faits + ' remplacement(s), ' + erreurs + ' probleme(s).');
process.exit(erreurs ? 1 : 0);
