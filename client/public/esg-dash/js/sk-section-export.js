/* Operational ESG dashboard: the Section report export.
 *
 * A third printed document. The dashboard PDF prints every tab as it looks on
 * screen, including the figures the sources can only give company-wide; the SMR
 * sheet prints the consolidated indicator table. This one prints ONE SECTION
 * and nothing else.
 *
 * That is the whole point of it and the rule it must never break: every number
 * on these pages is computed from the yards the selected section reaches. There
 * is no company total anywhere in this document, not as a comparison, not as a
 * denominator, not in a footnote. A reader handed these pages is reading about
 * one stretch of road.
 *
 * Where a source cannot answer for the section, the line says so in words and
 * prints an em dash. It never falls back to the company figure, because a
 * company figure under a section heading is exactly the confusion this document
 * exists to end.
 *
 * It reads the datasets directly rather than the dashboard's calcs: the calcs
 * carry the screen's own scope rules, which include "show the company figure
 * when the site cannot be broken down", and that is the behaviour this file
 * must not inherit.
 */
(function () {
  const SK = window.SK;
  const CLIENT = 'Hitech Construction';
  const LOGO = 'hitech-logo.png';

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

  const DASH = '\u2014';
  const rowsOf = (id) => {
    try { return SK.rows(id).rows || []; } catch (e) { return []; }
  };
  const num = (v) => (v === null || v === undefined || v === '' ? DASH : SK.format(v, 'int'));
  const pct = (part, whole) => (whole ? (part / whole * 100).toFixed(1) + '%' : DASH);

  const stamp = () => new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  /* ------------------------------------------------------------------ scope
     What the selection actually reaches, resolved the same way the dashboard
     resolves it, so this document and the screen can never disagree about
     which yards are in the section. */
  const model = () => {
    const p = (typeof dash !== 'undefined' && dash.params) ? dash.params() : {};
    const picked = p.site || '';
    if (!picked) return null;

    const erp = rowsOf('erp_sites');
    const dd = rowsOf('dd_sites');
    const named = dd.find((r) => r.site === picked) || erp.find((r) => r.site === picked) || null;

    // A rollup reaches every yard whose section starts with the same number on
    // the same road; a sub-section reaches the yards the place map puts on it;
    // a yard reaches itself.
    let yards = [];
    let kind = 'site';
    const roll = /^ROLLUP:([^:]+):(\d+)$/.exec(picked);
    if (roll) {
      kind = 'rollup';
      yards = erp.filter((r) => r.project === roll[1]
        && /^\s*(\d+)/.test(String(r.section || ''))
        && /^\s*(\d+)/.exec(String(r.section))[1] === roll[2]);
    } else if (named && named.site_type === 'Project section') {
      kind = 'section';
      const want = String(named.site_name || '').match(/(\d+)\s*([a-z])?/i);
      const key = want ? (want[1] + (want[2] || '')).toLowerCase() : null;
      yards = erp.filter((r) => {
        if (!r.section) return false;
        const m = String(r.section).match(/(\d+)\s*([a-z])?/i);
        return m && key && (m[1] + (m[2] || '')).toLowerCase() === key;
      });
    } else {
      yards = erp.filter((r) => r.site === picked);
    }

    return {
      kind,
      code: picked,
      label: named ? (named.site_name || picked) : picked,
      road: named ? (named.org_name || named.org || null) : null,
      yards,
      names: yards.map((y) => y.site_name),
      period: (typeof dash !== 'undefined' && dash.periodLabel) ? dash.periodLabel() : null,
    };
  };

  /* ------------------------------------------------------- the register part
     The employee register is the only source that breaks gender, nationality,
     division and trade down to a yard, so it is the only source this document
     can use for them. Where a yard of the section is absent from it, the page
     names that yard rather than quietly reporting the rest as the whole. */
  const workforce = (m) => {
    const want = new Set(m.names);
    const sites = rowsOf('reg_sites').filter((r) => want.has(r.site_name));
    const covered = new Set(sites.map((r) => r.site_name));
    const missing = m.names.filter((n) => !covered.has(n));
    const head = sites.reduce((a, r) => a + (+r.headcount || 0), 0);
    const dim = (id) => {
      const t = {};
      rowsOf(id).filter((r) => want.has(r.site_name)).forEach((r) => {
        t[r.name] = (t[r.name] || 0) + (+r.headcount || 0);
      });
      return Object.keys(t).sort((a, b) => t[b] - t[a] || a.localeCompare(b))
        .map((n) => ({ name: n, headcount: t[n] }));
    };
    return {
      headcount: sites.length ? head : null,
      perYard: sites.slice().sort((a, b) => b.headcount - a.headcount),
      gender: dim('reg_gender'),
      nationality: dim('reg_nationality'),
      division: dim('reg_division'),
      department: dim('reg_department'),
      labour: dim('reg_labour_type'),
      category: dim('reg_category'),
      snapshot: (sites[0] || {}).snapshot_on || null,
      missing,
    };
  };

  /* ---------------------------------------------------------- the clinic part
     ohs_month carries a row per yard, so this one narrows honestly. A yard
     that filed no clinic report keeps its nulls: "nobody reported" is not
     "nothing happened", and a zero here would say the second. */
  const clinic = (m) => {
    const want = new Set(m.names);
    const rows = rowsOf('ohs_month').filter((r) => want.has(r.site_name));
    if (!rows.length) return null;
    const sum = (k) => {
      const seen = rows.filter((r) => r[k] !== null && r[k] !== undefined);
      return seen.length ? seen.reduce((a, r) => a + (+r[k] || 0), 0) : null;
    };
    return {
      rows,
      reported: rows.filter((r) => r.ohs_consultations !== null && r.ohs_consultations !== undefined).length,
      silent: rows.filter((r) => r.ohs_consultations === null || r.ohs_consultations === undefined)
        .map((r) => r.site_name),
      consultations: sum('ohs_consultations'),
      major: sum('ohs_major_injuries'),
      minor: sum('ohs_minor_injuries'),
      fatalities: sum('ohs_fatalities'),
      referrals: sum('ohs_referrals'),
    };
  };

  /* ------------------------------------------------------------- the layout */
  const table = (headers, body, cls) => {
    const wrap = el('div', 'sk-sec-tablewrap');
    const t = el('table', 'sk-table sk-sec-table' + (cls ? ' ' + cls : ''));
    const thead = el('thead');
    const hr = el('tr');
    headers.forEach((h, i) => {
      const th = el('th', i ? 'sk-num' : null, h);
      hr.append(th);
    });
    thead.append(hr);
    t.append(thead);
    const tb = el('tbody');
    body.forEach((cells) => {
      const tr = el('tr');
      cells.forEach((c, i) => tr.append(el('td', i ? 'sk-num' : null, c)));
      tb.append(tr);
    });
    t.append(tb);
    wrap.append(t);
    return wrap;
  };

  const block = (title, note) => {
    const b = el('section', 'sk-sec-block');
    const h = el('div', 'sk-sec-blockhead');
    h.append(el('h2', 'sk-sec-h2', title));
    if (note) h.append(el('p', 'sk-sec-note', note));
    b.append(h);
    return b;
  };

  const splitTable = (title, list, total, note) => {
    const b = block(title, note);
    if (!list.length) {
      b.append(el('p', 'sk-sec-empty', 'The register holds no breakdown for the yards in this section.'));
      return b;
    }
    b.append(table(['', 'People', 'Share'],
      list.map((r) => [r.name, num(r.headcount), pct(r.headcount, total)])));
    return b;
  };

  const buildCover = (m, wf) => {
    const cover = el('section', 'sk-cover sk-sec-cover');
    const head = el('div', 'sk-cover-head');
    head.append(logo('sk-cover-logo'));
    const titles = el('div');
    titles.append(el('h1', 'sk-cover-title', m.label));
    titles.append(el('p', 'sk-cover-sub', 'Section report' + (m.road ? ' \u00b7 ' + m.road : '')));
    head.append(titles);
    cover.append(head);

    const grid = el('div', 'sk-cover-grid');
    const pair = (k, v) => {
      const c = el('div', 'sk-cover-col');
      c.append(el('p', 'sk-cover-k', k));
      c.append(el('p', 'sk-cover-v', v));
      grid.append(c);
    };
    pair('Client', CLIENT);
    pair('Period', m.period || DASH);
    pair('Yards in this section', String(m.yards.length));
    pair('Prepared', stamp());
    cover.append(grid);

    cover.append(el('p', 'sk-sec-scopeline',
      'Every figure in this document is computed from the yards listed below and from nothing '
      + 'else. No company total appears anywhere in it.'));

    cover.append(table(['Yard', 'People'],
      (wf.perYard.length ? wf.perYard.map((r) => [r.site_name, num(r.headcount)])
        : m.names.map((n) => [n, DASH]))));

    if (wf.missing.length) {
      cover.append(el('p', 'sk-sec-warn',
        wf.missing.length + ' of this section\u2019s yards are not in the employee register, so the '
        + 'workforce pages below cover the rest only: ' + wf.missing.join(', ') + '.'));
    }
    return cover;
  };

  const buildBody = (m, wf, cl) => {
    const frag = document.createDocumentFragment();

    const w = block('Workforce',
      wf.snapshot ? 'Employee register, read on ' + SK.format(wf.snapshot, 'date') + '.' : null);
    const big = el('p', 'sk-sec-big');
    big.append(el('span', 'sk-sec-bign', wf.headcount === null ? DASH : SK.format(wf.headcount, 'int')));
    big.append(el('span', 'sk-sec-bigt', wf.headcount === null
      ? ' \u2014 no yard of this section is in the employee register'
      : ' people across ' + wf.perYard.length + (wf.perYard.length === 1 ? ' yard' : ' yards')));
    w.append(big);
    frag.append(w);

    frag.append(splitTable('Gender', wf.gender, wf.headcount));
    frag.append(splitTable('Nationality', wf.nationality, wf.headcount));
    frag.append(splitTable('Division', wf.division, wf.headcount));
    frag.append(splitTable('Trades', wf.department, wf.headcount,
      'Every trade the register records for this section, largest first.'));
    frag.append(splitTable('Employment type', wf.labour, wf.headcount));
    frag.append(splitTable('Grade', wf.category, wf.headcount));

    if (cl) {
      const note = cl.silent.length
        ? cl.silent.length + ' of this section\u2019s yards filed no clinic report for the period ('
          + cl.silent.join(', ') + '), so their lines are blank rather than zero.'
        : 'Every yard in this section filed a clinic report for the period.';
      const c = block('Occupational health', note);
      c.append(table(['Yard', 'Consultations', 'Major', 'Minor', 'Fatalities', 'Referrals'],
        cl.rows.map((r) => [r.site_name, num(r.ohs_consultations), num(r.ohs_major_injuries),
          num(r.ohs_minor_injuries), num(r.ohs_fatalities), num(r.ohs_referrals)])
          .concat([['Section total', num(cl.consultations), num(cl.major), num(cl.minor),
            num(cl.fatalities), num(cl.referrals)]])));
      frag.append(c);
    } else {
      frag.append(block('Occupational health',
        'No yard in this section has a clinic record for the period.'));
    }

    return frag;
  };

  /* ------------------------------------------------------------- the export */
  let busy = false;
  let node = null;

  const restoreAll = () => {
    if (node && node.parentNode) node.parentNode.removeChild(node);
    node = null;
    const panels = document.querySelectorAll('.sk-panel');
    panels.forEach((p) => p.classList.remove('sk-sec-hidden'));
    const tabs = document.querySelector('.sk-tabs');
    if (tabs) tabs.hidden = false;
    const bar = document.querySelector('.sk-filters');
    if (bar) bar.hidden = false;
    busy = false;
  };

  const prepare = async () => {
    if (busy) return null;
    busy = true;
    try {
      const m = model();
      if (!m) {
        window.alert('Pick a section first. This report covers one section, so it needs one chosen '
          + 'in the filter bar above.');
        busy = false;
        return null;
      }
      if (!m.yards.length) {
        window.alert('The yard register places no yard on ' + m.label + ', so there is nothing to '
          + 'report for it yet. Yards are matched to sections in '
          + 'scripts/yard-placement-worksheet.csv.');
        busy = false;
        return null;
      }

      const wf = workforce(m);
      const cl = clinic(m);

      document.querySelectorAll('.sk-panel').forEach((p) => p.classList.add('sk-sec-hidden'));
      const tabs = document.querySelector('.sk-tabs');
      if (tabs) tabs.hidden = true;
      const bar = document.querySelector('.sk-filters');
      if (bar) bar.hidden = true;

      node = el('section', 'sk-sec sk-printonly');
      node.append(buildCover(m, wf));
      node.append(buildBody(m, wf, cl));

      const main = document.querySelector('.sk-main') || document.getElementById('dash-root');
      if (!main) throw new Error('.sk-main not found');
      main.insertBefore(node, main.firstChild);

      // Same beat as the other two exports, and deliberately not rAF: a window
      // behind another never fires it and the button would stick.
      await new Promise((res) => setTimeout(res, 450));
      try {
        await Promise.race([document.fonts.ready, new Promise((res) => setTimeout(res, 1500))]);
      } catch (e) { /* older browsers have no font loading API */ }
    } catch (e) {
      restoreAll();
      throw e;
    }
    return restoreAll;
  };

  const exportSection = async () => {
    let restore = null;
    try {
      restore = await prepare();
      if (!restore) return;
      window.addEventListener('afterprint', restore);
      window.print();
      setTimeout(restore, 120000);
    } catch (e) {
      console.error('Section export failed:', e);
      if (restore) restore(); else busy = false;
    }
  };

  const btn = document.getElementById('sk-export-section');
  if (btn) btn.addEventListener('click', exportSection);

  SK.exportSection = exportSection;
  SK.sectionModel = model;
  // Exposes pour pouvoir verifier les chiffres sans ouvrir une imprimante :
  // c est la resolution du perimetre et l agregation qui portent le risque,
  // la mise en page n en porte aucun.
  SK.sectionWorkforce = workforce;
  SK.sectionClinic = clinic;
})();
