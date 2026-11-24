import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import { Btn, C, ICON } from '../components/ui';
import ExternalGrievances from './grv/ExternalGrievances';
import PlacesMap from './PlacesMap';
import { buildPrintMap } from './printMap';

// The dashboard itself is a self-contained static page (d3 + its own small
// runtime) served from client/public/esg-dash. It is shown in a frame so
// its 34kB of stylesheet cannot leak into the rest of the app, and so it can
// be fed from the API without being rewritten as React.
//
// The page ships with invented sample data for all seven of its datasets. The
// one dataset this app actually owns -- community grievances -- is replaced
// here with the real register, fetched from an authenticated endpoint and
// handed to the frame. That matters for more than tidiness: everything under
// /esg-dash is a STATIC file served to anyone who knows the URL, so real
// figures must never be written into data/sample-data.js. They travel through
// the API, behind the login, even though the page itself does not.
// The folder is NOT called esg-dashboard, and must not be: that is this page's
// own route, and Vercel serves a matching folder's index.html before it reaches
// the app's router. Visiting /esg-dashboard then returned this file instead of
// the app, and with no trailing slash its relative "css/sk.css" resolved to
// /css/sk.css -- which the SPA rewrite answered with HTML, so the browser
// refused it as a stylesheet and the page rendered with no CSS at all.
const DASH_URL = '/esg-dash/index.html';

// Tall enough to look deliberate before the real height is known, and the
// fallback if measuring the frame ever fails.
const FALLBACK_HEIGHT = 900;

// The dashboard's own Communities panel. Its tab stays where it is; what the
// tab opens is the Grievance Tracker itself.
const COMMUNITIES = 'esg-communities';
// The Overview panel. The map of places is rendered here, below the frame, so
// it appears as the last section of the Overview rather than as a tab of its
// own. It cannot go inside the frame: the frame is a static page with no API
// access, and the map needs both the register and MapLibre.
//
// Below rather than above, because anything this component puts above the frame
// would sit above the dashboard's own header and tab strip, which are inside it.
const OVERVIEW = 'esg-overview';

