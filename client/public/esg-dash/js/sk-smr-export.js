/* Operational ESG dashboard: SMR report export.
 *
 * A second printed document, separate from the dashboard PDF. The dashboard
 * export prints every tab as it looks on screen; this one is a single
 * consolidated table of the SMR indicators, period by period. Being one tall
 * table rather than a wall of cards, it takes a named page of its own and
 * prints A4 portrait while the dashboard export stays landscape.
 *
 * The rows come from SK.smrRows(). This file only lays them out. It never
 * invents a figure: every value goes through SK.format(), which renders a
 * missing value as an em dash rather than as a zero, and leaves a genuine
 * measured zero as 0.
 */
(function () {
  const SK = window.SK;
  const CLIENT = 'Hitech Construction';
  // Same resolution as the dashboard export: a path relative to this page, so
  // the mark loads from the file system and from the app alike.
  const LOGO = 'hitech-logo.png';
  const TITLE = 'Consolidated E&S Performance Dashboard';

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

  // The scope as the calcs applied it, not as the <select> displays it -- the
  // control falls back to "All sites" for a code it does not list, and this
  // sheet's figures are computed from dash.params() regardless.
  const scopeNow = () => {
    try {
      const res = dash.data('filter_scope');
      return (res.status === 'ok' && Array.isArray(res.data) ? res.data[0] : null) || {};
    } catch (e) { return {}; }
  };

  const stamp = () => new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  const buildHead = (model) => {
    const head = el('div', 'sk-cover-head sk-smr-head');
    head.append(logo('sk-cover-logo'));
    const titles = el('div');
    titles.append(el('h1', 'sk-cover-title sk-smr-title', TITLE));
    // A printed sheet outlives the screen it came from, so it has to say what
    // it covers: organisation, site, period, and when it was taken.
    const s = scopeNow();
    titles.append(el('p', 'sk-cover-sub', [
      s.site ? (s.site_org || 'Not in either register') : (s.org || 'All projects'),
      s.site ? (s.site_name || s.site) : 'All sites',
      model.periodLabel,
      'Exported ' + stamp(),
    ].filter(Boolean).join(' · ')));
    head.append(titles);
    return head;
  };

  const buildTable = (model) => {
    const cols = Array.isArray(model.columns) ? model.columns : [];
    const span = cols.length + 4;   // KPI + period columns + total + target + unit
    const table = el('table', 'sk-smr-table');

    const thead = el('thead');
    const hr = el('tr');
    hr.append(el('th', 'sk-smr-kpi', 'Key Performance Indicator'));
    cols.forEach((c) => hr.append(el('th', 'sk-num', c && c.label ? c.label : '')));
    hr.append(el('th', 'sk-num', 'Period Total'));
    hr.append(el('th', null, 'Target / Trigger Threshold'));
    hr.append(el('th', null, 'Unit'));
    hr.querySelectorAll('th').forEach((th) => th.setAttribute('scope', 'col'));
    thead.append(hr);
    table.append(thead);

    const tbody = el('tbody');
    (Array.isArray(model.groups) ? model.groups : []).forEach((g) => {
      const gr = el('tr', 'sk-smr-group');
      const gh = el('th', null, g && g.title ? g.title : '');
      gh.setAttribute('scope', 'colgroup');
      gh.colSpan = span;
      gr.append(gh);
      tbody.append(gr);

      const rows = g && Array.isArray(g.rows) ? g.rows : [];
      rows.forEach((r) => {
        const tr = el('tr');
        const name = el('th', 'sk-smr-kpi', r.label);
        name.setAttribute('scope', 'row');
        tr.append(name);
        // Walk the columns, not the cells. A cells array shorter than the
        // header leaves an em dash in the gap; it never shifts a figure into
        // the wrong period and never fills the gap with a zero.
        cols.forEach((c, i) => {
          tr.append(el('td', 'sk-num', SK.format(r.cells ? r.cells[i] : null, r.fmt)));
        });
        tr.append(el('td', 'sk-num sk-smr-total', SK.format(r.total, r.fmt)));
        tr.append(el('td', 'sk-smr-target', SK.format(r.target, 'text')));
        tr.append(el('td', 'sk-smr-unit', SK.format(r.unit, 'text')));
        tbody.append(tr);
      });
    });
    table.append(tbody);
    return table;
  };

  let busy = false;

  // Lays the SMR document out for print: hides the dashboard, builds the one
  // table, waits for layout and fonts. Returns the function that undoes it, so
  // a headless renderer can lay the page out without a print dialog.
  const prepare = async () => {
    if (busy) return null;

    // Read and validate the model BEFORE touching the page. Half a document is
    // worse than none: a sheet that prints a header and an empty table reads
    // as "the contractor reported nothing".
    if (typeof SK.smrRows !== 'function') {
      console.warn('SMR export: SK.smrRows() is not available; nothing printed.');
      return null;
    }
    let model = null;
    try {
      model = SK.smrRows();
    } catch (e) {
      console.error('SMR export: SK.smrRows() failed; nothing printed.', e);
      return null;
    }
    if (!model || !Array.isArray(model.groups) || !model.groups.length) {
      console.warn('SMR export: SK.smrRows() returned no groups; nothing printed.');
      return null;
    }

    // Whoever set the flag clears it: prepare() is reachable from outside as
    // SK.smrPrepare, and a second caller landing mid-export would otherwise
    // snapshot the already-hidden panels and "restore" them hidden.
    busy = true;
    const btn = document.getElementById('sk-export-smr');
    const btnLabel = btn ? btn.getAttribute('aria-label') : null;
    const panels = Array.from(document.querySelectorAll('.sk-panel'));
    const wasHidden = panels.map((p) => p.hidden);
    const tabs = document.getElementById('sk-tabs') || document.querySelector('.sk-tabs');
    const tabsWasHidden = tabs ? tabs.hidden : false;
    let section = null;
    let restored = false;

    const restore = () => {
      if (restored) return;
      restored = true;
      window.removeEventListener('afterprint', restore);
      if (section && section.parentNode) section.parentNode.removeChild(section);
      panels.forEach((p, i) => { p.hidden = wasHidden[i]; });
      if (tabs) tabs.hidden = tabsWasHidden;
      document.documentElement.classList.remove('sk-printing');
      if (btn) { btn.disabled = false; if (btnLabel) btn.setAttribute('aria-label', btnLabel); }
      busy = false;
    };

    try {
      if (btn) { btn.disabled = true; btn.setAttribute('aria-label', 'Preparing the SMR report'); }
      // The host page polls this frame's height twice a second; this tells it
      // to leave the frame alone while the document is laid out.
      document.documentElement.classList.add('sk-printing');

      panels.forEach((p) => { p.hidden = true; });
      if (tabs) tabs.hidden = true;

      section = el('section', 'sk-smr sk-printonly');
      section.append(buildHead(model));
      section.append(buildTable(model));
      if (Array.isArray(model.notes) && model.notes.length) {
        const bloc = el('div', 'sk-smr-notes');
        bloc.append(el('h2', 'sk-smr-notes-title', 'Notes on coverage'));
        model.notes.forEach((n) => bloc.append(el('p', null, n)));
        section.append(bloc);
      }

      // Inside .sk-main, not at the top of #dash-root: the dashboard's base
      // styles hang off a .sk class rather than off body, so anything placed
      // outside that subtree renders in the browser's default serif.
      const main = document.querySelector('.sk-main') || document.getElementById('dash-root');
      if (!main) throw new Error('.sk-main not found');
      main.insertBefore(section, main.firstChild);

      // A beat for layout and for the logo to decode. Deliberately NOT
      // requestAnimationFrame: a window that is behind another one never fires
      // it, and the export would hang with the button stuck on "Preparing".
      await new Promise((res) => setTimeout(res, 450));
      // The table measures against the webfont; printing before it has loaded
      // lays the columns out against a fallback and reflows them on paper.
      try {
        await Promise.race([document.fonts.ready, new Promise((res) => setTimeout(res, 1500))]);
      } catch (e) { /* older browsers have no font loading API */ }
    } catch (e) {
      // Half-prepared is worse than not prepared: put the page back, then let
      // the caller see what went wrong.
      restore();
      throw e;
    }

    return restore;
  };

  const exportSmr = async () => {
    let restore = null;

    try {
      restore = await prepare();
      // No model to print, or another export is already laying the page out.
      if (!restore) return;
      window.addEventListener('afterprint', restore);
      window.print();
      // Chrome returns from print() only once the dialog closes and does fire
      // afterprint; this is for the browsers that do neither.
      setTimeout(restore, 120000);
    } catch (e) {
      console.error('SMR export failed:', e);
      // prepare() has already restored when it is the thing that threw.
      if (restore) restore(); else busy = false;
    }
  };

  const btn = document.getElementById('sk-export-smr');
  if (btn) btn.addEventListener('click', exportSmr);

  SK.exportSmr = exportSmr;
  SK.smrPrepare = prepare;
})();
