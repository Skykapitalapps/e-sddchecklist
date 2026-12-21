#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * corridorSectionsFor(): the dashboard filter said in the corridor's words.
 *
 * This test exists because a wrong mapping is invisible. If "1C - Eleko" went
 * to LCCH-S3 instead of LCCH-S1, the panel would still draw a confident set of
 * charts -- for the wrong stretch of road. Nothing on screen would say so.
 *
 * The function is EXTRACTED from the real component, not copied: if it changes
 * there, this test follows.
 *
 *   node scripts/test-corridor-scope.js
 * ------------------------------------------------------------------------- */
const fs = require('fs');
const CIBLE = process.argv[2] || 'client/src/components/CorridorPanel.jsx';
const src = fs.readFileSync(CIBLE, 'utf8');
// Depuis AXIS_ALIASES, dont AXIS_OF depend: la tranche doit contenir la
// table des orthographes, sinon la fonction extraite ne la trouve pas.
const i = src.indexOf('const AXIS_ALIASES');
const j = src.indexOf('export default function');
// replaceAll, pas replace: la tranche contient maintenant DEUX fonctions
// exportees (corridorPeriodsFor et corridorSectionsFor), et n en denuder qu une
// laissait l autre avec son mot-cle export, que new Function refuse.
const code = src.slice(i, j).replace(/^export /gm, '');
const corridorSectionsFor = new Function(code + '\nreturn corridorSectionsFor;')();

// L UNION des deux registres, telle que la page la passe maintenant.
//
// Ce tableau donnait auparavant aux lignes dd_sites des colonnes project et
// section, que dd_sites ne porte PAS -- elles n existent que dans erp_sites.
// Le test passait donc au vert sur une fonction qui, en vrai, ne rattachait
// aucun chantier a sa section: cliquer une epingle ne reduisait rien.
//
// Les chantiers viennent donc d erp_sites (project, section, site_name), les
// sections entieres de dd_sites (rollup_project, rollup_digit), chacun avec
// les colonnes de son propre registre et pas celles de l autre.
const SITES = [
  { site: 'ELEKO-YARD', site_name: 'Eleko Yard', project: 'LCCH', section: '1C - Eleko' },
  { site: 'VI-YARD', site_name: 'V.G.C. Yard', project: 'LCCH', section: '1A - Victoria Island' },
  { site: 'BRIDGES-2', site_name: 'Bridges & Structures 2', project: 'LCCH', section: '2 - Bridges & Structures' },
  { site: 'SIRIWON-YARD', site_name: 'Siriwon Dredging Yard', project: 'LCCH', section: '2B - Siriwon' },
  { site: 'UYO-YARD', site_name: 'Uyo Yard', project: 'LCCH', section: '3A - Uyo' },
  { site: 'ONDO-YARD', site_name: 'Ondo Yard', project: 'LCCH', section: '4B - Ondo' },
  { site: 'SOKOTO-YARD', site_name: 'Sokoto Yard', project: 'SBSH', section: '1A - Sokoto' },
  { site: 'KEBBI-YARD', site_name: 'Kebbi Yard', project: 'SBSH', section: '2 - Kebbi' },
  // 43 des 65 chantiers sont dans ce cas: aucun projet, aucune section.
  { site: 'ABUJA-OFFICE', site_name: 'Abuja Office', project: null, section: null },
  { site: 'ROLLUP:LCCH:1', site_name: 'Section 1 (whole section)', rollup_project: 'LCCH', rollup_digit: '1' },
  { site: 'ROLLUP:SBSH:2', site_name: 'Section 2 (whole section)', rollup_project: 'SBSH', rollup_digit: '2' },
  // Le registre des doleances nomme cette route autrement que la carte des
  // lieux: le menu propose les deux orthographes, les deux doivent marcher.
  { site: 'SBSH-SEC-1A', site_name: 'Sokoto section', org: 'Sokoto Badagry' },
];

// Les six sections que portent reellement les fichiers du corridor.
const REELLES = ['LCCH-S1', 'LCCH-S2', 'LCCH-S3', 'LCCH-S4', 'SBS-S1', 'SBS-S2'];

let ko = 0; const lignes = [];
function essai(nom, filtre, attenduSections, attenduExact) {
  const r = corridorSectionsFor(filtre, SITES);
  const got = r.sections === null ? 'null' : r.sections.join(',');
  const ok = got === attenduSections && r.exact === attenduExact;
  // Toute section rendue doit exister dans les fichiers du corridor.
  const inventee = (r.sections || []).filter((s) => REELLES.indexOf(s) === -1);
  if (!ok || inventee.length) ko++;
  lignes.push((ok && !inventee.length ? '  ok  ' : '  KO  ') + nom
    + '\n        sections: ' + got + (attenduSections === got ? '' : '   ATTENDU ' + attenduSections)
    + '\n        exact: ' + r.exact + (r.exact === attenduExact ? '' : '   ATTENDU ' + attenduExact)
    + (inventee.length ? '\n        SECTION INVENTEE: ' + inventee.join(',') : '')
    + (r.why ? '\n        why: ' + r.why : ''));
}

// --- aucun filtre ---------------------------------------------------------
essai('no filter at all', { org: '', site: '' }, 'null', true);

