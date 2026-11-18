/* Operational ESG dashboard: PDF export.
 *
 * The browser's own print engine does the work. It keeps the text as text and
 * the charts as vectors — the SVGs already carry a viewBox, so they reflow to
 * the page width instead of being screenshotted — and it gives the reader
 * "Save as PDF" without this page shipping a PDF library.
 *
 * Two things make it more than a call to window.print():
 *
 *  1. A drawing inside a hidden panel is NEVER run (the runtime skips anything
 *     under [hidden]). Printing without opening every tab first gives a
 *     document of empty cards. So the export opens them all, redraws, waits
 *     for layout, and only then prints.
 *  2. A PDF outlives the screen it was taken from. A filtered dashboard
 *     printed without saying so is a document that quietly claims to be the
 *     whole company, so the cover states the organisation, the site, the
 *     period and the as-of date, and names the sections that are empty and
 *     why.
 */
(function () {
  const SK = window.SK;
  const root = () => document.getElementById('dash-root');
  const PANEL_ORDER = ['esg-overview', 'esg-safety', 'esg-health', 'esg-environment', 'esg-workforce', 'esg-communities'];

  const dataOf = (id) => {
    try {
      const res = dash.data(id);
      return res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    } catch (e) { return []; }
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

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };

  const context = () => {
    const win = dataOf('period').find((w) => w.window === 'current') || {};
    const seg = document.querySelector('#sk-f-period .sk-seg-btn.is-on, #sk-f-period .sk-seg-btn[aria-pressed="true"]');
    const asOf = (dataOf('scope')[0] || {}).as_of || null;
    return {
      org: selLabel('sk-f-org', 'All organisations'),
      site: selLabel('sk-f-site', 'All sites'),
      period: [seg ? seg.textContent.trim() : null, win.label].filter(Boolean).join(' · ') || '—',
      comparedWith: (dataOf('period').find((w) => w.window === 'previous') || {}).label || null,
      asOf,
    };
  };

  // Which sections carry no figures, and the one-line reason. A reader who
  // finds three empty pages should not have to guess whether the contractor
  // reported nothing or the source was never connected.
  const emptySections = () => {
    const flags = dataOf('tab_flags');
    return PANEL_ORDER
      .map((id) => ({ id, flag: flags.find((f) => 'esg-' + f.tab === id) }))
      .filter((x) => x.flag && x.flag.badge === 'empty')
      .map((x) => tabTitle(x.id));
  };

  const buildCover = (ctx) => {
    const cover = el('section', 'sk-cover sk-printonly');
    cover.append(el('p', 'sk-cover-kicker', 'Skykapital · Operational ESG Dashboard'));
    cover.append(el('h1', 'sk-cover-title', 'Hitech Construction'));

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
    cover.append(meta);

    const sections = PANEL_ORDER.map(tabTitle).join(' · ');
    cover.append(el('p', 'sk-cover-note', 'Sections in this export: ' + sections + '.'));

    const empties = emptySections();
    if (empties.length) {
      // "Safety, Environment are empty" reads as a glitch; a reader who
      // trips over the sentence stops trusting the figures around it.
      const list = empties.length === 1 ? empties[0]
        : empties.slice(0, -1).join(', ') + ' and ' + empties[empties.length - 1];
      cover.append(el('p', 'sk-cover-note',
        list + (empties.length === 1 ? ' is' : ' are')
        + ' empty in this export because the source system is not connected to this app. '
        + 'An empty section here means nothing was measured, not that nothing happened.'));
    }

    const prov = dataOf('provenance')[0] || {};
    const lines = [];
    if (prov.grievances > 0) lines.push(SK.format(prov.grievances, 'int') + ' grievances read live from the E&S DD Tracker');
    if (prov.yards > 0) lines.push(SK.format(prov.yards, 'int') + ' sites on the register');
    if (lines.length) cover.append(el('p', 'sk-cover-note', 'Sources: ' + lines.join('; ') + '.'));

    if (ctx.site !== 'All sites' || ctx.org !== 'All organisations') {
      cover.append(el('p', 'sk-cover-warn',
        'Filtered export. Every figure in this document is for ' + ctx.site
        + (ctx.org !== 'All organisations' ? ' (' + ctx.org + ')' : '')
        + ' only, except the cards marked company-wide, which the source reports do not break down by site.'));
    }
    return cover;
  };

  const buildPanelHead = (panelId, ctx) => {
    const head = el('div', 'sk-panelhead sk-printonly');
    head.append(el('h2', null, tabTitle(panelId)));
    head.append(el('p', null, [ctx.org, ctx.site, ctx.period].filter(Boolean).join(' · ')));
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

      const ctx = context();
      panels.forEach((p) => {
        p.hidden = false;
        const head = buildPanelHead(p.id, ctx);
        p.insertBefore(head, p.firstChild);
        injected.push(head);
      });

      // Inside .sk-main, not at the top of #dash-root: the dashboard's base
      // styles hang off a .sk class rather than off body, so anything placed
      // outside that subtree inherits the browser's default serif. The cover
      // looked like a different document until it moved in here.
      const main = document.querySelector('.sk-main') || r;
      const cover = buildCover(ctx);
      main.insertBefore(cover, main.firstChild);
      injected.push(cover);

      // Everything is visible now, so every drawing runs and measures itself
      // against a real width.
      dash.setParams({});

      // A beat for layout and for webfonts, which the charts measure text
      // against. Deliberately NOT requestAnimationFrame: a window that is
      // behind another one, or a tab that is not being composited, never
      // fires it, and the export would hang with every panel open and the
      // button stuck on 'Preparing'.
      await new Promise((res) => setTimeout(res, 450));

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
