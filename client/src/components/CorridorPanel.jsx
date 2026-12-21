import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import { Btn, ICON, Pill } from './ui';

// Les trois figures du suivi de corridor, sans aucun habillage de page: un
// bandeau d etat, un message d erreur, et le cadre. Ce qui les entoure --
// titre, gouttiere, fond -- appartient a l ecran qui les montre.
//
// Extrait de CorridorMonitoring pour que le Global ESG Dashboard et la page
// autonome montrent la MEME chose. Deux copies auraient diverge a la premiere
// correction, et c est exactement ce qui est arrive une fois a la resolution
// de perimetre: l export Section refaisait le calcul de son cote et sortait un
// document qui contredisait l ecran.
//
// La page vit dans un cadre, et pas en React, pour trois raisons qui tiennent
// toujours: sa feuille de style utilise des selecteurs nus (body, h1, section)
// qui deborderaient sur l application, les 280 Ko de d3 restent hors du
// bundle, et elle n a aucun chiffre en elle -- tout ce qui vit sous
// client/public/ est servi en statique a qui connait l URL, donc les mesures
// passent par /api/corridor, derriere le login, et lui sont remises ici.
//
// Le dossier s appelle corridor-mon et NON corridor-monitoring: Vercel sert
// l index.html d un dossier portant le nom de la route avant que l URL
// n atteigne le routeur de l application.
const PAGE_URL = '/corridor-mon/index.html';

// Assez haut pour avoir l air voulu avant que la vraie hauteur soit connue, et
// hauteur de repli si la mesure echoue.
const FALLBACK_HEIGHT = 1200;

// ---------------------------------------------------------------------------
// The dashboard filter, said in the corridor's own words.
//
// The two registers do NOT share a vocabulary. The dashboard knows 65 yards
// grouped into 13 named sub-sections ("1C - Eleko", "2 - Kebbi") under two
// projects (LCCH, SBSH). The consultants' corridor files know six sections and
// nothing else: LCCH-S1..S4 and SBS-S1..S2. There is no shared station id, no
// shared parameter id, and no coordinate in the corridor JSON.
//
// What the two DO share is the project and the section NUMBER, and that is the
// whole of the mapping: 1A, 1B and 1C are sub-sections of section 1, so all
// three answer to LCCH-S1. Note that SBSH becomes SBS -- the consultants
// dropped the H.
//
// Below the section there is nothing to map to. A yard is a compound; a
// corridor station is a sampling point on the alignment. Filtering to one yard
// therefore shows its whole section, and the panel SAYS so rather than letting
// the reader believe the figures narrowed to that yard.
// Les deux registres ne nomment pas une route pareil: la carte des lieux ecrit
// LCCH et SBSH, le registre des doleances ecrit LCCH et "Sokoto Badagry", et
// le registre des chantiers ecrit "Lagos-Calabar Coastal Road" et
// "Sokoto-Badagry Super Highway". Les trois sont proposes par le menu.
//
// Ce fichier gardait sa propre table, plus courte, qui ignorait "Sokoto
// Badagry": choisir cette route laissait les graphiques du corridor
// strictement identiques a la page non filtree, pendant que la barre du haut
// annoncait la route. LCCH, lui, fonctionnait -- donc le meme controle marchait
// pour une autoroute et pas pour l autre, sans aucun signe a l ecran.
//
// La meme table existe deja, juste, dans l iframe (ROAD_ALIASES, sk-calcs.js).
// Celle-ci la reprend. Comparaison en minuscules et sans ponctuation, pour que
// les trois orthographes tombent sur le meme axe.
const AXIS_ALIASES = [
  ['LCCH', ['lcch', 'lagoscalabarcoastalroad', 'lagoscalabar']],
  ['SBS', ['sbsh', 'sbs', 'sokotobadagry', 'sokotobadagrysuperhighway']],
];
const AXIS_OF = (project) => {
  const want = String(project || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!want) return null;
  const hit = AXIS_ALIASES.find(([, names]) => names.includes(want));
  return hit ? hit[0] : null;
};
const DIGIT_OF = (section) => (String(section || '').match(/^\s*(\d+)/) || [])[1] || null;
const CORRIDOR_OF = (project, digit) => {
  const axis = AXIS_OF(project);
  return axis && digit ? axis + '-S' + digit : null;
};

