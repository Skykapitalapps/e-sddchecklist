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

export default function CorridorPanel({ active = true, compact = false }) {
  const frame = useRef(null);
  const [feed, setFeed] = useState(null);
  const [state, setState] = useState('loading'); // loading | live | error
  const [height, setHeight] = useState(FALLBACK_HEIGHT);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    setState((s) => (s === 'live' ? s : 'loading'));
    return api.get('/corridor')
      .then((r) => { setFeed(r.data); setState('live'); })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    let alive = true;
    api.get('/corridor')
      .then((r) => { if (alive) { setFeed(r.data); setState('live'); } })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, []);

  // Meme origine, donc les donnees peuvent etre remises directement. La page
  // redessine ses trois figures a partir de ce qu elle recoit.
  const applyFeed = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win?.CORRIDOR || !feed) return;
    try { win.CORRIDOR.render(feed); } catch { /* la page affiche son propre message */ }
  }, [feed]);

  useEffect(() => { if (loaded) applyFeed(); }, [loaded, applyFeed]);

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

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap justify-end">
        {state === 'live' && counts && (
          <>
            <Pill tone="navy">{counts.valeurs.toLocaleString('fr-FR')} valeurs comparables</Pill>
            <Pill tone="navy">{counts.stations.toLocaleString('fr-FR')} stations</Pill>
          </>
        )}
        {state === 'loading' && <Pill tone="navy">Chargement&hellip;</Pill>}
        {state === 'error' && <Pill tone="red">Donnees indisponibles</Pill>}
        <Btn tone="ghost" onClick={load} icon={ICON.chart}>Actualiser</Btn>
      </div>

      {state === 'error' && (
        <div className="mt-3 rounded-lg border border-[#e3c9c5] bg-[#fdf1f0] px-4 py-3 text-[13px] text-[#7a2a22]">
          Les mesures n&rsquo;ont pas pu etre chargees. Les figures ci-dessous restent
          vides : elles ne contiennent aucune donnee par elles-memes, ce qui est
          voulu. Reessayez, ou signalez-le si cela persiste.
        </div>
      )}

      <iframe
        ref={frame}
        title="Suivi environnemental du corridor"
        src={PAGE_URL}
        onLoad={onLoad}
        scrolling="no"
        className={'w-full block bg-white mt-3' + (compact ? '' : ' rounded-xl')}
        style={{ height, border: 0 }}
      />
    </>
  );
}
