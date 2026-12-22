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
  const PANEL_ORDER = ['esg-overview', 'esg-hse', 'esg-environment', 'esg-workforce', 'esg-communities'];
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
    // The period's own name, from the calc rather than from whichever button
    // happens to be lit: once a month or a quarter can be picked explicitly, no
    // button is lit at all and the cover would have printed the window with no
    // name in front of it.
    // Read the scope off the calc every figure on the page already obeys, never
    // off the <select>. The control is not a faithful mirror of dash.params():
    // when the chosen site is absent from the option list the box falls back to
    // "All sites" while every calc goes on filtering to it, and this cover then
    // told a lender the report covered the whole project.
    const s = dataOf('filter_scope')[0] || {};
    return {
      org: s.site ? (s.site_org || 'Not in either register') : (s.org || 'All projects'),
      site: s.site ? (s.site_name || s.site) : 'All sites',
      // A single month names itself, so the window adds nothing beside it.
      period: [cur.name, cur.label === cur.name ? null : cur.label].filter(Boolean).join(' \u00b7 ') || '\u2014',
      comparedWith: (windows.find((w) => w.window === 'previous') || {}).label || null,
      asOf: (dataOf('scope')[0] || {}).as_of || null,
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

  // Lays the document out for print: opens every panel, redraws, injects the
  // cover and the section heads, then waits for layout and fonts. Returns the
  // function that undoes all of it, so a caller that prints the page itself
  // can put the dashboard back.
  const prepare = async () => {
    // Whoever set the flag clears it. prepare() is also reachable from
    // outside as SK.printPrepare, and a second caller landing mid-export
    // used to snapshot the already-open panels and then "restore" them open.
    if (busy) return null;
    const owned = true;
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
      if (owned) busy = false;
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

      // Les graphiques du corridor, qui vivent dans un AUTRE document.
      //
      // La page de l app porte deux iframes soeurs: celle-ci, et celle du
      // corridor. L export s execute ici, donc il n a jamais vu les trois
      // graphiques environnementaux -- le PDF sortait sans eux, sans rien dire.
      //
      // On remonte au document parent pour les copier dans la section
      // Environment. Les SVG portent deja un viewBox, donc ils se remettent a
      // l echelle de la page imprimee au lieu d etre des captures.
      //
      // Deliberement silencieux en cas d echec: hors de l app, la page tourne
      // seule et n a pas de parent a interroger; un parent d une autre origine
      // leve des l acces. Dans les deux cas le PDF doit sortir sans eux plutot
      // que de ne pas sortir.
      try {
        const envPanel = document.getElementById('esg-environment');
        // L app pose le cadre corridor A COTE de celui-ci, dans le document
        // parent. La page tient aussi debout seule (banc d essai, impression
        // headless) : la, le cadre corridor est un enfant de son propre
        // document. D abord chez le parent, sinon chez soi.
        const chercheCadre = (doc) => (doc ? doc.querySelector('iframe[title="Corridor environmental monitoring"]') : null);
        const host = window.parent && window.parent !== window ? window.parent.document : null;
        const cFrame = chercheCadre(host) || chercheCadre(document);
        const cDoc = cFrame && cFrame.contentDocument;
        // Les figures du corridor gravent la largeur du cadre dans leur
        // viewBox au moment du dessin. Dessinees plein ecran puis posees sur
        // une page A4, elles arrivaient aplaties d autant. On retrecit donc
        // le cadre a la largeur utile du papier, on redessine, on copie --
        // et le finally remet le cadre, meme si la copie echoue.
        const cWin = cFrame && cFrame.contentWindow;
        let cWidthAvant = null;
        // Les trois figures, ou la RAISON de l absence de chacune. La page
        // corridor porte son propre message quand une figure n a rien a montrer
        // ("covers LCCH only..."); l export le jetait en silence, et le PDF ne
        // montrait qu une figure sur trois sans jamais dire pourquoi. Sur le
        // perimetre Sokoto-Badagry, le profil et le triangle n ont pas de donnees
        // dans le paquet: c est vrai, et le document doit le dire.
        const FIGURES = [
          ['c-ratio', 'How far each reading is from its limit'],
          ['c-profile', 'The profile along the corridor'],
          ['c-texture', 'The soil texture triangle'],
        ];
        try {
        const redessine = (px) => {
          cFrame.style.width = px + 'px';
          void cFrame.offsetWidth;
          cWin.CORRIDOR.redraw();
        };
        const peutRedessiner = !!(cWin && cWin.CORRIDOR && cWin.CORRIDOR.redraw);
        if (peutRedessiner) {
          cWidthAvant = cFrame.style.width || '';
          cFrame.style.maxWidth = '100%';
          // Premiere passe a la largeur du papier. On y lit aussi les
          // proportions de chaque figure : la hauteur des trois graphiques ne
          // depend pas de la largeur du cadre, donc haute ici = haute partout.
          redessine(1030);
        }
        const figures = cDoc ? FIGURES.map(([id, nom]) => {
          const el = cDoc.getElementById(id);
          const svg = el && el.querySelector('svg');
          // La legende de la page corridor est du HTML a cote du SVG
          // (#l-ratio, #l-profile, #l-texture), jamais dans le SVG : la
          // copier avec lui, sinon le PDF montre des couleurs et des formes
          // sans leur nom.
          const legend = cDoc.getElementById('l' + id.slice(1));
          if (svg) {
            // Une figure HAUTE (le rapport aux limites, une ligne par
            // parametre ; le triangle, presque carre) depasse en pleine
            // largeur la hauteur d une page A4 paysage : elle sera posee
            // plus etroite, legende en colonne a cote. Le profil, large et
            // bas, garde la pleine largeur. Le viewBox fait foi : c est lui
            // qui fixe les proportions sur le papier.
            const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
            const haute = vb.length === 4 && vb[2] > 0 && vb[3] / vb[2] > 0.55;
            return { id, nom, svg, legend, haute };
          }
          const msg = el && el.querySelector('.empty');
          return { id, nom, svg: null, raison: msg ? msg.textContent : 'No figure for this selection.' };
        }) : [];
        // Seconde passe : les figures hautes redessinees a la largeur de leur
        // colonne (580px), pour que leurs textes partent a taille reelle au
        // lieu d etre retrecis de moitie avec toute la figure.
        if (peutRedessiner && figures.some((f) => f.haute)) {
          redessine(580);
          figures.forEach((f) => {
            if (!f.haute || !f.svg) return;
            const el = cDoc.getElementById(f.id);
            const svg = el && el.querySelector('svg');
            if (svg) f.svg = svg;
          });
        }
        if (envPanel && figures.length) {
          const block = document.createElement('section');
          block.className = 'sk-card sk-corridor-print';
          const h = document.createElement('h3');
          h.className = 'sk-card-title';
          h.textContent = 'Corridor environmental monitoring';
          block.appendChild(h);
          figures.forEach((f) => {
            if (!f.svg) {
              const p = document.createElement('p');
              p.className = 'sk-sec-note';
              p.textContent = f.nom + ': ' + f.raison;
              block.appendChild(p);
              return;
            }
            // Figure, titre et legende voyagent ensemble et ne se coupent
            // pas entre deux pages (sk-cor-fig, break-inside dans sk.css).
            const fig = document.createElement('div');
            fig.className = 'sk-cor-fig' + (f.haute ? ' sk-cor-side' : '');
            const t = document.createElement('h4');
            t.className = 'sk-cor-title';
            t.textContent = f.nom;
            fig.appendChild(t);
            const body = document.createElement('div');
            body.className = 'sk-cor-body';
            const copy = f.svg.cloneNode(true);
            // Une largeur fixe reprise de l ecran deborderait la page; le
            // viewBox garde les proportions.
            copy.removeAttribute('width');
            copy.removeAttribute('height');
            const svgWrap = document.createElement('div');
            svgWrap.className = 'sk-cor-plot';
            svgWrap.appendChild(copy);
            body.appendChild(svgWrap);
            if (f.legend && f.legend.children.length) {
              const lg = f.legend.cloneNode(true);
              // L id reste dans la page corridor; une copie qui le garderait
              // mettrait deux #l-ratio dans le meme document.
              lg.removeAttribute('id');
              lg.className = 'sk-cor-legend';
              body.appendChild(lg);
            }
            fig.appendChild(body);
            block.appendChild(fig);
          });
          envPanel.appendChild(block);
          injected.push(block);
        }
        } finally {
          if (cFrame && cWidthAvant !== null) {
            cFrame.style.width = cWidthAvant;
            cFrame.style.maxWidth = '';
            if (cWin && cWin.CORRIDOR && cWin.CORRIDOR.redraw) cWin.CORRIDOR.redraw();
          }
        }
      } catch (e) { /* pas de parent lisible: le PDF sort sans eux */ }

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
    } catch (e) {
      // Half-prepared is worse than not prepared: put the page back, then let
      // the caller see what went wrong.
      restore();
      throw e;
    }

    return restore;
  };

  const exportPdf = async () => {
    let restore = null;

    try {
      restore = await prepare();
      // Another export is already laying the document out.
      if (!restore) return;
      window.addEventListener('afterprint', restore);
      window.print();
      // Chrome returns from print() only once the dialog closes and does fire
      // afterprint; this is for the browsers that do neither.
      setTimeout(restore, 120000);
    } catch (e) {
      console.error('PDF export failed:', e);
      // prepare() has already restored when it is the thing that threw.
      if (restore) restore(); else busy = false;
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
  SK.printPrepare = prepare;
})();