// --- un chantier: il repond pour SA section, pas pour lui-meme -------------
essai('Eleko Yard (1C) -> section 1', { site: 'ELEKO-YARD' }, 'LCCH-S1', false);
essai('V.G.C. Yard (1A) -> section 1, la MEME', { site: 'VI-YARD' }, 'LCCH-S1', false);
essai('Bridges 2 (section "2" sans lettre)', { site: 'BRIDGES-2' }, 'LCCH-S2', false);
essai('Siriwon (2B) -> section 2', { site: 'SIRIWON-YARD' }, 'LCCH-S2', false);
essai('Uyo (3A) -> section 3', { site: 'UYO-YARD' }, 'LCCH-S3', false);
essai('Ondo (4B) -> section 4', { site: 'ONDO-YARD' }, 'LCCH-S4', false);
// SBSH devient SBS: les consultants ont laisse tomber le H.
essai('Sokoto (SBSH 1A) -> SBS-S1, pas SBSH-S1', { site: 'SOKOTO-YARD' }, 'SBS-S1', false);
essai('Kebbi (SBSH 2) -> SBS-S2', { site: 'KEBBI-YARD' }, 'SBS-S2', false);

// --- un chantier sans rattachement: on NE DEVINE PAS ----------------------
essai('Abuja Office, sans projet ni section: pas de retrecissement',
  { site: 'ABUJA-OFFICE' }, 'null', false);
essai('un code de chantier inconnu: pas de retrecissement non plus',
  { site: 'CHANTIER-FANTOME' }, 'null', false);

// --- une sous-section entiere ---------------------------------------------
essai('rollup LCCH section 1', { site: 'ROLLUP:LCCH:1' }, 'LCCH-S1', true);
essai('rollup SBSH section 2 -> SBS-S2', { site: 'ROLLUP:SBSH:2' }, 'SBS-S2', true);

// --- un projet entier ------------------------------------------------------
essai('LCCH entier: ses quatre sections', { org: 'LCCH' }, 'LCCH-S1,LCCH-S2,LCCH-S3,LCCH-S4', true);
essai('SBSH entier: ses deux sections', { org: 'SBSH' }, 'SBS-S1,SBS-S2', true);
essai('projet par son nom long', { org: 'Lagos-Calabar Coastal Road' },
  'LCCH-S1,LCCH-S2,LCCH-S3,LCCH-S4', true);
essai('organisation inconnue: pas de retrecissement', { org: 'Hitech Construction' }, 'null', false);

// --- le site l emporte sur l organisation ---------------------------------
essai('org ET site: le site, plus precis, gagne',
  { org: 'LCCH', site: 'KEBBI-YARD' }, 'SBS-S2', false);

// --- le vocabulaire des routes : les trois orthographes que le menu propose -
// La carte des lieux ecrit SBSH, le registre des chantiers "Sokoto-Badagry
// Super Highway", celui des doleances "Sokoto Badagry". Les trois designent
// la meme route et doivent toutes reduire.
essai('SBSH par le nom du registre des doleances', { org: 'Sokoto Badagry' }, 'SBS-S1,SBS-S2', true);
essai('LCCH par son nom long', { org: 'Lagos-Calabar Coastal Road' }, 'LCCH-S1,LCCH-S2,LCCH-S3,LCCH-S4', true);
essai('LCCH par son code', { org: 'LCCH' }, 'LCCH-S1,LCCH-S2,LCCH-S3,LCCH-S4', true);

console.log(lignes.join('\n'));

// Une section que le registre nomme mais que personne n a echantillonnee.
//
// Dans les vraies donnees, Sokoto Badagry ne recoit qu un rollup utile, de
// chiffre 3, d ou 'SBS-S3' -- alors que les releves ne couvrent que SBS-S1 et
// SBS-S2. Restreindre sur une section vide vidait les trois figures tout en
// affichant une pastille bleue affirmant un perimetre exact: trois cadres
// blancs sous un titre nommant la route, ce qui se lit comme une panne.
//
// Ce cas a son propre registre: celui des autres essais porte des sections 1
// et 2, qui existent bel et bien, et ne reproduit donc pas le defaut.
(() => {
  const seulementS3 = [
    { site: 'ROLLUP:SBSH:3', site_name: 'Section 3 (whole section)', rollup_project: 'SBSH', rollup_digit: '3' },
    { site: 'UNE-YARD', site_name: 'Un chantier', project: 'SBSH', section: '3 - Zamfara' },
  ];
  const r = corridorSectionsFor({ org: 'Sokoto-Badagry Super Highway', site: '' }, seulementS3);
  const inventee = (r.sections || []).filter((s) => REELLES.indexOf(s) === -1);
  const ok = r.sections === null && r.exact === false && !inventee.length;
  lignes.push(ok);
  if (!ok) ko++;
  console.log((ok ? '  ok  ' : '  KO  ')
    + 'une section nommee mais jamais echantillonnee ne vide pas les figures');
  if (!ok) {
    console.log('        sections: ' + (r.sections === null ? 'null' : r.sections.join(',')));
    console.log('        exact: ' + r.exact);
    console.log('        attendu: null / false, et aucune section absente des fichiers');
  }
})();

console.log('\n' + (lignes.length - ko) + '/' + lignes.length + ' passent.');
process.exit(ko ? 1 : 0);

