import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import { Btn, C, ICON, Pill } from '../components/ui';

// Les trois figures du suivi de corridor sont une page statique a elles
// (d3 et son petit runtime), servie depuis client/public/corridor-mon. Elle est
// montree dans un cadre pour que sa feuille de style ne deborde pas sur le
// reste de l application, et pour pouvoir la nourrir depuis l API sans la
// reecrire en React.
//
// Elle ne contient AUCUN chiffre et n en va chercher aucun. Tout ce qui vit
// sous client/public/ est servi en statique a qui connait l URL: les 14 865
// mesures passent par /api/corridor, derriere le login, et sont remises au
// cadre ici. C est la meme regle que pour le dashboard ESG, pour la meme
// raison.
//
// Le dossier s appelle corridor-mon et NON corridor-monitoring: Vercel sert
// l index.html d un dossier portant le nom de la route avant que l URL
// n atteigne le routeur de l application. Un dossier homonyme ferait servir
// cette page a la place de l application -- c est exactement ce qui etait
// arrive a /esg-dashboard.
const PAGE_URL = '/corridor-mon/index.html';

// Assez haut pour avoir l air voulu avant que la vraie hauteur soit connue, et
// hauteur de repli si la mesure echoue.
const FALLBACK_HEIGHT = 1200;

export default function CorridorMonitoring() {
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
  useEffect(() => {
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, [measure]);

  const counts = feed ? {
    valeurs: feed.ratio?.rows?.length || 0,
    stations: feed.ratio?.dict?.station?.length || 0,
    series: feed.profile?.series?.length || 0,
    sols: feed.texture?.samples?.length || 0,
  } : null;

  return (
    <div className="min-h-screen" style={{ background: C.page }}>
      <div className="px-6 pt-6 pb-2 max-w-[1400px] mx-auto">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em] text-[#1E1C10]">
              Corridor Monitoring
            </h1>
            <p className="text-[13px] text-[#6b6450] mt-1 max-w-[70ch]">
              Les mesures environnementales extraites des rapports des consultants,
              pour LCCH sections 1 a 4 et SBS sections 1 (Sokoto) et 2 (Kebbi).
              Chaque valeur reste rattachee a sa page d&rsquo;origine.
            </p>
          </div>

          <div className="flex items-center gap-2">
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
        </div>

        {state === 'error' && (
          <div className="mt-4 rounded-lg border border-[#e3c9c5] bg-[#fdf1f0] px-4 py-3 text-[13px] text-[#7a2a22]">
            Les mesures n&rsquo;ont pas pu etre chargees. Les figures ci-dessous restent
            vides : elles ne contiennent aucune donnee par elles-memes, ce qui est
            voulu. Reessayez, ou signalez-le si cela persiste.
          </div>
        )}
      </div>

      <div className="px-6 pb-10 max-w-[1400px] mx-auto">
        <iframe
          ref={frame}
          title="Suivi environnemental du corridor"
          src={PAGE_URL}
          onLoad={onLoad}
          scrolling="no"
          className="w-full block rounded-xl bg-white"
          style={{ height, border: 0 }}
        />
      </div>
    </div>
  );
}
