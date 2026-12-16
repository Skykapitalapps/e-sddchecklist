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
  // Une mesure n est pas un effectif. L arrondir a l entier ferait d un
  // 0.005 mg/L un zero, c est a dire une eau propre. Un entier garde ses
  // separateurs, un decimal garde l ecriture du registre, chiffre pour
  // chiffre.
  const meas = (v, unit) => {
    if (v === null || v === undefined || v === '') return DASH;
    const n = +v;
    if (!isFinite(n)) return DASH;
    const s = Number.isInteger(n) ? SK.format(n, 'int') : String(n);
    return unit ? s + ' ' + unit : s;
  };
  const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : s);
  const plural = (n, one, many) => (n === 1 ? one : many);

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

    // Le perimetre vient de la resolution du tableau de bord, jamais d une
    // seconde ecrite ici. Elle sait des choses que celle-ci ignorait: qu une
    // section doit d abord s accorder avec sa ROUTE, sans quoi "Kebbi
    // Section 2" du Sokoto-Badagry ramene les chantiers de la section 2 du
    // Lagos-Calabar -- un document plein des mauvais chantiers, ou vide.
    const resolved = (window.SK_SCOPE && window.SK_SCOPE.siteKeys)
      ? window.SK_SCOPE.siteKeys() : null;
    const yards = resolved ? erp.filter((r) => resolved.has(r.site)) : [];

    // Le genre de selection, pour le titre et pour savoir si les doleances
    // peuvent repondre: elles sont enregistrees par sous-section, pas par
    // chantier.
    const kind = /^ROLLUP:/.test(picked) ? 'rollup'
      : (named && named.site_type === 'Project section') ? 'section'
      : 'site';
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
  const table = (headers, body, cls, nums) => {
    // nums: les colonnes alignees a droite. Par defaut toutes sauf la
    // premiere, ce qui est le cas de chaque tableau de comptages; un
    // tableau qui porte du texte en deuxieme colonne passe sa propre liste.
    const isNum = (i) => (Array.isArray(nums) ? nums.indexOf(i) !== -1 : i > 0);
    const wrap = el('div', 'sk-sec-tablewrap');
    const t = el('table', 'sk-table sk-sec-table' + (cls ? ' ' + cls : ''));
    const thead = el('thead');
    const hr = el('tr');
    headers.forEach((h, i) => {
      const th = el('th', isNum(i) ? 'sk-num' : null, h);
      hr.append(th);
    });
    thead.append(hr);
    t.append(thead);
    const tb = el('tbody');
    body.forEach((cells) => {
      const tr = el('tr');
      cells.forEach((c, i) => tr.append(el('td', isNum(i) ? 'sk-num' : null, c)));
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

  /* ---------------------------------------------------------- the drawings
     Un dessin par ventilation, et pas davantage. Le tableau garde le detail
     et les parts; le graphique ne porte que l ordre de grandeur, qui est ce
     qu on retient d une page parcourue. C est le dosage voulu: moins que le
     tableau de bord global, parce que ce document-ci ne parle que d une
     section et n a pas a se faire passer pour le bilan de la boite.

     Rien ici ne lit un jeu de donnees. Les figures arrivent deja reduites
     aux chantiers de la section, donc aucun chiffre d entreprise ne peut
     entrer dans le document par un graphique.

     Un dessin qui echoue n emporte pas le document: les memes chiffres sont
     dans le tableau d a cote, et une page sans graphique reste lisible. */
  const CHART_W = 640;

  const figure = (kind, opts) => {
    try {
      const lib = SK.secChart;
      if (!lib || typeof lib[kind] !== 'function') return null;
      const svg = lib[kind](opts);
      // Hauteur nulle: il n y avait rien a dessiner. La phrase du bloc le
      // dit mieux qu une bande vide.
      if (!svg || !(+svg.getAttribute('height') > 0)) return null;
      const box = el('div', 'sk-sec-figure');
      box.append(svg);
      return box;
    } catch (e) {
      console.error('Section report: the ' + kind + ' drawing failed.', e);
      return null;
    }
  };

  // Les ventilations d effectif arrivent en {name, headcount}, les
  // comptages de doleances et de mesures en {name, count}. Les graphiques
  // lisent 'headcount', d ou cette conversion plutot qu une seconde
  // primitive de dessin a tenir a jour.
  const counted = (list) => (list || []).map((r) => ({ name: r.name, headcount: r.count }));

  const subhead = (text) => el('h3', 'sk-sec-h3', text);

  const bigNumber = (value, tail) => {
    const p = el('p', 'sk-sec-big');
    p.append(el('span', 'sk-sec-bign',
      value === null || value === undefined ? DASH : SK.format(value, 'int')));
    p.append(el('span', 'sk-sec-bigt', tail));
    return p;
  };

  // Une ligne de chiffres deja mis en forme par l appelant: une valeur
  // absente y arrive en tiret cadratin, jamais en zero.
  const facts = (pairs) => {
    const row = el('div', 'sk-sec-facts');
    pairs.forEach((p) => {
      const c = el('div', 'sk-sec-fact');
      c.append(el('span', 'sk-sec-factn', p[1]));
      c.append(el('span', 'sk-sec-factk', p[0]));
      row.append(c);
    });
    return row;
  };

  // Le graphique passe AVANT le tableau: on lit la forme, puis on verifie
  // le chiffre. Les parts restent dans le tableau, ou elles se comparent
  // ligne a ligne.
  const splitTable = (title, list, total, note, chart) => {
    const b = block(title, note);
    if (!list.length) {
      b.append(el('p', 'sk-sec-empty', 'The register holds no breakdown for the yards in this section.'));
      return b;
    }
    if (chart) {
      const fig = figure(chart.kind, {
        items: list,
        total,
        width: CHART_W,
        max: chart.max,
        restLabel: chart.rest,
        label: title + ', across the yards of this section',
      });
      if (fig) b.append(fig);
    }
    b.append(table(['', 'People', 'Share'],
      list.map((r) => [r.name, num(r.headcount), pct(r.headcount, total)])));
    return b;
  };

  /* ----------------------------------------------------------- l historique
     hr_sites est le seul releve mensuel qui nomme un chantier, et il ne
     porte que deux mois: la courbe est une aside, pas une tendance, et elle
     est dessinee petite pour se lire comme telle. Quand ce releve ne connait
     aucun chantier de la section, le bloc le dit en toutes lettres et ne
     dessine rien: une courbe vide se lirait comme un effectif nul, et il n y
     a pas de tableau mensuel d entreprise pour prendre sa place. */
  const buildTrend = (m) => {
    const t = (typeof SK.sectionTrend === 'function') ? SK.sectionTrend(m) : null;
    if (!t || !t.points.length) {
      return block('Headcount over time',
        'The monthly workforce snapshot names no yard of this section, so this document '
        + 'shows no history for it. That snapshot is the only monthly table that names a '
        + 'yard at all, and no company table stands in for it here.');
    }

    const b = block('Headcount over time',
      t.source + '. It is a second reading, taken from the monthly snapshot rather than '
      + 'from the employee register above, so the two are not expected to agree.');
    const fig = figure('trend', {
      points: t.points,
      width: 360,
      label: 'Headcount of this section, month by month',
    });
    if (fig) b.append(fig);
    // Deux mois qui ne couvrent pas les memes chantiers ne se comparent pas.
    // Le dire est le seul moyen d empecher que l ecart se lise comme une
    // variation d effectif.
    const counts = t.points.map((p) => p.yards);
    const even = counts.every((c) => c === counts[0]);
    b.append(el('p', 'sk-sec-note', even
      ? 'Each month counts the same ' + counts[0] + ' '
        + plural(counts[0], 'yard', 'yards') + ' of this section.'
      : 'The months do not count the same yards (' + t.points.map((p) => p.label + ': '
        + p.yards).join('; ') + '), so the step between them is not a like-for-like '
        + 'comparison of the same ground.'));
    return b;
  };

  /* -------------------------------------------------------- les doleances
     Elles sont enregistrees contre une SOUS-SECTION, pas contre un chantier.
     Un chantier choisi seul n en couvre donc aucune, et le bloc le dit
     plutot que d emprunter le total de la section au-dessus de lui: ce
     total-la n est pas celui de la selection. */
  const buildGrievances = (m) => {
    const g = (typeof SK.sectionGrievances === 'function') ? SK.sectionGrievances(m) : null;
    if (!g) {
      return block('Community grievances',
        'Grievances are logged against a sub-section of the road rather than against a '
        + 'yard, and the current selection reaches none of them. Nothing is shown here: '
        + 'the count for the wider road would not be this selection\u2019s.');
    }

    const b = block('Community grievances',
      'Grievance register, read on ' + SK.format(g.asOf, 'date') + '. Logged against '
      + g.sites.join(', ') + '.');
    b.append(bigNumber(g.total,
      ' ' + plural(g.total, 'grievance', 'grievances') + ' logged against this section'));
    b.append(facts([
      ['Open', num(g.open)],
      ['Closed', num(g.closed)],
      ['Closure rate', g.closureRate === null ? DASH : g.closureRate + '%'],
      ['Past deadline', num(g.overdue)],
      ['Escalated', num(g.escalated)],
    ]));

    const nature = figure('bars', {
      items: counted(g.byNature),
      total: g.total,
      width: CHART_W,
      max: 6,
      restLabel: 'other natures',
      label: 'Grievances by nature',
    });
    if (nature) { b.append(subhead('By nature')); b.append(nature); }

    // Les libelles de risque sont ceux du registre ('low', 'medium',
    // 'high'); seule la capitale initiale est ajoutee, pour l impression.
    // Aucune categorie n est fondue dans une autre.
    const risk = figure('bars', {
      items: counted(g.byRisk).map((r) => ({ name: cap(r.name), headcount: r.headcount })),
      total: g.total,
      width: CHART_W,
      restLabel: 'other ratings',
      label: 'Grievances by risk rating',
    });
    if (risk) { b.append(subhead('By risk rating')); b.append(risk); }
    if (g.byRisk.some((r) => r.name === 'Not assessed')) {
      b.append(el('p', 'sk-sec-note',
        'A grievance the register has not rated is counted under \u201cNot assessed\u201d '
        + 'rather than folded into the lowest rating.'));
    }
    return b;
  };

  /* ----------------------------------------------------- l environnement
     Meme portee que les doleances: la sous-section. Et une precaution de
     lecture qui vaut d etre ecrite sur la page: une mesure sans limite
     applicable ne peut ni passer ni echouer, et la compter comme conforme
     serait declarer propre ce qui n a jamais ete juge. */
  const buildEnv = (m) => {
    const e = (typeof SK.sectionEnv === 'function') ? SK.sectionEnv(m) : null;
    if (!e) {
      return block('Environmental monitoring',
        'Monitoring campaigns are recorded against a sub-section of the road rather than '
        + 'against a yard, and the current selection reaches none of them.');
    }

    const b = block('Environmental monitoring', e.campaigns.length
      ? plural(e.campaigns.length, 'Campaign', 'Campaigns') + ' read: '
        + e.campaigns.join(', ') + '.'
      : null);
    b.append(facts([
      ['Readings', num(e.readings)],
      ['Stations', num(e.stations)],
      ['Campaigns', num(e.campaigns.length)],
    ]));
    // Une mesure que rien ne peut juger doit etre comptee a part et dite:
    // rangee avec les conformes elle passerait pour conforme, puisque
    // aucune comparaison ne la ferait jamais sortir.
    b.append(el('p', 'sk-sec-note', e.scored === 0
      ? 'Not one of these readings can be compared with a limit, so none of them can pass '
        + 'or fail and no exceedance can be reported for this section.'
      : (e.unscored === 0
        ? 'Every one of these readings can be compared with a limit that applies to it.'
        : 'Of these, ' + num(e.unscored) + ' cannot be compared with a limit \u2014 either '
          + 'none applies to the parameter, or the reading itself is not a number \u2014 so '
          + 'they can neither pass nor fail, and they are left out below. The exceedances '
          + 'are counted out of the ' + num(e.scored) + ' that can be compared.')));

    if (e.exceedances.length) {
      b.append(subhead('Readings outside their limit'));
      b.append(table(['Parameter', 'Station', 'Value', 'Limit', 'Against'],
        e.exceedances.map((x) => [
          x.parameter || DASH,
          x.station || DASH,
          meas(x.value, x.unit),
          meas(x.limit, x.unit),
          x.kind === 'above' ? 'Above the ceiling' : 'Below the floor',
        ]), 'sk-sec-plain', [2, 3]));
    } else if (e.scored) {
      b.append(el('p', 'sk-sec-empty',
        'No reading that could be compared with a limit fell outside it.'));
    }

    const domains = figure('bars', {
      // byDomain arrive classe par depassements; des barres rangees se lisent
      // par leur longueur, et c est aussi par elle que le graphique decide ce
      // qu il replie dans sa derniere barre.
      items: e.byDomain.slice()
        .sort((a, b) => b.readings - a.readings || a.name.localeCompare(b.name))
        .map((d) => ({ name: d.name, headcount: d.readings })),
      total: e.readings,
      width: CHART_W,
      max: 6,
      restLabel: 'other domains',
      label: 'Readings by environmental domain',
    });
    if (domains) { b.append(subhead('Readings by domain')); b.append(domains); }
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
    w.append(bigNumber(wf.headcount, wf.headcount === null
      ? ' \u2014 no yard of this section is in the employee register'
      : ' people across ' + wf.perYard.length + (wf.perYard.length === 1 ? ' yard' : ' yards')));
    frag.append(w);

    // Deux categories ou trois: une barre empilee se lit d un coup d oeil.
    // Au-dela, c est un classement, et un classement se lit en barres
    // rangees. Le nombre de categories decide, pas le gout du jour.
    frag.append(splitTable('Gender', wf.gender, wf.headcount, null,
      { kind: 'split', rest: 'other entries' }));
    frag.append(splitTable('Nationality', wf.nationality, wf.headcount, null,
      { kind: 'bars', max: 6, rest: 'other nationalities' }));
    frag.append(splitTable('Division', wf.division, wf.headcount, null,
      { kind: 'bars', max: 6, rest: 'other divisions' }));
    frag.append(splitTable('Trades', wf.department, wf.headcount,
      'Every trade the register records for this section, largest first.',
      { kind: 'bars', max: 10, rest: 'other trades' }));
    frag.append(splitTable('Employment type', wf.labour, wf.headcount, null,
      { kind: 'split', rest: 'other types' }));
    frag.append(splitTable('Grade', wf.category, wf.headcount, null,
      { kind: 'bars', max: 6, rest: 'other grades' }));

    frag.append(buildTrend(m));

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

    frag.append(buildGrievances(m));
    frag.append(buildEnv(m));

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
  // Expose comme SMR expose smrPrepare : permet d inspecter le document sans
  // ouvrir une imprimante.
  SK.sectionPrepare = prepare;
  // Exposes pour pouvoir verifier les chiffres sans ouvrir une imprimante :
  // c est la resolution du perimetre et l agregation qui portent le risque,
  // la mise en page n en porte aucun.
  SK.sectionWorkforce = workforce;
  SK.sectionClinic = clinic;
})();