// Les sections que les fichiers du corridor portent reellement.
//
// Le registre peut designer une section qui n a jamais ete echantillonnee:
// Sokoto Badagry n a qu un seul rollup utile, de chiffre 3, d ou 'SBS-S3' --
// alors que les releves ne couvrent que SBS-S1 et SBS-S2. Restreindre sur une
// section vide vidait les trois figures tout en affichant une pastille bleue
// affirmant un perimetre exact: le lecteur voyait trois cadres blancs sous un
// titre qui nommait sa route, ce qui se lit comme une panne.
//
// On ne garde donc que les sections mesurees. S il n en reste aucune, on ne
// restreint pas et la pastille le dit.
const MESUREES = ['LCCH-S1', 'LCCH-S2', 'LCCH-S3', 'LCCH-S4', 'SBS-S1', 'SBS-S2'];
const mesurees = (list) => (list || []).filter((s) => MESUREES.includes(s));

export function corridorSectionsFor(filter, sites) {
  const org = (filter && filter.org) || '';
  const site = (filter && filter.site) || '';
  const rows = Array.isArray(sites) ? sites : [];
  const partout = { sections: null, label: 'All sections', exact: true, why: null };
  if (!org && !site) return partout;

  // A whole sub-section. Le CODE porte lui-meme la route et le chiffre
  // (ROLLUP:<sigle>:<chiffre>) : on le lit d abord, parce que le menu sait
  // desormais designer une section SANS ligne de rollup au registre (une
  // section a sous-section unique, comme Sokoto-Badagry 1 et 2). Chercher la
  // ligne d abord repondait null pour elles, avec un message faux -- "does
  // not appear in the corridor files" -- alors que SBS-S1 est mesuree.
  if (site.startsWith('ROLLUP:')) {
    const code = /^ROLLUP:([^:]+):(\d+)$/.exec(site);
    const r = rows.find((x) => x.site === site);
    const digit = (code && code[2]) || (r && r.rollup_digit) || null;
    const sec = digit && CORRIDOR_OF((code && code[1]) || (r && r.rollup_project), digit);
    if (sec && MESUREES.includes(sec)) {
      return { sections: [sec], label: 'Section ' + digit, exact: true, why: null };
    }
    // La section existe au registre mais n a aucun point de mesure (Sokoto-
    // Badagry section 3) : restreindre dessus viderait les trois figures sous
    // une pastille "exacte". On montre tout, et on dit pourquoi.
    return {
      ...partout,
      exact: false,
      why: sec
        ? 'no sampling point falls in that section yet'
        : 'that section does not appear in the corridor files',
    };
  }

  // One yard: it can only answer for its section, which is wider than it.
  if (site) {
    const r = rows.find((x) => x.site === site);
    const digit = r && DIGIT_OF(r.section);
    const sec = r && CORRIDOR_OF(r.project, digit);
    if (sec && MESUREES.includes(sec)) {
      return {
        sections: [sec], exact: false, label: (r.site_name || site) + ' → section ' + digit,
        why: 'the corridor files stop at the section: a yard has no sampling points of its own',
      };
    }
    // Rattache a une section, mais aucun point de mesure dedans (les chantiers
    // de Sokoto-Badagry section 3) : le dire. L ancien message -- "is not
    // attached" -- etait faux pour eux.
    if (sec) {
      return {
        ...partout, exact: false,
        why: 'no sampling point falls in the section of ' + (r.site_name || site) + ' yet',
      };
    }
    // 43 of the 65 yards carry no project or section at all. Narrowing on a
    // guess would be worse than not narrowing.
    return {
      ...partout, exact: false,
      why: (r && r.site_name ? r.site_name : site) + ' is not attached to a project and section yet',
    };
  }

  // A whole project: every section of that axis.
  const axis = AXIS_OF(org);
  if (!axis) return { ...partout, exact: false };
  const uniq = [...new Set(rows
    .map((x) => CORRIDOR_OF(x.project || x.rollup_project, DIGIT_OF(x.section) || x.rollup_digit))
    .filter((s) => s && s.startsWith(axis + '-')))].sort();
  const gardees = mesurees(uniq);
  if (gardees.length) {
    // Une section nommee au registre mais jamais echantillonnee (Sokoto-
    // Badagry 3) est retiree du perimetre : le dire, sinon la pastille
    // "2 sections" a l air de se tromper de compte.
    const retirees = uniq.length - gardees.length;
    return {
      sections: gardees, label: org, exact: true,
      why: retirees
        ? retirees + (retirees === 1
          ? ' section of this road has no sampling point yet and is left out'
          : ' sections of this road have no sampling point yet and are left out')
        : null,
    };
  }
  // Le registre nomme des sections, mais aucune n a ete echantillonnee.
  return {
    ...partout,
    exact: false,
    why: uniq.length
      ? 'no sampling point falls in ' + (uniq.length === 1 ? 'that section' : 'those sections') + ' yet'
      : null,
  };
}

