import { useCallback, useEffect, useRef, useState } from 'react';
import { Page, PageHeader, Card, Note, Btn, C, ICON } from '../components/ui';

// The dashboard itself is a self-contained static page (d3 + its own small
// runtime) served from client/public/esg-dashboard. It is shown in a frame so
// its 34kB of stylesheet cannot leak into the rest of the app, and so it can
// later be fed by the API without being rewritten as React.
//
// NOTE for whoever wires the real data: everything under /esg-dashboard is a
// STATIC file, served to anyone who knows the URL -- the owner-only check below
// hides the page, it does not protect the files. That is fine while the figures
// are invented. Real figures must NOT be baked into data/sample-data.js; fetch
// them here from an authenticated endpoint and hand them to the frame
// (`frame.contentWindow.postMessage({ SK_DATA }, origin)`, then `dash.start()`),
// so the data stays behind the login even though the page does not.
const DASH_URL = '/esg-dashboard/index.html';

// Tall enough to look deliberate before the real height is known, and the
// fallback if measuring the frame ever fails.
const FALLBACK_HEIGHT = 900;

export default function GlobalDashboard() {
  const frame = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(FALLBACK_HEIGHT);

  // The frame is same-origin, so its height can simply be read and followed.
  // One page scrolls instead of a frame scrolling inside a scrolling page,
  // and switching dashboard tabs resizes it rather than clipping it.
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

  const onLoad = useCallback(() => { setLoaded(true); measure(); }, [measure]);

  // A plain poll rather than a ResizeObserver: an observer created in the
  // frame's own realm never fired here (not even its first callback) while the
  // body was demonstrably growing, so switching a dashboard tab would have left
  // the frame the wrong height. Reading one scrollHeight twice a second costs
  // nothing and cannot be throttled out of existence.
  useEffect(() => {
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, [measure]);

  return (
    <Page wide>
      <PageHeader title="Global ESG Dashboard"
        subtitle="Company-wide operational ESG across every organisation and site — safety, health, environment, workforce and communities">
        <Btn icon={ICON.chart} onClick={() => {
          // Reload the frame rather than the whole app
          if (frame.current) frame.current.src = DASH_URL;
          setLoaded(false);
          setHeight(FALLBACK_HEIGHT);
        }}>
          Refresh
        </Btn>
        <Btn tone="primary" icon={ICON.map} onClick={() => window.open(DASH_URL, '_blank', 'noopener')}>
          Open full screen
        </Btn>
      </PageHeader>

      {/* This matters: the dashboard ships with invented figures. Until it is
          wired to the real tables nothing on it is evidence of anything, and
          this notice sits in the app rather than inside the frame so it cannot
          be lost when the frame is scrolled or opened on its own. */}
      <Note tone="amber" title="Sample data — not real figures">
        Every number below is invented, to show how the dashboard works. It is not
        reporting on LCCH, Sokoto-Badagry or TransSahara yet, and nothing here should
        be shown to a lender or quoted in a report.
      </Note>

      <Card className="relative">
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-[13px]"
            style={{ color: C.muted, background: C.white }}>
            Loading the dashboard…
          </div>
        )}
        <iframe
          ref={frame}
          title="Skykapital Operational ESG Dashboard"
          src={DASH_URL}
          onLoad={onLoad}
          scrolling="no"
          className="w-full block"
          style={{ height, border: 0 }}
        />
      </Card>
    </Page>
  );
}
