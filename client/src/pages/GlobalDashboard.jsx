import { useRef, useState } from 'react';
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

export default function GlobalDashboard() {
  const frame = useRef(null);
  const [loaded, setLoaded] = useState(false);

  return (
    <Page wide>
      <PageHeader title="Global ESG Dashboard"
        subtitle="Company-wide operational ESG across every organisation and site — safety, health, environment, workforce and communities">
        <Btn icon={ICON.chart} onClick={() => {
          // Reload the frame rather than the whole app
          if (frame.current) frame.current.src = DASH_URL;
          setLoaded(false);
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
          onLoad={() => setLoaded(true)}
          className="w-full block"
          style={{ height: 'calc(100vh - 290px)', minHeight: 620, border: 0 }}
        />
      </Card>
    </Page>
  );
}