export default function GlobalDashboard({ user }) {
  // ESG Global accounts get this dashboard and nothing else, read-only. The
  // Communities tab normally cuts the frame off under its tab strip and renders
  // the Grievance Tracker in its place -- a whole grievance management screen,
  // which is more than this role is for. For them the frame keeps its own
  // Communities panel instead: the same figures as cards and charts, with
  // nothing to click into and no register to edit.
  const readerOnly = user?.role === 'esg_global';

  const frame = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(FALLBACK_HEIGHT);
  const [tab, setTab] = useState('');
  // What the frame's own filter means for the grievance register, as the JSON
  // string the frame published. A string so that re-reading it twice a second
  // cannot churn an object identity through the tracker below.
  const [grvScope, setGrvScope] = useState('');
  // The frame's own org/site filter, and what one selected place can report --
  // both as the JSON strings the frame published, for the same reason as
  // grvScope: re-reading them twice a second must not churn a new object
  // identity through the map below.
  const [frameFilter, setFrameFilter] = useState('');
  const [yardSnap, setYardSnap] = useState('');
  // The geography, fetched once here rather than inside the map. Two consumers
  // need it: the map on screen, and the print-only map injected into the frame
  // for the PDF -- and the second has to exist whichever tab is open, because
  // the export opens all of them.
  const [places, setPlaces] = useState(null);
  const [placesState, setPlacesState] = useState('loading');

  // 'loading' -> 'live' (real grievances) or 'sample' (the fetch failed, the
  // page is showing what it shipped with).
  const [feed, setFeed] = useState(null);
  const [feedState, setFeedState] = useState('loading');

  // Read straight from the register every time. Nothing is cached, copied or
  // imported, so a grievance recorded a minute ago is in these figures as soon
  // as the page is opened or Refresh is pressed.
  const load = useCallback(() => {
    setFeedState(s => (s === 'live' ? s : 'loading'));
    return api.get('/esg-dashboard')
      .then(r => { setFeed(r.data); setFeedState('live'); })
      .catch(() => setFeedState('sample'));
  }, []);

  useEffect(() => {
    let alive = true;
    api.get('/esg-dashboard')
      .then(r => { if (alive) { setFeed(r.data); setFeedState('live'); } })
      .catch(() => { if (alive) setFeedState('sample'); });
    return () => { alive = false; };
  }, []);

  // Push the real register into the frame. Same origin, so the data can be
  // handed over directly; `setParams` then clears the cached calculations and
  // redraws every chart from it.
  const applyFeed = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win?.SK_DATA || !feed) return;
    win.SK_DATA.dd_grievances = feed.dd_grievances;
    win.SK_DATA.dd_sites = feed.dd_sites;
    // The two registers this app actually owns. The Overview is built from
    // these, which is why it has something real to show while the ERP is not
    // connected.
    win.SK_DATA.dd_asof = feed.dd_asof || [{ as_of: feed.as_of }];
    win.SK_DATA.dd_obligations = feed.dd_obligations || [];
    win.SK_DATA.dd_registers = feed.dd_registers || [];
    win.SK_DATA.dd_ps_overdue = feed.dd_ps_overdue || [];
    // Occupational health per yard, October 2026, from the two ERP reports.
    win.SK_DATA.ohs_month = feed.ohs_month || [];
    win.SK_DATA.ohs_totals = feed.ohs_totals || [];
    win.SK_DATA.ohs_departments = feed.ohs_departments || [];
    win.SK_DATA.ohs_conditions = feed.ohs_conditions || [];
    // The monthly workforce snapshot, typed in from the ERP's HR dashboard.
    // One block per month, so the Workforce tab stands up without the ERP.
    win.SK_DATA.hr_month = feed.hr_month || [];
    win.SK_DATA.hr_divisions = feed.hr_divisions || [];
    win.SK_DATA.hr_sites = feed.hr_sites || [];
    win.SK_DATA.hr_departments = feed.hr_departments || [];
    win.SK_DATA.hr_roles = feed.hr_roles || [];
    win.SK_DATA.hr_employment = feed.hr_employment || [];
    win.SK_DATA.hr_gender = feed.hr_gender || [];
    win.SK_DATA.hr_nationality = feed.hr_nationality || [];
    // The weekly HSE reports by month: safety, and the resource half of
    // environment.
    win.SK_DATA.hse_month = feed.hse_month || [];
    // Hitech's real yards become the site register, replacing the demo sites.
    win.SK_DATA.erp_sites = feed.erp_sites;
    // And with them gone, so are the figures that were attached to them. The
    // ERP is not connected, so Safety, Health and Workforce have nothing to
    // report; invented numbers sitting under a real yard's name is the one
    // outcome here that could actually mislead someone.
    win.SK_DATA.erp_site_month = [];
    win.SK_DATA.erp_workforce = [];
    win.SK_DATA.erp_worker_grievances = [];
    // The real environmental readings, replacing the sample campaign. Every
    // row carries is_baseline, and the baseline rows have no campaign_date, so
    // Sokoto's own groundwater chemistry cannot be counted as this period's
    // construction exceedances.
    win.SK_DATA.dd_env_monitoring = feed.dd_env_monitoring || [];
    // targets_factors is left alone: the 80% closure target and the emission
    // factors are constants from the KPI catalogue, not invented measurements.
    try { win.dash?.setParams({}); } catch { /* the page will still show its own data */ }
  }, [feed]);

  // Measuring the frame's own document does not work: its html, body and
  // #dash-root all carry a min-height of 100vh, which inside a frame means
  // "the frame's height". Read any of them and the measurement is whatever we
  // last set, so the frame ratchets taller every tick and never shrinks back.
  // The height of the CONTENT -- how far the children of #dash-root actually
  // reach -- is the one figure that does not depend on the frame.
  const measure = useCallback(() => {
    try {
      const doc = frame.current?.contentDocument;
      const root = doc?.getElementById('dash-root') || doc?.body;
      if (!root) return;
      // While the PDF export is running the dashboard opens every tab at once,
      // which makes it several times taller for a second or two. Resizing the
      // frame around that would stretch the whole app and then snap it back.
      if (doc.documentElement.classList.contains('sk-printing')) return;
      const top = root.getBoundingClientRect().top;

      // Which of the dashboard's own tabs is open. Read rather than wired to a
      // click handler, so it is right however the tab was reached -- mouse,
      // keyboard, or the #esg-communities link.
      const open = doc.querySelector('.sk-tab[aria-selected="true"]');
      const panel = open?.getAttribute('aria-controls') || '';
      setTab(prev => (prev === panel ? prev : panel));

      // The Grievance Tracker is rendered by this component, not by the frame,
      // so it has to be told what the frame is filtered to or it filters
      // independently of everything above it.
      try {
        const scope = frame.current?.contentWindow?.SK?.grievanceScope?.();
        if (scope) {
          const next = JSON.stringify(scope);
          setGrvScope(prev => (prev === next ? prev : next));
        }
      } catch { /* the frame may not have finished loading */ }

      // The same for the map: it is rendered here, so it has to be told what
      // the frame is filtered to. The snapshot runs several calcs, so it is
      // only read while the Places tab is actually open.
      try {
        const win = frame.current?.contentWindow;
        const p = win?.dash?.params?.();
        if (p) {
          const next = JSON.stringify({ org: p.org || '', site: p.site || '' });
          setFrameFilter(prev => (prev === next ? prev : next));
        }
        if (panel === OVERVIEW && win?.SK?.yardSnapshot) {
          const next = JSON.stringify(win.SK.yardSnapshot());
          setYardSnap(prev => (prev === next ? prev : next));
        }
      } catch { /* the frame may not have finished loading */ }

      // On Communities the frame is cut just under its tab strip and the
      // Grievance Tracker is rendered in its place, so the tracker IS that
      // tab's content rather than a second thing below the dashboard. Not for a
      // reader account: there is no tracker to put there, so the frame must keep
      // its full height and show its own Communities panel.
      if (panel === COMMUNITIES && !readerOnly) {
        const bar = doc.querySelector('.sk-tabs');
        if (bar) {
          const h = Math.ceil(bar.getBoundingClientRect().bottom - top) + 2;
          if (h > 80) setHeight(prev => (Math.abs(prev - h) > 2 ? h : prev));
          return;
        }
      }

      const kids = [...root.children].filter(el => el.tagName !== 'SCRIPT');
      if (!kids.length) return;
      const h = Math.ceil(Math.max(...kids.map(el => el.getBoundingClientRect().bottom - top)));
      // Only on a real change, so a one-pixel wobble cannot loop
      if (h > 200) setHeight(prev => (Math.abs(prev - (h + 8)) > 2 ? h + 8 : prev));
    } catch { /* keep the fallback height */ }
  }, [readerOnly]);

  // The map section that only exists on paper. Injected into the frame's own
  // Overview panel, because the PDF export prints the frame's panels in place --
  // so a print-only block inside one of them needs no export code at all. It is
  // left in place whichever tab is open, since the export opens all of them.
  //
  // The live MapLibre map cannot go into the PDF: the export prints the frame,
  // the canvas is in the app outside it, and the satellite tiles are
  // cross-origin so reading the pixels back would taint the canvas and throw.
  // printMap.js redraws the same geometry as vector SVG with a real link over
  // each pin, which is what Chrome turns into a PDF link annotation.
  //
  // DECLARED BEFORE onLoad ON PURPOSE. onLoad lists it as a dependency, and a
  // const referenced from above its own declaration is a temporal dead zone
  // error -- which does not fail the build, it throws on the first render and
  // takes the whole page down. That is exactly what shipped in e4eec5e.
  const injectPrintMap = useCallback((payload) => {
    try {
      const doc = frame.current?.contentDocument;
      const panel = doc?.getElementById('esg-overview');
      if (!panel || !payload) return;
      const html = buildPrintMap(payload, window.location.origin);
      if (!html) return;
      const old = panel.querySelector('.sk-printmap');
      if (old) old.remove();
      const holder = doc.createElement('div');
      holder.innerHTML = html;
      const node = holder.firstElementChild;
      if (node) panel.appendChild(node);
    } catch { /* the frame may not have finished loading */ }
  }, []);

  const onLoad = useCallback(() => {
    // Tells the dashboard it is running inside the app, so it drops its own
    // title bar -- the page above already carries one -- and stops boxing
    // itself inside a narrower column than the window.
    try { frame.current?.contentDocument?.documentElement?.classList.add('in-app'); } catch { /* cosmetic only */ }
    setLoaded(true); applyFeed();

    // A link into one place: ?site=KATAMI-YARD&org=Hitech%20Construction. This
    // is what every pin in the exported PDF points at, so arriving here has to
    // land on that selection rather than the company view. Applied after
    // applyFeed, because setParams recomputes against whatever data is loaded.
    try {
      const q = new URLSearchParams(window.location.search);
      const site = q.get('site');
      if (site) {
        frame.current?.contentWindow?.dash?.setParams({ org: q.get('org') || null, site });
      }
    } catch { /* a malformed query string just means no preselection */ }

    // The frame is new, so whatever was injected into the old one is gone.
    injectPrintMap(places);
    measure();
  }, [applyFeed, measure, injectPrintMap, places]);

  // A plain poll rather than a ResizeObserver: an observer created in the
  // frame's realm never fired here (not even its first callback) while the
  // body was demonstrably growing, so switching a dashboard tab would have left
  // the frame the wrong height. Reading one scrollHeight twice a second costs
  // nothing and cannot be throttled out of existence.
  useEffect(() => {
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, [measure]);

  // The geography. Read once, used by the map and by the print-only map.
  useEffect(() => {
    let alive = true;
    api.get('/esg-dashboard/places')
      .then(r => { if (alive) { setPlaces(r.data); setPlacesState('ok'); } })
      .catch(() => { if (alive) setPlacesState('error'); });
    return () => { alive = false; };
  }, []);

  // Inject whenever either side becomes ready -- the fetch and the frame load
  // race, and whichever lands second is the one that has to do the work.
  useEffect(() => {
    if (places && loaded) injectPrintMap(places);
  }, [places, loaded, injectPrintMap]);

  // Refresh re-reads the register as well as redrawing the frame. It used to
  // only reload the frame, which re-applied the figures already in hand -- so
  // a grievance recorded while the page was open stayed invisible until a full
  // page reload.
  // Clicking the map drives the dashboard's own global filter, so every tab
  // follows -- HSE, Environment, Workforce and the Grievance Tracker alike.
  // dash.setParams clears the calc cache synchronously, so the snapshot read on
  // the next poll is already the new selection's.
  //
  // The selection is written to this page's URL too, so the address bar always
  // links to what is on screen. That is what the PDF's pin links point at, and
  // what someone can paste to a colleague.
  const selectPlace = useCallback((org, site) => {
    try { frame.current?.contentWindow?.dash?.setParams({ org: org || null, site: site || null }); }
    catch { /* the frame may not have finished loading */ }
    try {
      const u = new URL(window.location.href);
      if (site) { u.searchParams.set('site', site); u.searchParams.set('org', org || ''); }
      else { u.searchParams.delete('site'); u.searchParams.delete('org'); }
      window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch { /* a URL the browser will not rewrite is not worth failing over */ }
  }, []);
  const clearPlace = useCallback(() => {
    try { frame.current?.contentWindow?.dash?.setParams({ org: null, site: null }); }
    catch { /* the frame may not have finished loading */ }
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete('site');
      u.searchParams.delete('org');
      window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch { /* as above */ }
  }, []);

  function reload() {
    setLoaded(false);
    setHeight(FALLBACK_HEIGHT);
    load().then(() => { if (frame.current) frame.current.src = DASH_URL; });
  }

  const live = feedState === 'live';
  const count = feed?.dd_grievances?.length || 0;

  // Not <Page>: this screen is the dashboard, so it runs the full width of the
  // window with one set of gutters instead of a card inside a centred column
  // inside a page -- three frames around the same content.
  const GUTTER = 'px-4 sm:px-6 lg:px-8';

  return (
    <div className="min-h-screen" style={{ background: C.page }}>
      <div className={`${GUTTER} pt-5 pb-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          {/* Whose figures these are. The app is Skykapital's; the company
              being reported on is Hitech. */}
          <img src="/hitech-logo.png" alt="Hitech" width="42" height="42"
            className="flex-shrink-0 rounded-lg object-contain"
            style={{ border: `1px solid ${C.line}`, background: '#fff' }} />
          <div className="min-w-0">
            <h1 className="font-bold text-[22px] leading-tight" style={{ color: C.navy }}>Hitech Global ESG Dashboard</h1>
            <p className="text-[12px] font-medium mt-0.5" style={{ color: C.muted }}>
              Company-wide operational ESG — safety, health, environment, workforce and grievances
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Which figures are real, said in one line beside the title rather
              than in a banner across the page. */}
          {live && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
              title={`${count} grievances from this tracker, as at ${feed.as_of}. `
                + `Sites: all ${feed.erp_sites?.length} Hitech sites`
                + (feed.sites_complete === false
                  ? ` (about ${Math.max(0, (feed.sites_estimated_total || 0) - (feed.erp_sites?.length || 0))} more were cut off the recording)`
                  : '')
                + '. Health and Workforce are typed in monthly from the ERP\'s own reports. '
                + 'Safety and Environment stay empty until the ERP itself is connected.'}
              style={{ background: '#ecfdf5', color: '#10b981', border: '1px solid #a7f3d0' }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#10b981' }} />
              Grievances live · Health &amp; Workforce monthly · ERP not connected
            </span>
          )}
          {feedState === 'sample' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
              style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca' }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#ef4444' }} />
              Sample data — the register could not be read
            </span>
          )}
          <Btn icon={ICON.chart} onClick={reload}>Refresh</Btn>
          <Btn tone="primary" icon={ICON.map} onClick={() => window.open(DASH_URL, '_blank', 'noopener')}>
            Open full screen
          </Btn>
        </div>
      </div>

      {/* Where the work is, ABOVE the dashboard rather than under it.
          It cannot go inside the Overview panel between the scope note and the
          pillar cards, which is where it belongs: that panel is inside the
          frame, and the frame is a static page with neither API access nor
          MapLibre. Rendering it here puts it above the figure cards, which is
          what it is for -- you pick a place, then read the figures for it. The
          frame's own filter strip stays with the figures it filters.
          Only on the Overview: on the other tabs the figures are the subject
          and a map above them would just push them off the screen. */}
      {tab === OVERVIEW && (() => {
        const f = frameFilter ? JSON.parse(frameFilter) : { org: '', site: '' };
        return (
          <div className={`${GUTTER} pt-1 pb-5`}>
            <div className="mb-3">
              <h2 className="text-[15px] font-bold" style={{ color: C.navy }}>Where the work is</h2>
              <p className="text-[12px] mt-0.5" style={{ color: C.muted }}>
                The two alignments as surveyed, and the yards that report against them. Click a yard or a
                road to filter every figure below.
              </p>
            </div>
            <PlacesMap
              filterOrg={f.org}
              filterSite={f.site}
              snapshot={yardSnap}
              onSelect={selectPlace}
              onClear={clearPlace}
              data={places}
              state={placesState}
            />
          </div>
        );
      })()}

      {/* Edge to edge, with a hairline above and below instead of a card. */}
      <div className="relative" style={{ background: C.white, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-[13px]"
            style={{ color: C.muted, background: C.white }}>
            Loading the dashboard…
          </div>
        )}
        {/* Held back until the fetch settles, so the sample figures are never
            on screen even for a moment when the real ones are available. */}
        <iframe
          ref={frame}
          title="Skykapital Operational ESG Dashboard"
          src={feedState === 'loading' ? undefined : DASH_URL}
          onLoad={onLoad}
          scrolling="no"
          className="w-full block"
          style={{ height, border: 0 }}
        />
      </div>

      {/* The External Grievances tab's content: the Grievance Tracker itself --
          the same header, KPI cards and Dashboard / All / Open / Closed tabs,
          because it is literally the same component as the Grievances page
          rather than a copy of it. */}
      {tab === COMMUNITIES && !readerOnly && (() => {
        // Primitives, not an object: the tracker reloads on its filter
        // changing, and a new object every poll would reload it twice a second.
        const sc = grvScope ? JSON.parse(grvScope) : null;
        return (
          <div className={`${GUTTER} pt-4 pb-8`}>
            <ExternalGrievances
              user={user}
              embedded
              scopeActive={!!sc && sc.filtered}
              scopeReaches={!!sc && sc.reaches}
              scopeProject={sc ? sc.project : null}
              scopeSections={sc ? sc.sections.join('|') : ''}
            />
          </div>
        );
      })()}

    </div>
  );
}
