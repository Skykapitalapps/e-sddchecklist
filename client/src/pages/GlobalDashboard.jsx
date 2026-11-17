import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';
import { Page, PageHeader, Card, Note, Btn, C, ICON } from '../components/ui';

// The dashboard itself is a self-contained static page (d3 + its own small
// runtime) served from client/public/esg-dashboard. It is shown in a frame so
// its 34kB of stylesheet cannot leak into the rest of the app, and so it can
// be fed from the API without being rewritten as React.
//
// The page ships with invented sample data for all seven of its datasets. The
// one dataset this app actually owns -- community grievances -- is replaced
// here with the real register, fetched from an authenticated endpoint and
// handed to the frame. That matters for more than tidiness: everything under
// /esg-dashboard is a STATIC file served to anyone who knows the URL, so real
// figures must never be written into data/sample-data.js. They travel through
// the API, behind the login, even though the page itself does not.
const DASH_URL = '/esg-dashboard/index.html';

// Tall enough to look deliberate before the real height is known, and the
// fallback if measuring the frame ever fails.
const FALLBACK_HEIGHT = 900;

export default function GlobalDashboard() {
  const frame = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(FALLBACK_HEIGHT);

  // 'loading' -> 'live' (real grievances) or 'sample' (the fetch failed, the
  // page is showing what it shipped with).
  const [feed, setFeed] = useState(null);
  const [feedState, setFeedState] = useState('loading');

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
    // Open, overdue and escalated are counted against erp_sites[0].as_of --
    // the sample snapshot date. Left alone, today's grievances would be judged
    // against a date that is not today.
    (win.SK_DATA.erp_sites || []).forEach(s => { s.as_of = feed.as_of; });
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
      const kids = root ? [...root.children].filter(el => el.tagName !== 'SCRIPT') : [];
      if (!kids.length) return;
      const top = root.getBoundingClientRect().top;
      const h = Math.ceil(Math.max(...kids.map(el => el.getBoundingClientRect().bottom - top)));
      // Only on a real change, so a one-pixel wobble cannot loop
      if (h > 200) setHeight(prev => (Math.abs(prev - (h + 8)) > 2 ? h + 8 : prev));
    } catch { /* keep the fallback height */ }
  }, []);

  const onLoad = useCallback(() => { setLoaded(true); applyFeed(); measure(); }, [applyFeed, measure]);

  // A plain poll rather than a ResizeObserver: an observer created in the
  // frame's realm never fired here (not even its first callback) while the
  // body was demonstrably growing, so switching a dashboard tab would have left
  // the frame the wrong height. Reading one scrollHeight twice a second costs
  // nothing and cannot be throttled out of existence.
  useEffect(() => {
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, [measure]);

  function reload() {
    if (frame.current) frame.current.src = DASH_URL;
    setLoaded(false);
    setHeight(FALLBACK_HEIGHT);
  }

  const live = feedState === 'live';
  const count = feed?.dd_grievances?.length || 0;

  return (
    <Page wide>
      <PageHeader title="Global ESG Dashboard"
        subtitle="Company-wide operational ESG across every organisation and site — safety, health, environment, workforce and communities">
        <Btn icon={ICON.chart} onClick={reload}>Refresh</Btn>
        <Btn tone="primary" icon={ICON.map} onClick={() => window.open(DASH_URL, '_blank', 'noopener')}>
          Open full screen
        </Btn>
      </PageHeader>

      {/* Which figures are real and which are not, in the app rather than
          inside the frame where scrolling could hide it. */}
      {live ? (
        <Note tone="amber" title="Communities is real — every other tab is sample data">
          The Communities tab is reporting {count} grievance{count !== 1 ? 's' : ''} from this
          tracker, as at {feed.as_of}
          {feed.dropped_without_date > 0 &&
            `, leaving out ${feed.dropped_without_date} with no date of receipt`}.
          Safety, Health, Environment and Workforce still show the invented figures the
          dashboard shipped with — they come from the ERP, which is not connected yet.
        </Note>
      ) : (
        <Note tone={feedState === 'loading' ? 'blue' : 'red'}
          title={feedState === 'loading' ? 'Loading the real grievance figures…' : 'Sample data — not real figures'}>
          {feedState === 'loading'
            ? 'The dashboard opens once the grievance register has been read.'
            : 'The grievance register could not be read, so every number below is the invented sample the dashboard ships with. Nothing here should be shown to a lender or quoted in a report.'}
        </Note>
      )}

      <Card className="relative">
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
      </Card>
    </Page>
  );
}
