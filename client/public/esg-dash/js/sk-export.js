/* Operational ESG dashboard: PDF export.
 *
 * The browser's own print engine does the work. It keeps the text as text and
 * the charts as vectors — the SVGs already carry a viewBox, so they reflow to
 * the page width instead of being screenshotted — and it gives the reader
 * "Save as PDF" without this page shipping a PDF library.
 *
 * Three things make it more than a call to window.print():
 *
 *  1. A drawing inside a hidden panel is NEVER run (the runtime skips anything
 *     under [hidden]). Printing without opening every tab first gives a
 *     document of empty cards. So the export opens them all, redraws, waits
 *     for layout, and only then prints.
 *  2. A PDF outlives the screen it was taken from. A filtered dashboard
 *     printed without saying so is a document that quietly claims to be the
 *     whole company, so the cover states the organisation, the site, the
 *     period and the as-of date, every section page repeats them, and the
 *     contents page marks which sections have no figures and why.
 *  3. It goes to lenders. So it is laid out as a report — cover, contents,
 *     numbered sections, a running header carrying the client's mark — rather
 *     than as a screenshot of a web page.
 */
(function () {
  const SK = window.SK;
  const root = () => document.getElementById('dash-root');
  const PANEL_ORDER = ['esg-overview', 'esg-safety', 'esg-health', 'esg-environment', 'esg-workforce', 'esg-communities'];
  const CLIENT = 'Hitech Construction';
  const LOGO = 'hitech-logo.png';

  const dataOf = (id) => {
    try {
      const res = dash.data(id);
      return res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    } catch (e) { return []; }
  };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };

  const logo = (cls) => {
    const img = document.createElement('img');
    img.src = LOGO;
    img.alt = CLIENT;
    if (cls) img.className = cls;
    return img;
  };

  // The label a filter actually shows, not the code behind it: "All sites" has
  // to read as "All sites" on the cover, not as an empty string.
  const selLabel = (id, fallback) => {
    const sel = document.querySelector('#' + id + ' select');
    if (!sel || sel.selectedIndex < 0) return fallback;
    const opt = sel.options[sel.selectedIndex];
    const text = opt ? opt.textContent.trim() : '';
    return text || fallback;
  };

  const tabTitle = (panelId) => {
    const btn = document.getElementById('tab-' + panelId);
    if (!btn) return panelId;
    const copy = btn.cloneNode(true);
    copy.querySelectorAll('.sk-badge, svg').forEach((n) => n.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const context = () => {
    const windows = dataOf('period');
    const cur = windows.find((w) => w.window === 'current') || {};
    const seg = document.querySelector('#sk-f-period .sk-seg-btn.is-on, #sk-f-period .sk-seg-btn[aria-pressed="true"]');
    const org = selLabel('sk-f-org', 'All organisations');
    const site = selLabel('sk-f-site', 'All sites');
    return {
      org,
      site,
      period: [seg ? seg.textContent.trim() : null, cur.label].filter(Boolean).join(' · ') || '—',
      comparedWith: (windows.find((w) => w.window === 'previous') || {}).label || null,
      asOf: (dataOf('scope')[0] || {}).as_of || null,
      filtered: site !== 'All sites' || org !== 'All organisations',
    };
  };

  // Which sections carry no figures. A reader who finds three empty pages
  // should not have to guess whether the contractor reported nothing or the
  // source was never connected.
  const sectionStatus = () => {
    const flags = dataOf('tab_flags');
    return PANEL_ORDER.map((id, i) => {
      const flag = flags.find((f) => 'esg-' + f.tab === id);
      const empty = !!flag && flag.badge === 'empty';
      // Out of scope and not connected are different facts. Saying the first
      // with the words of the second would have a lender chasing a system
      // integration that is not the problem.
      const outOfScope = !!flag && flag.scope === 'out';
      return { id, n: i + 1, title: tabTitle(id), empty, outOfScope: empty && outOfScope };
    });
  };

  const buildCover = (ctx, sections) => {
    const cover = el('section', 'sk-cover sk-printonly');

    const head = el('div', 'sk-cover-head');
    head.append(logo('sk-cover-logo'));
    const titles = el('div');
    titles.append(el('p', 'sk-cover-kicker', 'Skykapital · Operational ESG Dashboard'));
    titles.append(el('h1', 'sk-cover-title', CLIENT));
    titles.append(el('p', 'sk-cover-sub', 'Reported against IFC Performance Standards'));
    head.append(titles);
    cover.append(head);

    const cols = el('div', 'sk-cover-cols');

    // Left: exactly what this document covers.
    const scope = el('div', 'sk-cover-col');
    scope.append(el('h2', 'sk-cover-h', 'Reporting scope'));
    const meta = el('dl', 'sk-cover-meta');
    const pair = (k, v) => {
      if (!v) return;
      const row = el('div');
      row.append(el('dt', null, k), el('dd', null, v));
      meta.append(row);
    };
    pair('Organisation', ctx.org);
    pair('Site', ctx.site);
    pair('Period', ctx.period);
    pair('Compared with', ctx.comparedWith);
    pair('Open items as at', ctx.asOf ? SK.format(ctx.asOf, 'date') : null);
    pair('Exported', new Date().toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }));
    scope.append(meta);
    cols.append(scope);

    // Right: what is in the document, and what is missing from it.
    const toc = el('div', 'sk-cover-col');
    toc.append(el('h2', 'sk-cover-h', 'Contents'));
    const list = el('ol', 'sk-toc');
    sections.forEach((s) => {
      const li = el('li');
      li.append(el('span', 'sk-toc-n', String(s.n)));
      li.append(el('span', 'sk-toc-t', s.title));
      if (s.empty) li.append(el('span', 'sk-toc-flag', s.outOfScope ? 'Not for this filter' : 'No data'));
      list.append(li);
    });
    toc.append(list);
    cols.append(toc);
    cover.append(cols);

    const notes = el('div', 'sk-cover-notes');

    const scoped = sections.filter((s) => s.outOfScope).map((s) => s.title);
    if (scoped.length) {
      const phrase = scoped.length === 1 ? scoped[0]
        : scoped.slice(0, -1).join(', ') + ' and ' + scoped[scoped.length - 1];
      notes.append(el('p', 'sk-cover-note',
        phrase + (scoped.length === 1 ? ' is' : ' are') + ' blank because ' + ctx.site
        + ' is not a unit those figures are reported against. Safety, health, environment and workforce are '
        + 'reported against the contractor\u2019s own sites; grievances are recorded against the highway sections '
        + 'of the financed projects. The two registers do not share a unit.'));
    }

    const empties = sections.filter((s) => s.empty && !s.outOfScope).map((s) => s.title);
    if (empties.length) {
      // "Safety, Environment carry no figures" reads as a glitch; a reader who
      // trips over the sentence stops trusting the figures around it.
      const phrase = empties.length === 1 ? empties[0]
        : empties.slice(0, -1).join(', ') + ' and ' + empties[empties.length - 1];
      notes.append(el('p', 'sk-cover-note',
        phrase + (empties.length === 1 ? ' carries' : ' carry')
        + ' no figures in this export because the source system is not connected to this app. '
        + 'An empty section here means nothing was measured, not that nothing happened.'));
    }

    const prov = dataOf('provenance')[0] || {};
    const lines = [];
    if (prov.grievances > 0) lines.push(SK.format(prov.grievances, 'int') + ' grievances read live from the E&S Due Diligence Tracker');
    if (prov.yards > 0) lines.push(SK.format(prov.yards, 'int') + ' sites on the register');
    lines.push('health and workforce figures transcribed monthly from the contractor’s own reports');
    notes.append(el('p', 'sk-cover-note', 'Sources: ' + lines.join('; ') + '.'));

    if (ctx.filtered) {
      notes.append(el('p', 'sk-cover-warn',
        'Filtered export. Every figure in this document is for ' + ctx.site
        + (ctx.org !== 'All organisations' ? ' (' + ctx.org + ')' : '')
        + ' only, except the cards marked company-wide, which the source reports do not break down by site.'));
    }
    cover.append(notes);
    return cover;
  };

  const buildPanelHead = (section, ctx) => {
    const head = el('header', 'sk-panelhead sk-printonly');

    const run = el('div', 'sk-run');
    run.append(logo('sk-run-logo'));
    run.append(el('span', 'sk-run-client', CLIENT + ' · Operational ESG Dashboard'));
    run.append(el('span', 'sk-run-n', section.n + ' / ' + PANEL_ORDER.length));
    head.append(run);

    const line = el('div', 'sk-panelhead-line');
    line.append(el('h2', null, section.title));
    line.append(el('p', 'sk-panelhead-scope', [ctx.org, ctx.site, ctx.period].filter(Boolean).join(' · ')));
    head.append(line);
    return head;
  };

  let busy = false;

  const exportPdf = async () => {
    if (busy) return;
    busy = true;

    const r = root();
    const btn = document.getElementById('sk-export');
    const btnLabel = btn ? btn.getAttribute('aria-label') : null;
    const panels = PANEL_ORDER.map((id) => document.getElementById(id)).filter(Boolean);
    const wasHidden = panels.map((p) => p.hidden);
    const injected = [];
    let restored = false;

    const restore = () => {
      if (restored) return;
      restored = true;
      window.removeEventListener('afterprint', restore);
      injected.forEach((n) => { if (n.parentNode) n.parentNode.removeChild(n); });
      panels.forEach((p, i) => { p.hidden = wasHidden[i]; });
      document.documentElement.classList.remove('sk-printing');
      if (btn) { btn.disabled = false; if (btnLabel) btn.setAttribute('aria-label', btnLabel); }
      // Back to the one open tab, drawn at the screen's width again.
      try { dash.setParams({}); } catch (e) { /* the page keeps what it has */ }
      busy = false;
    };

    try {
      if (btn) { btn.disabled = true; btn.setAttribute('aria-label', 'Preparing the PDF'); }
      // The host page polls this frame's height twice a second; this tells it
      // to leave the frame alone while every panel is open, or it would resize
      // the app around a document that is about to collapse again.
      document.documentElement.classList.add('sk-printing');

      // Open every panel and refresh BEFORE reading anything for the cover.
      // Read first and the cover is built from whatever was in the calc cache,
      // which can be the state before the register was pushed in — the cover
      // then declares every section empty while the pages behind it are full.
      panels.forEach((p) => { p.hidden = false; });
      dash.setParams({});

      const ctx = context();
      const sections = sectionStatus();

      sections.forEach((s) => {
        const panel = document.getElementById(s.id);
        if (!panel) return;
        const head = buildPanelHead(s, ctx);
        panel.insertBefore(head, panel.firstChild);
        injected.push(head);
      });

      // Inside .sk-main, not at the top of #dash-root: the dashboard's base
      // styles hang off a .sk class rather than off body, so anything placed
      // outside that subtree inherits the browser's default serif. The cover
      // looked like a different document until it moved in here.
      const main = document.querySelector('.sk-main') || r;
      const cover = buildCover(ctx, sections);
      main.insertBefore(cover, main.firstChild);
      injected.push(cover);

      // A beat for layout and for the logo to decode. Deliberately NOT
      // requestAnimationFrame: a window that is behind another one, or a tab
      // that is not being composited, never fires it, and the export would
      // hang with every panel open and the button stuck on "Preparing".
      await new Promise((res) => setTimeout(res, 450));
      // The charts measure text against the webfont; printing before it has
      // loaded lays out the axis labels against a fallback and clips them.
      try {
        await Promise.race([document.fonts.ready, new Promise((res) => setTimeout(res, 1500))]);
      } catch (e) { /* older browsers have no font loading API */ }

      window.addEventListener('afterprint', restore);
      window.print();
      // Chrome returns from print() only once the dialog closes and does fire
      // afterprint; this is for the browsers that do neither.
      setTimeout(restore, 120000);
    } catch (e) {
      console.error('PDF export failed:', e);
      restore();
    }
  };

  const btn = document.getElementById('sk-export');
  if (btn) btn.addEventListener('click', exportPdf);

  // Ctrl/Cmd+P on the dashboard should produce the same document as the
  // button, not a one-page print of whichever tab happens to be open.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'p' || e.key === 'P')) {
      e.preventDefault();
      exportPdf();
    }
  });

  SK.exportPdf = exportPdf;
})();
