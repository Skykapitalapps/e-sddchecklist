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
  // ROLLUP:LCCH:1 -> "Section 1 (whole section)", la meme phrase que le
  // serveur ecrit dans la liste, pour que les deux ne divergent pas.
  const readable = (code) => {
    const m = /^ROLLUP:[A-Z]+:([0-9A-Za-z]+)$/.exec(String(code || ''));
    return m ? 'Section ' + m[1] + ' (whole section)' : String(code || '');
  };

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
    // Un chantier seul ne porte ni doleance ni suivi environnemental: les deux
    // sont enregistres par sous-section. Quand il appartient a une section, on
    // garde sa section a part; le document la donne alors en total, avec tous
    // les chantiers qu elle contient, au lieu de "rien, choisissez la section".
    const chiffreSection = named && named.project && named.section
      ? ((String(named.section).match(/(\d+)/) || [])[1] || null) : null;
    const sectionCode = chiffreSection ? 'ROLLUP:' + named.project + ':' + chiffreSection : null;
    const sectionLabel = chiffreSection
      ? 'Section ' + chiffreSection + ' of ' + (named.project_name || named.org_name || named.project)
      : null;
    return {
      kind,
      code: picked,
      sectionCode,
      sectionLabel,
      // Si la ligne de la liste manque, on ne laisse JAMAIS sortir le code
      // brut: "ROLLUP:LCCH:1" en titre d un document qui part chez un preteur
      // ne veut rien dire pour personne. On relit le chiffre dans le code.
      label: (named && named.site_name) ? named.site_name : readable(picked),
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
    const all = rowsOf('ohs_month').filter((r) => want.has(r.site_name));
    if (!all.length) return null;

    // ohs_month porte une ligne par chantier ET PAR MOIS: la route sert les
    // mois concatenes. Filtrer sur le seul chantier additionnait donc
    // octobre et novembre et imprimait le chantier deux fois. Un releve
    // mensuel compte double n est pas un releve, c est un chiffre faux dans
    // un document qui part chez un preteur. On ne garde que le dernier mois
    // de chaque chantier, et on dit lequel.
    const latest = {};
    all.forEach((r) => {
      const prev = latest[r.site_name];
      if (!prev || String(r.month || '') > String(prev.month || '')) latest[r.site_name] = r;
    });
    const rows = Object.keys(latest).map((k) => latest[k]);
    rows.sort((x, y) => String(x.site_name).localeCompare(String(y.site_name)));

    const months = [];
    rows.forEach((r) => { if (r.month && months.indexOf(r.month) === -1) months.push(r.month); });
    months.sort();

    const filed = (r) => r.ohs_consultations !== null && r.ohs_consultations !== undefined;
    const spoke = {};
    rows.forEach((r) => { if (filed(r)) spoke[r.site_name] = true; });

    const sum = (k) => {
      const seen = rows.filter((r) => r[k] !== null && r[k] !== undefined);
      return seen.length ? seen.reduce((acc, r) => acc + (+r[k] || 0), 0) : null;
    };

    return {
      rows,
      months,
      // Le denominateur, ce sont les chantiers DE LA SECTION, pas les lignes
      // du tableau: un chantier qui n a aucune ligne n a rien depose non plus,
      // et le taire ferait passer une couverture partielle pour complete.
      total: m.names.length,
      reported: m.names.filter((n) => spoke[n]).length,
      silent: m.names.filter((n) => !spoke[n]),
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

  // L icone de chaque bloc, prise dans le jeu du tableau de bord: la meme
  // idee doit porter le meme signe sur les deux surfaces.
  const BLOCK_ICON = {
    'Workforce': 'users',
    'Headcount over time': 'trendup',
    'By yard': 'pin',
    'Who they are': 'person',
    'At a glance': 'gauge',
    'Occupational health': 'medical',
    'Community grievances': 'megaphone',
    'Environmental monitoring': 'leaf',
  };

  // Une carte, pas une section: <article class="sk-card"> avec la meme tete
  // que les cartes de l ecran. Tous les blocs du document passent par ici,
  // donc le document entier prend l apparence du tableau de bord sans que
  // rien ne soit redessine.
  const block = (title, note) => {
    const b = el('article', 'sk-card sk-sec-block');
    const h = el('div', 'sk-chart-head');
    const h3 = el('h3', 'sk-h3');
    const ic = el('span', 'sk-card-ic');
    try { ic.append(SK.icon(BLOCK_ICON[title] || 'file')); } catch (e) { /* sans icone */ }
    h3.append(ic);
    h3.append(document.createTextNode(title));
    h.append(h3);
    b.append(h);
    // La note est une phrase, pas une etiquette: elle va sous la tete, pas
    // a sa droite ou elle serait tronquee.
    if (note) b.append(el('p', 'sk-sec-note', note));
    return b;
  };

  /* ------------------------------------------------------- les tuiles KPI
     La premiere chose qu un lecteur cherche sur un tableau de bord: six
     chiffres, grands, avec leur accent. Memes classes que l ecran.

     Une tuile dont la source ne peut pas repondre affiche un tiret et le
     dit dans son sous-titre. Elle n affiche jamais zero: sur une rangee de
     KPI, un zero se lit comme un resultat, et "personne n a declare" n en
     est pas un. */
  const kpi = (opts) => {
    const a = el('article', 'sk-kpi ' + (opts.accent || 'sk-acc-ink'));
    const top = el('div', 'sk-kpi-top');
    top.append(el('h4', 'sk-kpi-label', opts.label));
    const ic = el('span', 'sk-kpi-ic');
    try { ic.append(SK.icon(opts.icon || 'file')); } catch (e) { /* sans icone */ }
    top.append(ic);
    a.append(top);
    a.append(el('p', 'sk-kpi-value', opts.value));
    if (opts.sub) a.append(el('p', 'sk-kpi-sub', opts.sub));
    return a;
  };

  // Doleances et suivi environnemental se lisent sur la SECTION. Quand le
  // document porte un chantier qui en fait partie, ces deux chiffres sont donc
  // ceux de sa section entiere -- et la page le dit. L effectif et le HSE, eux,
  // restent ceux du chantier.
  const sectionFor = (m) => (m.kind === 'site' && m.sectionCode)
    ? Object.assign({}, m, { kind: 'rollup', code: m.sectionCode, label: m.sectionLabel, viaYard: true })
    : m;
  const viaNote = (m) => (m.kind === 'site' && m.sectionCode)
    ? ' Logged against sub-sections, so this figure is the total of ' + m.sectionLabel
      + ': every yard and sub-section it holds, not this yard alone.'
    : '';

  const buildKpis = (m, wf, cl) => {
    const g = (typeof SK.sectionGrievances === 'function') ? SK.sectionGrievances(sectionFor(m)) : null;
    const e = (typeof SK.sectionEnv === 'function') ? SK.sectionEnv(sectionFor(m)) : null;

    const women = (wf.gender || []).filter((r) => /^f/i.test(r.name))[0];
    const dead = cl && cl.fatalities !== null && cl.fatalities !== undefined ? cl.fatalities : null;

    const row = el('div', 'sk-kpis');
    row.append(kpi({
      label: 'People', icon: 'users', accent: 'sk-acc-ink',
      value: wf.headcount === null ? DASH : SK.format(wf.headcount, 'int'),
      sub: wf.headcount === null ? 'not in the employee register'
        : 'across ' + wf.perYard.length + ' ' + plural(wf.perYard.length, 'yard', 'yards'),
    }));
    row.append(kpi({
      label: 'Women', icon: 'person', accent: 'sk-acc-slate',
      value: (women && wf.headcount) ? pct(women.headcount, wf.headcount) : DASH,
      sub: women ? SK.format(women.headcount, 'int') + ' of the workforce' : 'not broken down',
    }));
    row.append(kpi({
      label: 'Consultations', icon: 'medical', accent: 'sk-acc-teal',
      value: cl && cl.consultations !== null ? SK.format(cl.consultations, 'int') : DASH,
      sub: cl ? cl.reported + ' of ' + cl.total + ' ' + plural(cl.total, 'yard', 'yards') + ' reporting' : 'no clinic record',
    }));
    row.append(kpi({
      label: 'Fatalities', icon: 'heart',
      accent: dead ? 'sk-acc-red' : 'sk-acc-ink',
      value: dead === null ? DASH : SK.format(dead, 'int'),
      sub: dead === null ? 'no clinic record' : (dead ? 'see Occupational health' : 'none recorded'),
    }));
    row.append(kpi({
      label: 'Grievances open', icon: 'megaphone',
      accent: (g && g.open) ? 'sk-acc-amber' : 'sk-acc-ink',
      value: g ? SK.format(g.open, 'int') : DASH,
      sub: g ? g.total + ' logged, ' + (g.closureRate === null ? DASH : g.closureRate + '% closed')
        : 'logged by sub-section',
    }));
    row.append(kpi({
      label: 'Over limit', icon: 'droplet',
      accent: (e && e.exceedances.length) ? 'sk-acc-red' : 'sk-acc-ink',
      value: e ? SK.format(e.exceedances.length, 'int') : DASH,
      sub: e ? 'of ' + e.scored + ' readings with a limit' : 'logged by sub-section',
    }));
    return row;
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

  // La demi-largeur, pour deux figures cote a cote. 640 est la pleine
  // largeur utile de la page; 306 laisse la gouttiere entre les deux.
  const CHART_HALF = 306;

  // Une grille de figures titrees. Chaque entree est [titre, figure];
  // celles dont la figure est nulle ont deja ete ecartees par figure(),
  // qui rend null quand il n y avait rien a dessiner -- on ne pose
  // jamais un titre au-dessus d un blanc.
  const figGrid = (pairs, cls) => {
    const kept = pairs.filter((p) => p && p[1]);
    if (!kept.length) return null;
    const g = el('div', 'sk-sec-figgrid' + (cls ? ' ' + cls : ''));
    kept.forEach((p) => {
      const cell = el('figure', 'sk-sec-figcell');
      cell.append(el('figcaption', 'sk-sec-figcap', p[0]));
      cell.append(p[1]);
      g.append(cell);
    });
    return g;
  };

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
  /* ------------------------------------------- pourquoi il n y a rien ici
     Doleances et releves environnementaux sont enregistres contre une
     SOUS-SECTION de la route, jamais contre un chantier. Filtrer un
     chantier n en atteint donc aucun -- ce qui est correct, et ce que le
     document disait. Mais "la selection n en atteint aucun" se lit comme
     une panne. Il manquait la phrase suivante: celle qui dit quoi
     selectionner pour les voir. */
  const whyEmpty = (m, what) => {
    const head = what + ' are logged against a sub-section of the road, not against '
      + 'a yard.';
    if (m.kind !== 'site') {
      return head + ' This report covers \u201c' + m.label + '\u201d, and the register '
        + 'holds none against it for the period. The wider road\u2019s count is not '
        + 'shown: it would not be this selection\u2019s.';
    }
    // Un chantier a ete choisi. S il porte une section, la nommer: c est
    // l action que le lecteur doit faire, et lui seul peut la faire.
    const row = rowsOf('erp_sites').filter((r) => r.site_name === m.label)[0]
      || rowsOf('erp_sites').filter((r) => r.site === m.code)[0] || null;
    const sec = row && row.section ? row.section : null;
    return head + ' You have selected the yard \u201c' + m.label + '\u201d, so there is '
      + 'nothing to show here.'
      + (sec
        ? ' This yard sits on section \u201c' + sec + '\u201d \u2014 select that section '
          + 'in the filter above to see ' + what.toLowerCase() + '.'
        : ' This yard is not attached to a section yet, so no section filter reaches '
          + 'its ' + what.toLowerCase() + ' either.');
  };
  const buildGrievances = (m) => {
    const sm = sectionFor(m);
    const g = (typeof SK.sectionGrievances === 'function') ? SK.sectionGrievances(sm) : null;
    if (!g) {
      return block('Community grievances', whyEmpty(sm, 'Grievances'));
    }

    const b = block('Community grievances',
      'Grievance register, read on ' + SK.format(g.asOf, 'date') + '. Logged against '
      + g.sites.join(', ') + '.' + viaNote(m));
    b.append(bigNumber(g.total,
      ' ' + plural(g.total, 'grievance', 'grievances') + ' logged against this section'));
    b.append(facts([
      ['Open', num(g.open)],
      ['Closed', num(g.closed)],
      ['Closure rate', g.closureRate === null ? DASH : g.closureRate + '%'],
      ['Past deadline', num(g.overdue)],
      ['Escalated', num(g.escalated)],
    ]));

    // L etat d abord: c est la question qu on pose a un registre de
    // doleances. Les deux comptes sont de vrais comptes, donc un zero y
    // reste -- "aucune ouverte" est un resultat, pas une absence.
    const status = figure('split', {
      items: g.byStatus.map((r) => ({ name: r.name, headcount: r.count })),
      total: g.total,
      width: CHART_HALF,
      label: 'Grievances open and closed',
    });
    const nature = figure('bars', {
      items: counted(g.byNature),
      total: g.total,
      width: CHART_HALF,
      max: 6,
      restLabel: 'other natures',
      label: 'Grievances by nature',
    });

    // Les libelles de risque sont ceux du registre ('low', 'medium',
    // 'high'); seule la capitale initiale est ajoutee, pour l impression.
    // Aucune categorie n est fondue dans une autre.
    const risk = figure('bars', {
      items: counted(g.byRisk).map((r) => ({ name: cap(r.name), headcount: r.headcount })),
      total: g.total,
      width: CHART_HALF,
      restLabel: 'other ratings',
      label: 'Grievances by risk rating',
    });
    const gg = figGrid([
      ['Open and closed', status],
      ['By nature', nature],
      ['By risk rating', risk],
    ]);
    if (gg) b.append(gg);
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
    const sm = sectionFor(m);
    const e = (typeof SK.sectionEnv === 'function') ? SK.sectionEnv(sm) : null;
    if (!e) {
      return block('Environmental monitoring', whyEmpty(sm, 'Environmental readings'));
    }

    const b = block('Environmental monitoring', e.campaigns.length
      ? plural(e.campaigns.length, 'Campaign', 'Campaigns') + ' read: '
        + e.campaigns.join(', ') + '.' + viaNote(m)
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

    // La figure que ce bloc n avait pas: chaque releve face a la borne qui
    // s'applique a lui. Le tableau au-dessus ne liste que les depassements,
    // et un depassement seul ne dit pas s il est isole ou s il est la
    // regle. On ne dessine que les releves qui ONT une borne; les autres
    // sont comptes en toutes lettres plus haut.
    const vs = figure('gauge', {
      items: (e.withLimit || []).slice(0, 14).map((r) => ({
        name: r.parameter || DASH,
        note: r.station || null,
        value: r.value,
        unit: r.unit,
        min: r.min,
        max: r.max,
      })),
      width: CHART_W,
      label: 'Each reading against the limit that applies to it',
    });
    if (vs) {
      b.append(subhead('Against their limits'));
      b.append(vs);
      if ((e.withLimit || []).length > 14) {
        b.append(el('p', 'sk-sec-note',
          'The 14 readings above are those the register holds first, exceedances '
          + 'leading. ' + ((e.withLimit || []).length - 14) + ' more carry a limit '
          + 'and are counted in the figures above, but are not drawn here.'));
      }
    }

    const domains = figure('bars', {
      // byDomain arrive classe par depassements; des barres rangees se lisent
      // par leur longueur, et c est aussi par elle que le graphique decide ce
      // qu il replie dans sa derniere barre.
      items: e.byDomain.slice()
        .sort((a, b) => b.readings - a.readings || a.name.localeCompare(b.name))
        .map((d) => ({ name: d.name, headcount: d.readings })),
      total: e.readings,
      width: CHART_HALF,
      max: 6,
      restLabel: 'other domains',
      label: 'Readings by environmental domain',
    });
    const eg = figGrid([['Readings by domain', domains]]);
    if (eg) b.append(eg);
    return b;
  };

  /* ------------------------------------------------------------ couverture
     Une page d identite, et rien de plus. L effectif par chantier vivait ici
     et vit desormais sous Workforce, ou il est a cote des ventilations qu il
     explique: le donner deux fois faisait lire deux fois le meme tableau. */
  const buildCover = (m, wf) => {
    const cover = el('section', 'sk-cover sk-sec-cover');
    const head = el('div', 'sk-cover-head');
    head.append(logo('sk-cover-logo'));
    const titles = el('div');
    titles.append(el('h1', 'sk-cover-title', m.label));
    titles.append(el('p', 'sk-cover-sub', 'Section report' + (m.road ? ' \u00b7 ' + m.road : '')));
    head.append(titles);
    cover.append(head);

    // La meme structure que la couverture de l export complet. Les classes
    // que j avais inventees -- sk-cover-grid, sk-cover-k, sk-cover-v -- ne
    // sont definies nulle part dans la feuille, donc la grille retombait en
    // pile et mangeait toute la premiere page. Celles-ci sont stylees.
    const cols = el('div', 'sk-cover-cols');
    const scope = el('div', 'sk-cover-col');
    scope.append(el('h2', 'sk-cover-h', 'Reporting scope'));
    const meta = el('dl', 'sk-cover-meta');
    const pair = (k, v) => {
      if (!v) return;
      const row = el('div');
      row.append(el('dt', null, k), el('dd', null, v));
      meta.append(row);
    };
    pair('Client', CLIENT);
    pair('Road', m.road || null);
    pair('Section', m.label);
    pair('Period', m.period || DASH);
    pair(plural(m.yards.length, 'Yard', 'Yards') + ' covered', String(m.yards.length));
    pair('Prepared', stamp());
    scope.append(meta);
    cols.append(scope);
    cover.append(cols);

    cover.append(el('p', 'sk-sec-scopeline',
      'Every figure in this document is computed from the ' + m.yards.length + ' '
      + plural(m.yards.length, 'yard', 'yards') + ' named below and from nothing else. '
      + 'No company total appears anywhere in it.'));

    cover.append(el('p', 'sk-sec-yardline', m.names.join(' \u00b7 ')));

    if (wf.missing.length) {
      cover.append(el('p', 'sk-sec-warn',
        wf.missing.length + ' of these yards ' + plural(wf.missing.length, 'is', 'are')
        + ' not in the employee register, so the workforce figures below cover the rest '
        + 'only: ' + wf.missing.join(', ') + '.'));
    }
    return cover;
  };

  /* ------------------------------------------------- le tableau de synthese
     Les six ventilations tenaient chacune son propre tableau sous son propre
     graphique: six fois le meme motif, et le lecteur devait tourner six pages
     pour comparer deux chiffres. Elles tiennent maintenant dans un seul
     tableau, une dimension apres l autre, la colonne de gauche n etant ecrite
     qu a la premiere ligne de chaque groupe.

     Une dimension qui ne somme pas a l effectif le dit sur une ligne a elle:
     laisser l ecart implicite, c est demander au lecteur de faire la
     soustraction, et c est exactement la ou une erreur passe inapercue. */
  const SUMMARY_DIMS = [
    ['Gender', 'gender', 0],
    ['Nationality', 'nationality', 0],
    ['Division', 'division', 0],
    ['Employment type', 'labour', 0],
    ['Grade', 'category', 0],
    // Les metiers vont au-dela de trente lignes sur certaines sections: les
    // huit premiers portent la forme, le reste est agrege d un compte exact.
    ['Trades', 'department', 8],
  ];

  const summaryTable = (wf) => {
    const total = wf.headcount;
    const wrap = el('div', 'sk-sec-tablewrap');
    const t = el('table', 'sk-table sk-sec-table sk-sec-summary');
    const thead = el('thead');
    const hr = el('tr');
    ['Breakdown', 'Category', 'People', 'Share'].forEach((h, i) => {
      hr.append(el('th', i > 1 ? 'sk-num' : null, h));
    });
    thead.append(hr);
    t.append(thead);

    const tb = el('tbody');
    let any = false;

    SUMMARY_DIMS.forEach(([title, key, cap_]) => {
      const all = wf[key] || [];
      if (!all.length) return;
      any = true;

      let rows = all;
      if (cap_ && all.length > cap_) {
        const kept = all.slice(0, cap_);
        const rest = all.slice(cap_);
        const restN = rest.reduce((a, r) => a + (+r.headcount || 0), 0);
        rows = kept.concat([{
          name: rest.length + ' other ' + plural(rest.length, 'trade', 'trades'),
          headcount: restN,
          rest: true,
        }]);
      }

      // L ecart, s il y en a un. Il n est pas repartit ni arrondi: il est nomme.
      const sum = all.reduce((a, r) => a + (+r.headcount || 0), 0);
      if (total !== null && total !== undefined && sum !== total) {
        rows = rows.concat([{
          name: '(not accounted for)',
          headcount: total - sum,
          gap: true,
        }]);
      }

      rows.forEach((r, i) => {
        const tr = el('tr', i === 0 ? 'sk-sec-dimstart' : null);
        tr.append(el('td', 'sk-sec-dim', i === 0 ? title : ''));
        tr.append(el('td', r.gap ? 'sk-sec-gap' : (r.rest ? 'sk-sec-rest' : null), r.name));
        tr.append(el('td', 'sk-num', num(r.headcount)));
        tr.append(el('td', 'sk-num sk-sec-share', pct(r.headcount, total)));
        tb.append(tr);
      });
    });

    if (!any) return null;
    t.append(tb);
    wrap.append(t);
    return wrap;
  };

  /* --------------------------------------------------------- l infirmerie
     SK.sectionClinic ne rend que les cinq comptes du rapport. Le releve
     mensuel en porte davantage -- l etat du rapport, et le controle du
     materiel d ambulance -- et le proprietaire veut tout ce qu il a fourni,
     alors ohs_month est relu ici pour les champs qui manquent.

     Un deces ne se lit pas dans une cellule parmi trente. Quand il y en a
     un, il est ecrit en toutes lettres sous le tableau, avec le chantier et
     le mois. C est la seule ligne de ce document qui a le droit de crier. */
  // Pourquoi aucun manhours/LTIFR ici : le rapport HSE mensuel est un chiffre
  // d entreprise sans ventilation par section, et la regle du document est
  // qu aucun chiffre d entreprise n y entre. L ecrire evite au lecteur de
  // chercher une page qui n existe pas.
  const HSE_COMPANY_NOTE = 'Manhours, LTIFR and the other monthly HSE figures are'
    + ' reported company-wide with no per-section split, so this document leaves'
    + ' them out rather than borrow the company total.';

  const buildHealth = (m, cl) => {
    if (!cl) {
      // prepare() refuse d imprimer une selection sans chantier rattache,
      // donc ici n >= 1 toujours : pas de branche "aucune attache". Et pas de
      // "for the period" : le tableau garde le dernier releve de chaque
      // chantier, quelle que soit la periode de l ecran.
      const n = (m.names || []).length;
      return block('Occupational health',
        (n === 1
          ? 'The one yard this selection reaches has filed no clinic report.'
          : 'None of the ' + n + ' yards this selection reaches has filed a clinic report.')
        + ' ' + HSE_COMPANY_NOTE);
    }

    const want = {};
    m.names.forEach((n) => { want[n] = true; });
    const raw = rowsOf('ohs_month').filter((r) => want[r.site_name]);
    const byName = {};
    raw.forEach((r) => { byName[r.site_name] = r; });

    // Materiel d ambulance: "2 / 18 missing" se lit, "2" tout seul non.
    const kit = (r) => {
      if (!r) return DASH;
      const tot = r.ohs_ambulance_items_total;
      if (tot === null || tot === undefined) return DASH;
      const nok = r.ohs_ambulance_items_nok;
      if (nok === null || nok === undefined) return num(tot) + ' checked';
      return nok === 0 ? num(tot) + ' checked, all present'
        : num(nok) + ' of ' + num(tot) + ' missing';
    };

    // Le mois compte autant que les chiffres: sans lui, le lecteur ne sait
    // pas si ces consultations couvrent un mois ou toute l annee.
    const when = cl.months.length
      ? (cl.months.length === 1 ? SK.format(cl.months[0], 'month')
        : SK.format(cl.months[0], 'month') + ' to ' + SK.format(cl.months[cl.months.length - 1], 'month'))
      : null;
    const span = when ? ' Latest clinic report held for each yard: ' + when + '.' : '';
    const note = cl.silent.length
      ? cl.silent.length + ' of this selection\u2019s ' + cl.total + ' '
        + plural(cl.total, 'yard', 'yards') + ' filed no clinic report (' + cl.silent.join(', ')
        + '), so their lines are blank rather than zero.' + span
      : 'Every yard in this selection filed a clinic report.' + span;
    const b = block('Occupational health', note + ' ' + HSE_COMPANY_NOTE);

    b.append(table(
      ['Yard', 'Consultations', 'Major', 'Minor', 'Fatalities', 'Referrals', 'Ambulance kit'],
      cl.rows.map((r) => [
        r.site_name,
        num(r.ohs_consultations), num(r.ohs_major_injuries), num(r.ohs_minor_injuries),
        num(r.ohs_fatalities), num(r.ohs_referrals), kit(byName[r.site_name]),
      ]).concat([[
        'Section total',
        num(cl.consultations), num(cl.major), num(cl.minor),
        num(cl.fatalities), num(cl.referrals), '',
      ]]),
      null,
      // La derniere colonne porte du texte, pas un compte.
      [1, 2, 3, 4, 5]));

    // Qui a declare, et dans quel etat le rapport a ete rendu.
    const states = {};
    raw.forEach((r) => {
      const k = r.ohs_status || 'not stated';
      states[k] = (states[k] || 0) + 1;
    });
    const stateText = Object.keys(states).sort()
      .map((k) => states[k] + ' ' + String(k).replace(/_/g, ' ')).join(', ');
    b.append(facts([
      ['Yards reporting', cl.reported + ' of ' + cl.total],
      ['Report status', stateText || DASH],
    ]));

    // Deux lectures de la meme colonne de chiffres: ou les gens ont
    // consulte, et de quoi le mois a ete fait. La seconde n a de sens que
    // si quelque chose a ete compte: une figure 'tout a zero' affirmerait
    // une repartition la ou il n y a rien a repartir.
    const seen = cl.rows.filter((r) => r.ohs_consultations !== null
      && r.ohs_consultations !== undefined && +r.ohs_consultations > 0);
    const mix = [
      { name: 'Minor injuries', headcount: cl.minor },
      { name: 'Major injuries', headcount: cl.major },
      { name: 'Referrals', headcount: cl.referrals },
    ].filter((r) => r.headcount !== null && r.headcount !== undefined && +r.headcount > 0);

    const health = figGrid([
      ['Consultations by yard', seen.length > 1 ? figure('bars', {
        items: seen.map((r) => ({ name: r.site_name, headcount: +r.ohs_consultations })),
        total: cl.consultations,
        width: CHART_HALF,
        max: 10,
        restLabel: 'other yards',
        label: 'Clinic consultations by yard',
      }) : null],
      ['What was recorded', mix.length ? figure('bars', {
        items: mix,
        total: null,
        width: CHART_HALF,
        label: 'Injuries and referrals recorded alongside those consultations',
      }) : null],
    ]);
    if (health) b.append(health);

    // Le deces, en clair.
    const dead = cl.rows.filter((r) => (+r.ohs_fatalities || 0) > 0);
    if (dead.length) {
      const n = dead.reduce((a, r) => a + (+r.ohs_fatalities || 0), 0);
      b.append(el('p', 'sk-sec-fatal',
        n + ' ' + plural(n, 'death', 'deaths') + ' recorded in this selection: '
        + dead.map((r) => num(r.ohs_fatalities) + ' at ' + r.site_name
            + (r.month ? ' in ' + SK.format(r.month, 'month') : '')).join('; ')
        + '.'));
    }
    return b;
  };
  /* ------------------------------------------------------------- le corps */
  const buildBody = (m, wf, cl) => {
    const frag = document.createDocumentFragment();

    // Six chiffres d abord, comme sur l ecran: le lecteur sait en un coup
    // d oeil de quoi parle la section avant d entrer dans le detail.
    frag.append(buildKpis(m, wf, cl));

    /* --- Workforce ------------------------------------------------------ */
    const w = block('Workforce',
      wf.snapshot ? 'Employee register, read on ' + SK.format(wf.snapshot, 'date') + '.' : null);

    // Le nom de ce que couvre le document, en grand. Un lecteur qui recoit
    // ces pages seules doit savoir de quoi elles parlent sans remonter a la
    // couverture.
    w.append(el('p', 'sk-sec-title', m.label));
    if (m.names.length > 1 || m.names[0] !== m.label) {
      w.append(el('p', 'sk-sec-subtitle', m.names.join(', ')));
    }

    const big = el('p', 'sk-sec-big');
    big.append(el('span', 'sk-sec-bign', wf.headcount === null ? DASH : SK.format(wf.headcount, 'int')));
    big.append(el('span', 'sk-sec-bigt', wf.headcount === null
      ? ' \u2014 no yard of this selection is in the employee register'
      : ' people across ' + wf.perYard.length + ' ' + plural(wf.perYard.length, 'yard', 'yards')));
    w.append(big);
    frag.append(w);

    // L evolution vient tout de suite: un effectif se lit contre son mois
    // precedent, pas vingt lignes plus bas.
    frag.append(buildTrend(m));

    if (wf.perYard.length) {
      const y = block('By yard', null);
      // Les barres pour le coup d oeil, le tableau pour le chiffre exact.
      // Au-dela de deux chantiers la comparaison vaut la place; en dessous
      // le tableau seul la donne deja.
      if (wf.perYard.length > 2) {
        const fy = figure('bars', {
          items: wf.perYard.map((r) => ({ name: r.site_name, headcount: r.headcount })),
          total: wf.headcount,
          width: CHART_W,
          max: 12,
          restLabel: 'other yards',
          label: 'Headcount by yard in this selection',
        });
        if (fy) y.append(fy);
      }
      y.append(table(['Yard', 'People'],
        wf.perYard.map((r) => [r.site_name, num(r.headcount)])));
      frag.append(y);
    }

    const sum = summaryTable(wf);
    if (sum) {
      const s = block('Who they are',
        'Every breakdown the employee register holds for these yards, in one table.');
      s.append(sum);
      frag.append(s);
    }

    // Les six dimensions du registre, chacune dessinee une fois. Le tableau
    // ci-dessus reste le releve exact -- c est lui qu on recompte -- et ces
    // figures sont la lecture: une page de chiffres ne se compare pas a
    // l oeil, et c est precisement ce qu on demande a ce document.
    //
    // Deux formes, choisies par ce que la dimension EST. Une dimension a
    // deux ou trois categories est une part d un tout et se lit en bande;
    // une dimension a dix categories est un classement et se lit en barres.
    const glance = figGrid([
      ['Gender', figure('split', { items: wf.gender, total: wf.headcount, width: CHART_HALF, restLabel: 'other entries', label: 'Gender across the yards of this selection' })],
      ['Employment type', figure('split', { items: wf.labour, total: wf.headcount, width: CHART_HALF, restLabel: 'other types', label: 'Employment type across the yards of this selection' })],
      ['Division', figure('bars', { items: wf.division, total: wf.headcount, width: CHART_HALF, max: 6, restLabel: 'other divisions', label: 'Division across the yards of this selection' })],
      ['Grade', figure('bars', { items: wf.category, total: wf.headcount, width: CHART_HALF, max: 6, restLabel: 'other grades', label: 'Grade across the yards of this selection' })],
      ['Nationality', figure('bars', { items: wf.nationality, total: wf.headcount, width: CHART_HALF, max: 6, restLabel: 'other nationalities', label: 'Nationality across the yards of this selection' })],
      ['Trades', figure('bars', { items: wf.department, total: wf.headcount, width: CHART_HALF, max: 10, restLabel: 'other trades', label: 'Trades across the yards of this selection' })],
    ]);
    if (glance) {
      const c = block('At a glance', null);
      c.append(glance);
      frag.append(c);
    }

    /* --- Occupational health -------------------------------------------- */
    frag.append(buildHealth(m, cl));

    /* --- Grievances, environment ---------------------------------------- */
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