// La fenetre du tableau de bord, dite en campagnes du corridor.
//
// Les releves du corridor sont trimestriels -- "Q2 2026" -- tandis que le
// filtre raisonne en mois. On garde une campagne des qu elle CHEVAUCHE la
// fenetre: un trimestre a cheval sur la bordure a ete mesure en partie dedans,
// et le jeter donnerait une page vide pour une periode ou l on a mesure.
//
// Les lignes de reference (Baseline ...) ne sont jamais listees: la page les
// garde toujours, puisqu elles sont le point de comparaison et non une mesure
// de la periode. Les oter laisserait des depassements sans rien a quoi les
// comparer.
export function corridorPeriodsFor(from, to, labels) {
  if (!from || !to || !Array.isArray(labels) || !labels.length) return null;
  const month = (s) => {
    const m = String(s).match(/^(\d{4})-(\d{2})$/);
    return m ? +m[1] * 12 + (+m[2] - 1) : null;
  };
  const a = month(from);
  const b = month(to);
  if (a === null || b === null) return null;
  const keep = labels.filter((lab) => {
    const q = String(lab).match(/^Q([1-4])\s+(\d{4})$/);
    if (!q) return false; // Baseline et tout libelle non trimestriel
    const y = +q[2];
    const i = (+q[1] - 1) * 3;
    return y * 12 + i <= b && y * 12 + i + 2 >= a;
  });
  // Rien de date dans la fenetre: on ne restreint pas plutot que de rendre une
  // page vide. L ecart se voit alors dans les graphiques eux-memes.
  return keep.length ? keep : null;
}

export default function CorridorPanel({
  active = true, compact = false, scope = null, from = '', to = '',
}) {
  const frame = useRef(null);
  const [feed, setFeed] = useState(null);
  const [state, setState] = useState('loading'); // loading | live | error | none
  const [height, setHeight] = useState(FALLBACK_HEIGHT);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    setState((s) => (s === 'live' ? s : 'loading'));
    return api.get('/corridor')
      .then((r) => {
        if (r.status === 204 || !r.data) { setState('none'); return; }
        setFeed(r.data); setState('live');
      })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    let alive = true;
    api.get('/corridor')
      .then((r) => {
        if (!alive) return;
        // 204 : pas de corridor pour cet espace (il est propre a hitech).
        if (r.status === 204 || !r.data) { setState('none'); return; }
        setFeed(r.data); setState('live');
      })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, []);

  // Une CHAINE, pas l objet scope: le parent en fabrique un neuf a chaque
  // rendu, et comme il se redessine deux fois par seconde pour mesurer la
  // hauteur du cadre, dependre de l objet relancerait un redessin de 4 565
  // points a cette cadence. La chaine ne change que quand le filtre change.
  //
  // DECLAREE ICI, avant applyFeed, et il faut qu elle y reste: le tableau de
  // dependances de applyFeed la lit, et ce tableau est evalue pendant le
  // rendu. Plus bas, elle etait dans sa zone morte temporelle et le rendu
  // levait "Cannot access 'sectionsKey' before initialization" -- tout
  // l onglet Environment tombait sur la page d erreur.
  const sectionsKey = scope?.sections ? scope.sections.join(',') : '';

  // Meme origine, donc les donnees peuvent etre remises directement. La page
  // redessine ses trois figures a partir de ce qu elle recoit.
  const applyFeed = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win?.CORRIDOR || !feed) return;
    // Le perimetre AVANT les donnees: setScope ne redessine que s il y a deja
    // une charge, donc le poser d abord evite un premier dessin complet
    // immediatement suivi d un seul dessin restreint.
    try { win.CORRIDOR.setScope(sectionsKey ? sectionsKey.split(',') : null); }
    catch { /* page pas prete */ }
    // La periode, tiree des campagnes que porte reellement le paquet plutot
    // que d une liste ecrite ici: le jour ou une campagne s ajoute, elle est
    // prise en compte sans toucher a ce fichier.
    try {
      const labels = feed?.ratio?.dict?.period || null;
      win.CORRIDOR.setPeriods(corridorPeriodsFor(from, to, labels));
    } catch { /* page pas prete */ }
    try { win.CORRIDOR.render(feed); } catch { /* la page affiche son propre message */ }
  }, [feed, sectionsKey, from, to]);

  useEffect(() => { if (loaded) applyFeed(); }, [loaded, applyFeed]);

  // Le filtre du tableau de bord change sans que les donnees bougent: la page
  // se contente alors de redessiner ce qu elle a deja.
  useEffect(() => {
    if (!loaded) return;
    const win = frame.current?.contentWindow;
    const sections = sectionsKey ? sectionsKey.split(',') : null;
    try { win?.CORRIDOR?.setScope(sections); } catch { /* page pas prete */ }
    try {
      const labels = feed?.ratio?.dict?.period || null;
      win?.CORRIDOR?.setPeriods(corridorPeriodsFor(from, to, labels));
    } catch { /* page pas prete */ }
  }, [loaded, sectionsKey, from, to, feed]);

  // La hauteur du CONTENU, pas celle du cadre: le corps de la page porte un
  // padding bas, donc scrollHeight du documentElement est la bonne mesure et
  // ne se replie jamais sur la hauteur du cadre lui-meme.
  const measure = useCallback(() => {
    try {
      const doc = frame.current?.contentDocument;
      const h = doc?.documentElement?.scrollHeight;
      if (h > 200) setHeight((prev) => (Math.abs(prev - (h + 8)) > 2 ? h + 8 : prev));
    } catch { /* on garde la hauteur de repli */ }
  }, []);

  const onLoad = useCallback(() => {
    // Dit a la page qu elle tourne dans l application: elle retire son propre
    // titre, que le bandeau ci-dessus porte deja.
    try { frame.current?.contentDocument?.documentElement?.classList.add('in-app'); }
    catch { /* cosmetique seulement */ }
    setLoaded(true);
    applyFeed();
    measure();
  }, [applyFeed, measure]);

  // Un sondage simple plutot qu un ResizeObserver: un observateur cree dans le
  // contexte du cadre ne se declenche pas de facon fiable depuis ici, et
  // changer de parametre fait changer la hauteur des trois figures.
  //
  // Conditionne a `active`: cache, rien ne peut changer la hauteur du cadre,
  // donc il n y a rien a mesurer, et on evite deux lectures de mise en page par
  // seconde sous un onglet que personne ne regarde. Une mesure immediate au
  // retour, pour ne pas attendre le tick suivant.
  useEffect(() => {
    if (!active) return undefined;
    measure();
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, [active, measure]);

  const counts = feed ? {
    valeurs: feed.ratio?.rows?.length || 0,
    stations: feed.ratio?.dict?.station?.length || 0,
  } : null;

  // La fenetre du tableau de bord peut ne croiser AUCUNE campagne -- les
  // releves s arretent la ou ils s arretent (Q3 2026 aujourd hui). Les trois
  // figures montrent alors tout, et il faut le dire en toutes lettres : sans
  // cette ligne, le filtre de periode a simplement l air casse.
  const periodLabels = feed?.ratio?.dict?.period || null;
  const periodNote = state === 'live' && from && to
    && Array.isArray(periodLabels) && periodLabels.length
    && !corridorPeriodsFor(from, to, periodLabels)
    ? 'No corridor campaign falls between ' + from + ' and ' + to
      + ': the three figures keep showing every campaign, references included.'
    : null;

  // Pas de corridor rattache a cet espace : une ligne le dit, et rien ne se
  // charge -- surtout pas le cadre, dont la page vide semblerait en panne.
  if (state === 'none') {
    return (
      <p className="text-[13px] py-4" style={{ color: '#74777c' }}>
        No corridor monitoring is attached to this workspace.
      </p>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap justify-end">
        {/* Ce que le filtre du tableau de bord couvre ICI. Il n a pas la meme
            portee que sur le reste de la page -- les fichiers du corridor
            s arretent a la section -- et le taire laisserait croire que les
            figures se sont resserrees sur un chantier. */}
        {state === 'live' && scope?.sections && (
          <Pill tone={scope.exact ? 'navy' : 'amber'}>
            {scope.sections.length === 1 ? scope.sections[0]
              : scope.sections.length + ' sections'}
          </Pill>
        )}
        {/* Ces deux comptes couvrent TOUT le corridor, expres : ils decrivent
            le paquet recu, pas la selection. Le dire dans le libelle, sinon
            ils contredisent les figures filtrees. */}
        {state === 'live' && counts && (
          <>
            <Pill tone="navy">{counts.valeurs.toLocaleString('en-US')} comparable values across the corridor</Pill>
            <Pill tone="navy">{counts.stations.toLocaleString('en-US')} stations</Pill>
          </>
        )}
        {state === 'loading' && <Pill tone="navy">Loading&hellip;</Pill>}
        {state === 'error' && <Pill tone="red">Data unavailable</Pill>}
        <Btn tone="ghost" onClick={load} icon={ICON.chart}>Refresh</Btn>
      </div>

      {/* Pourquoi le filtre ne mord pas aussi fort qu ailleurs, en toutes
          lettres. Un lecteur qui filtre sur un chantier et voit toute une
          section doit savoir que ce n est pas une erreur. */}
      {state === 'live' && scope?.why && (
        <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: '#74777c' }}>
          {scope.label}
          {' — '}
          {scope.why}.
        </p>
      )}

      {/* La fenetre de periode sans campagne : dit ici, une fois, plutot que
          laisse a deviner devant trois figures trop pleines. */}
      {periodNote && (
        <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: '#74777c' }}>
          {periodNote}
        </p>
      )}

      {state === 'error' && (
        <div className="mt-3 rounded-lg border border-[#e3c9c5] bg-[#fdf1f0] px-4 py-3 text-[13px] text-[#7a2a22]">
          The readings could not be loaded. The figures below stay empty: they hold
          no data of their own, which is deliberate. Try again, or report it if it
          keeps happening.
        </div>
      )}

      <iframe
        ref={frame}
        title="Corridor environmental monitoring"
        src={PAGE_URL}
        onLoad={onLoad}
        scrolling="no"
        className={'w-full block bg-white mt-3' + (compact ? '' : ' rounded-xl')}
        style={{ height, border: 0 }}
      />
    </>
  );
}
