/* Operational ESG KPIs from the catalogue: safety and health (ERP HSE, OHS), environment (ERP ESG rows, DD Tracker monitoring),
   workforce (ERP HR) and communities (DD Tracker grievances). Filters: dash.params().org, .site (empty = all), .period. */

/* ---------------------------------------------------------------------------
   One filter, two registers.

   The dashboard reads registers keyed two different ways: grievances and
   environmental readings carry a highway section ("Section 3a"), while the
   clinic, HR and HSE registers carry a yard code ("IKOT-ASUA-YARD"). The place
   map in server/config/hitechSites.js is the only thing that knows a yard sits
   on a section, and it reaches the page as project/section on each erp_sites
   row.

   siteKeys() turns the one selected value into every key it covers. Picking a
   section reaches the yards on it; picking a yard reaches that section's
   grievances. Nothing is matched across projects.

   Sections are compared on their designator, not their label: the place map
   writes "3A - Uyo" where the grievance register writes "Section 3a". Where no
   designator matches exactly the leading digit is used, which is what pairs
   "1A - Sokoto" with "Sokoto Section 1". A selection that resolves to nothing
   beyond itself keeps its old behaviour, so an unmapped yard still filters to
   itself rather than widening to the whole road.
   --------------------------------------------------------------------------- */
const DESIG = (name) => {
  const m = String(name || '').match(/(\d+)\s*([a-z])?/i);
  return m ? { full: (m[1] + (m[2] || '')).toLowerCase(), digit: m[1] } : null;
};

/* Ce qu’une selection atteint reellement du registre operationnel.

   Une section ne peut atteindre que les chantiers que la carte des lieux y a
   rattaches. 44 des 65 chantiers n’en portent aucune, et ils pesent la moitie
   de l’effectif : un chiffre de section est donc un plancher, pas une mesure,
   tant que la feuille de rattachement n’est pas remplie.

   Rendu visible plutot que corrige, parce qu’il n’y a rien a corriger ici :
   l’information manque a la source. Les compteurs d’accidents et de deces
   impriment cette couverture au lieu d’un zero nu, sur demande expresse du
   proprietaire, averti que le seul deces de la periode est sur un chantier
   sans section et reste donc invisible a tout filtre section. */
const sectionCoverage = (erpAll, keys) => {
  const all = erpAll || [];
  if (!all.length) return null;
  const unplaced = all.filter((r) => !r.section).length;
  if (!keys) return { reached: all.length, placed: all.length - unplaced, unplaced, partial: false };
  const reached = all.filter((r) => keys.has(r.site));
  return {
    reached: reached.length,
    placed: all.length - unplaced,
    unplaced,
    // Vrai des qu’un chantier du registre echappe a tout filtre section.
    partial: unplaced > 0,
  };
};

let SITE_KEY_CACHE = { site: undefined, org: undefined, keys: null };

// La resolution de perimetre est exposee plus bas sous window.SK_SCOPE,
// pour que les exports n en ecrivent pas une seconde. Deux resolutions qui
// divergent, c est un document imprime qui contredit l ecran -- et c est
// exactement ce qui est arrive: l export Section refaisait le calcul sans
// verifier la route, donc "Kebbi Section 2" lui renvoyait les chantiers du
// Lagos-Calabar et le document sortait vide.
const siteKeys = () => {
  const { org, site } = dash.params();
  if (!site) return null;
  if (SITE_KEY_CACHE.site === site && SITE_KEY_CACHE.org === org) return SITE_KEY_CACHE.keys;

  const data = (name) => {
    const d = (typeof window !== 'undefined' ? window : globalThis).SK_DATA;
    return (d && Array.isArray(d[name])) ? d[name] : [];
  };
  const erp = data('erp_sites');
  const dd = data('dd_sites');
  const keys = new Set([site]);

  // Une section entiere, au-dessus de ses sous-sections.
  //
  // Le registre numerote une route 1A, 1B, 1C, 2, 2B. Demander "la
  // section 1" revenait a lire Victoria Island, Eko Akete et Eleko
  // separement et a les additionner a la main. Le serveur offre
  // desormais une option parente par route et par chiffre de tete, codee
  // ROLLUP:PROJET:CHIFFRE, et elle atteint ici tous les chantiers de ce
  // chiffre sur cette route -- pas ceux du meme chiffre sur l autre.
  const roll = /^ROLLUP:([^:]+):(\d+)$/.exec(site);
  if (roll) {
    erp.forEach((r) => {
      if (r.project !== roll[1] || !r.section) return;
      const d = String(r.section).match(/^\s*(\d+)/);
      if (d && d[1] === roll[2]) keys.add(r.site);
    });
    // Les doleances de la route portent une section ecrite autrement
    // ("Sokoto Section 1") : meme route, meme chiffre de tete.
    dd.forEach((r) => {
      if (!matchesProject(r, roll[1])) return;
      const d = DESIG(r.site_name);
      if (d && d.digit === roll[2]) keys.add(r.site);
    });
    SITE_KEY_CACHE = { site, org, keys };
    return keys;
  }
  const yard = erp.find((r) => r.site === site);
  const section = dd.find((r) => r.site === site);

  // A yard reaches the grievance section it sits on.
  if (yard && yard.section) {
    const want = DESIG(yard.section);
    const sameRoad = dd.filter((r) => matchesProject(r, yard.project));
    const hit = sameRoad.filter((r) => { const d = DESIG(r.site_name); return d && want && d.full === want.full; });
    const loose = hit.length ? hit
      : sameRoad.filter((r) => { const d = DESIG(r.site_name); return d && want && d.digit === want.digit; });
    loose.forEach((r) => keys.add(r.site));
  }

  // A section reaches the yards the place map puts on it.
  //
  // This direction was closed until now, and the reason is still true: the
  // place map places 21 of 65 yards, so a section computes its clinic and HR
  // figures over whichever fraction happens to be placed. Filtering to Section
  // 1c, where the period's one death occurred, reported zero fatalities,
  // because ELEKO-YARD carries no section and the yards that remain reported
  // none. A confident zero over a partial register is the one outcome this
  // dashboard exists to prevent.
  //
  // It is opened because the owner needs to filter by section and asked for it.
  // What makes that safe is not this function but the coverage travelling with
  // it: sectionCoverage() counts how much of the register a section actually
  // reaches, filter_scope carries it, and the safety counters print that
  // coverage instead of a bare number. A section reaching one yard of three
  // says so. Fill scripts/yard-placement-worksheet.csv and the caveat lifts on
  // its own -- nothing here needs changing once every yard carries a section.
  if (section) {
    const want = DESIG(section.site_name);
    // The road has to agree, not only the designator. "1A - Sokoto" on the
    // SBSH and "1A - Victoria Island" on the LCCH both read as 1a, so matching
    // on the number alone handed a Sokoto section the Lagos yards and would
    // have put two different highways in one filtered PDF.
    const road = Object.keys(ROAD_ALIASES).find((p) => matchesProject(section, p)) || null;
    const onRoad = road ? erp.filter((r) => r.project === road) : [];
    const exact = onRoad.filter((r) => {
      const d = r.section ? DESIG(r.section) : null;
      return d && want && d.full === want.full;
    });
    const loose = exact.length ? exact : onRoad.filter((r) => {
      const d = r.section ? DESIG(r.section) : null;
      return d && want && d.digit === want.digit;
    });
    loose.forEach((r) => keys.add(r.site));
  }

  SITE_KEY_CACHE = { site, org, keys };
  return keys;
};

// The two registers name the same road differently: the place map writes LCCH
// and SBSH, the grievance register writes LCCH and "Sokoto Badagry".
const ROAD_ALIASES = {
  LCCH: ['lcch', 'lagos-calabar coastal road', 'lagos calabar coastal road'],
  SBSH: ['sbsh', 'sokoto badagry', 'sokoto-badagry', 'sokoto-badagry super highway'],
};
const matchesProject = (ddRow, projectCode) => {
  if (!projectCode) return false;
  const want = ROAD_ALIASES[projectCode] || [String(projectCode).toLowerCase()];
  const have = String(ddRow.org_name || ddRow.org || '').toLowerCase();
  return want.some((w) => have === w || have.indexOf(w) >= 0 || w.indexOf(have) >= 0);
};

// The org predicate, widened the same way. A road reaches the yards the place
// map puts on it; the contractor keeps reaching its own yards. When a site is
// selected the keys above already pin the scope, so org must not narrow it
// again — that is what kept the operational tabs empty under a section filter.
// Un CHANTIER appartient-il a la route choisie ?
//
// Different d orgOk, qui juge une ligne de mesure. Ici on juge une ligne du
// registre des chantiers, et ce registre range autrement: les 65 chantiers
// portent tous le contractant dans org, la route vivant dans project_name.
// Comparer org seul ne rendait donc JAMAIS rien des que l on choisissait une
// route -- et le menu ne propose plus que des routes depuis qu on en a retire
// le contractant. C est le meme defaut que celui repare dans le menu des
// sites, laisse dans les calculs.
const siteOfOrg = (s, org) => {
  if (!org) return true;
  if (s.org === org || s.project_name === org || s.project === org) return true;
  const n = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = n(org);
  if (!want) return true;
  // "Sokoto Badagry" et "Sokoto-Badagry Super Highway" sont la meme route;
  // deux routes distinctes different des leurs premiers mots.
  return [s.project, s.project_name, s.org].some((v) => {
    const h = n(v);
    return h && (h.startsWith(want) || want.startsWith(h));
  });
};

/* Les chantiers qu une ROUTE atteint, quand aucun chantier n est choisi.

   Choisir "Sokoto-Badagry Super Highway" seul laissait les cartes RH et
   cliniques sur leur chiffre entreprise -- donc sur un tiret des que la carte
   refusait de donner un total global sous un nom de route. Le proprietaire
   lisait une page vide pour une route ou des milliers de gens travaillent.

   Le raisonnement etait: avec 43 chantiers sur 65 sans projet, additionner
   ceux qu on connait et appeler cela "le total de la route" sous-estime sans
   le dire. C est juste. Mais se taire n est pas mieux: un tiret ne distingue
   pas "rien a signaler" d une source non ventilee.

   On additionne donc ce qui est reellement rattache, ET la carte dit ce que
   cela couvre -- combien de chantiers sur combien. Un total annonce comme
   partiel est une information; un tiret n en est pas une.

   DELIBEREMENT A PART de siteKeys(): siteOk() vaut `!k || k.has(r.site)`, donc
   rendre des cles ici ferait tomber toutes les lignes de niveau ENTREPRISE
   (site null) et ajouterait des tirets au lieu d en retirer. Seules les
   sources reellement ventilees par chantier passent par ici. */
const roadKeys = () => {
  const { org, site } = dash.params();
  if (site || !org) return null;
  const d = (typeof window !== 'undefined' ? window : globalThis).SK_DATA;
  const erp = (d && Array.isArray(d.erp_sites)) ? d.erp_sites : [];
  const keys = new Set();
  erp.forEach((s) => { if (s.site && siteOfOrg(s, org)) keys.add(s.site); });
  return keys.size ? keys : null;
};

// La table d equivalences du menu, construite sur les memes registres et
// gardee tant que les deux tableaux n ont pas change d identite.
let ROAD_PAIRS_CACHE = { a: undefined, b: undefined, pairs: null };
const roadPairs = () => {
  const g = (typeof window !== 'undefined' ? window : globalThis);
  const d = g.SK_DATA || {};
  if (ROAD_PAIRS_CACHE.a === d.erp_sites && ROAD_PAIRS_CACHE.b === d.dd_sites) return ROAD_PAIRS_CACHE.pairs;
  const rm = g.SK && g.SK.roadMatch;
  const rows = [].concat(Array.isArray(d.erp_sites) ? d.erp_sites : [],
    Array.isArray(d.dd_sites) ? d.dd_sites : []);
  ROAD_PAIRS_CACHE = { a: d.erp_sites, b: d.dd_sites, pairs: rm ? rm.pairsOf(rows) : null };
  return ROAD_PAIRS_CACHE.pairs;
};

const orgOk = (r) => {
  const { org, site } = dash.params();
  if (!org) return true;
  if (site) return true;
  if (r.org === org) return true;
  // Le menu emet le NOM LONG de la route ; les doleances, le suivi
  // environnemental et les registres preteurs ecrivent le code court
  // ('LCCH') ou une abreviation ('Sokoto Badagry'). sameRoad -- la table
  // d equivalences que les registres eux-memes affirment, celle du menu --
  // relie ces ecritures ; sans elle ces registres restaient muets sous le
  // filtre Projet pendant que la clinique repondait.
  const g = (typeof window !== 'undefined' ? window : globalThis);
  if (g.SK && g.SK.roadMatch && g.SK.roadMatch.sameRoad(r, org, roadPairs())) return true;
  // Les releves ventiles PAR CHANTIER (clinique, registre des chantiers)
  // portent l organisation ("Hitech Construction"), jamais la route :
  // r.org === org n etait donc jamais vrai sous un filtre Projet, toutes
  // leurs lignes tombaient, et les cartes OHS s eteignaient pendant que
  // l effectif (passe par filter_scope et roadKeys) repondait -- la meme
  // page se contredisait. Une route atteint donc ses chantiers rattaches,
  // comme pour l effectif. Ce qu elle ne ventile pas -- le rapport HSE
  // mensuel, une ligne entreprise sans chantier -- reste dehors, et les
  // cartes de compteurs impriment deja la couverture atteinte.
  const keys = roadKeys();
  return keys ? keys.has(r.site) : false;
};

// What the current filter means for the grievance register, for the host app.
// The External Grievances tab is not drawn in this frame at all: the app cuts
// the frame under the tab strip and renders the Grievance Tracker there, so it
// has to be told what is selected or it filters independently of everything
// else on the page.
//
// Sections by NAME, because the tracker's own filters are project and
// sub-section and it already holds the id list. 'reaches' is false when the
// selection touches no section at all — a contractor yard the place map has
// not placed, say — so the tracker can show nothing rather than everything.
if (typeof window !== 'undefined') {
  window.SK = window.SK || {};
  window.SK.grievanceScope = () => {
    const { org, site } = dash.params();
    const d = window.SK_DATA || {};
    const dd = Array.isArray(d.dd_sites) ? d.dd_sites : [];
    const keys = siteKeys();
    const rows = keys
      ? dd.filter((r) => keys.has(r.site))
      : (org ? dd.filter((r) => r.org === org) : []);
    const first = rows[0];
    return {
      filtered: !!(org || site),
      reaches: rows.length > 0,
      project: first ? (first.org_name || first.org) : null,
      sections: rows.map((r) => r.site_name),
    };
  };

  // What one selected place can honestly report, for the Places map's panel.
  //
  // Read AFTER the caller has set the filter: dash.setParams() clears the calc
  // cache synchronously and dash.data() recomputes on demand, so a snapshot
  // taken in the same tick is already the new selection's.
  //
  // Every block is either real figures or an explicit null, and the null cases
  // are the point. Under a yard that filed no medical report the clinic block
  // is null rather than a row of zeros, and under a yard the place map has not
  // placed the community block is null rather than "0 open, 0 overdue" -- which
  // would read as a clean record for 48 of the 65.
  //
  // Nothing company-wide is included. Safety, carbon, diesel, water, waste,
  // noise, dust, lost working days and the lender obligations exist only as
  // company totals or whole-section figures, so under a single pin they would
  // each be a figure with nothing behind it.
  // Does this site code fall inside the current selection, once the place map
  // has widened it? Raw code equality dimmed every bar on the by-site charts
  // whenever a yard was selected, because those rows are keyed on sections.
  window.SK.siteCovers = (code) => { const k = siteKeys(); return !k || k.has(code); };

  window.SK.yardSnapshot = () => {
    const { org, site, period } = dash.params();
    const get = (id) => { const r = dash.data(id); return r && r.status === 'ok' ? r.data : null; };
    const one = (id) => { const d = get(id); return Array.isArray(d) ? (d[0] || null) : (d || null); };

    const scope = one('filter_scope') || {};
    const d = window.SK_DATA || {};

    // Did this selection actually file a medical report? Asked of the register
    // rather than inferred from the figures, because "reported nothing" and
    // "reported nothing happened" are different answers and only the register
    // can tell them apart.
    const ohs = Array.isArray(d.ohs_month) ? d.ohs_month : [];
    const keys = siteKeys();
    const ohsRows = ohs.filter((r) => (keys ? keys.has(r.site) : true)
      && r.ohs_status === 'approved');

    // The current window is the first of the period calc's windows.
    const windows = get('health') || [];
    const clinic = ohsRows.length ? (windows[0] || null) : null;

    const covers = !!scope.covers_community;
    const grievances = covers ? one('grievance_now') : null;
    const community = covers ? one('community_kpis') : null;

    return {
      filter: { org: org || null, site: site || null, period: period || null },
      site_name: scope.site_name || null,
      covers_operational: !!scope.covers_operational,
      covers_community: covers,
      // Summed over the yards the filter reaches, which is 1 for a yard.
      headcount: scope.site_headcount == null ? null : scope.site_headcount,
      headcount_month: (() => {
        const m = Array.isArray(d.hr_month) ? d.hr_month : [];
        const last = m.length ? m[m.length - 1] : null;
        return last ? (last.month || null) : null;
      })(),
      clinic,
      clinic_reported: ohsRows.length > 0,
      clinic_month: ohsRows.length ? ohsRows.map((r) => r.month).sort().pop() : null,
      grievances,
      community,
      // The sections those grievance figures are actually drawn from, so the
      // panel can say whose numbers they are instead of implying the yard's.
      grievance_sections: covers ? window.SK.grievanceScope().sections : [],
    };
  };
}

// The predicate every calc uses. Null keys means nothing is filtered.
const siteOk = (r) => { const k = siteKeys(); return !k || k.has(r.site); };

dash.calc('period', {
  title: 'Reporting window',
  description: 'The months covered by the chosen period, and the window they are compared with. The latest month is the last month reported — from the ERP monthly report, or from the grievances when the ERP is not connected.',
  inputs: ['erp_site_month', 'dd_grievances', 'scope', 'ohs_month', 'hr_month', 'hse_month'],
  fn: (erpMonths, grievances, scope, ohs, hr, hse) => {
    const period = dash.params().period || 'ytd';
    // The clock used to come from the ERP alone, so with the ERP not connected
    // every period-based figure on the page silently went blank -- including
    // the grievance KPIs, which have nothing to do with the ERP. Fall back to
    // the latest month that has any data at all, then to the snapshot date.
    // The latest month ANY register reached, not the first one that happens to
    // have rows. As a fallback chain this silently clipped the window to the
    // health report's month and dropped November's grievances out of the YTD
    // closure rate -- one system's reporting lag quietly editing another's KPI.
    const latest = d3.max([
      d3.max(erpMonths || [], (r) => r.month),
      d3.max(ohs || [], (r) => r.month),
      d3.max(hr || [], (r) => r.month),
      d3.max(hse || [], (r) => r.month),
      d3.max(grievances || [], (r) => (r.received_on || '').slice(0, 7)),
      ((scope || [])[0] || {}).as_of?.slice(0, 7),
    ].filter(Boolean));
    if (!latest) return [];
    const [y, m] = latest.split('-').map(Number);
    const ym = (yy, mm) => new Date(Date.UTC(yy, mm - 1, 1)).toISOString().slice(0, 7);
    const mon = (s) => d3.utcFormat('%b')(new Date(s + '-01T00:00:00Z'));
    const label = (a, b) => (a === b ? `${mon(a)} ${a.slice(0, 4)}`
      : a.slice(0, 4) === b.slice(0, 4) ? `${mon(a)}–${mon(b)} ${b.slice(0, 4)}` : `${mon(a)} ${a.slice(0, 4)}–${mon(b)} ${b.slice(0, 4)}`);
    let cur, prev, name;
    // An EXPLICIT period -- a month, quarter or year the reader named -- as
    // opposed to one measured back from the latest month. Relative periods are
    // fine for a glance and useless for a question: "Quarter" cannot say which
    // quarter, and because it takes the last COMPLETED one it can never contain
    // the latest month reported.
    const pick = /^([mqy]):(.+)$/.exec(period);
    const kind = pick ? pick[1] : '';
    const arg = pick ? pick[2] : '';
    if (kind === 'm' && /^\d{4}-(0[1-9]|1[0-2])$/.test(arg)) {
      const [py, pm] = arg.split('-').map(Number);
      cur = [arg, arg];
      prev = [ym(py, pm - 1), ym(py, pm - 1)];
      name = label(arg, arg);
    } else if (kind === 'q' && /^\d{4}-[1-4]$/.test(arg)) {
      const [py, pq] = arg.split('-').map(Number);
      const e = pq * 3;
      cur = [ym(py, e - 2), ym(py, e)];
      prev = [ym(py, e - 5), ym(py, e - 3)];
      name = 'Q' + pq + ' ' + py;
    } else if (kind === 'y' && /^\d{4}$/.test(arg)) {
      const py = Number(arg);
      cur = [ym(py, 1), ym(py, 12)];
      prev = [ym(py - 1, 1), ym(py - 1, 12)];
      name = String(py);
    } else if (period === 'month') {
      cur = [latest, latest]; prev = [ym(y, m - 1), ym(y, m - 1)]; name = 'Latest month';
    } else if (period === 'quarter') {
      const e = m - (m % 3); cur = [ym(y, e - 2), ym(y, e)]; prev = [ym(y, e - 5), ym(y, e - 3)];
      name = 'Latest full quarter';
    } else if (period === 'r12') {
      cur = [ym(y, m - 11), latest]; prev = [ym(y, m - 23), ym(y, m - 12)]; name = 'Last 12 months';
    } else {
      cur = [ym(y, 1), latest]; prev = [ym(y - 1, 1), ym(y - 1, m)]; name = 'This year to date';
    }
    return [
      // `name` is what the control, the scope bar and the PDF cover all print, so
      // the period is described in one place rather than read off a button.
      { window: 'current', from: cur[0], to: cur[1], label: label(cur[0], cur[1]), name },
      { window: 'previous', from: prev[0], to: prev[1], label: label(prev[0], prev[1]), name: null },
    ];
  },
});

dash.calc('scope', {
  title: 'Snapshot date',
  description: 'The as-of date of open items, workforce and open grievances.',
  inputs: ['asof'],
  fn: (asof) => [{ as_of: (asof || [])[0] ? asof[0].as_of : null }],
});

/* ------------------------------------------------------------------ safety (ERP HSE) */

// ---------------------------------------------------------------------------
// Which periods the registers can actually answer, and what each one holds.
//
// A reader should be able to see what is in a period BEFORE choosing it, rather
// than pick one and discover four blank tabs. The registers are very unevenly
// covered -- the grievance register carries nearly two years of dated rows
// while safety, workforce and health each hold a single month, and not the same
// month -- so a period that looks ordinary can be answerable by one register
// only. That is exactly the kind of silence this dashboard exists not to keep.
//
// There is no week here, and there cannot be. Nothing in the system stores a
// week: the HSE weekly reports are transcribed into hseMonthly.js as one block
// per month, and only grievances carry a date at all.
// ---------------------------------------------------------------------------
dash.calc('period_options', {
  title: 'Choosable periods',
  description: 'Every month, quarter and year any register reaches, newest first, each with the registers that cover it and the number of grievances received in it. Used to build the period picker; nothing on the page is computed from it.',
  inputs: ['erp_site_month', 'dd_grievances', 'ohs_month', 'hr_month', 'hse_month'],
  fn: (erpMonths, grievances, ohs, hr, hse) => {
    const cover = new Map();
    const add = (mo, who) => {
      if (!mo) return;
      if (!cover.has(mo)) cover.set(mo, new Set());
      cover.get(mo).add(who);
    };
    (erpMonths || []).forEach((r) => add(r.month, 'ERP'));
    (hse || []).forEach((r) => add(r.month, 'safety & environment'));
    (hr || []).forEach((r) => add(r.month, 'workforce'));
    (ohs || []).forEach((r) => add(r.month, 'health'));
    const griev = new Map();
    (grievances || []).forEach((r) => {
      const mo = (r.received_on || '').slice(0, 7);
      if (!mo) return;
      griev.set(mo, (griev.get(mo) || 0) + 1);
      add(mo, 'grievances');
    });

    const months = [...cover.keys()].sort();
    if (!months.length) return [];

    const mon = (s) => d3.utcFormat('%b')(new Date(s + '-01T00:00:00Z'));
    // What a period holds, in the page's own words. Registers first, then the
    // grievance count, because a count of zero grievances in a month the
    // register does cover is a measurement and belongs on the label.
    const holds = (ms) => {
      const regs = new Set();
      let g = 0;
      let gMonths = 0;
      ms.forEach((mo) => {
        (cover.get(mo) || new Set()).forEach((w) => { if (w !== 'grievances') regs.add(w); });
        if (griev.has(mo)) { g += griev.get(mo); gMonths += 1; }
      });
      const parts = [...regs];
      if (gMonths) parts.push(g + (g === 1 ? ' grievance' : ' grievances'));
      return parts.join(' \u00b7 ');
    };

    const rows = [];
    // Newest first: the question is nearly always about the recent past.
    months.slice().reverse().forEach((mo) => {
      rows.push({
        key: 'm:' + mo, kind: 'month',
        name: mon(mo) + ' ' + mo.slice(0, 4),
        group: 'A month',
        holds: holds([mo]),
        covered: (cover.get(mo) || new Set()).size,
      });
    });
    const quarters = new Map();
    months.forEach((mo) => {
      const [yy, mm] = mo.split('-').map(Number);
      const q = yy + '-' + Math.ceil(mm / 3);
      if (!quarters.has(q)) quarters.set(q, []);
      quarters.get(q).push(mo);
    });
    [...quarters.keys()].sort().reverse().forEach((q) => {
      const ms = quarters.get(q);
      rows.push({
        key: 'q:' + q, kind: 'quarter',
        name: 'Q' + q.split('-')[1] + ' ' + q.split('-')[0],
        group: 'A quarter',
        holds: holds(ms),
        covered: ms.length,
      });
    });
    const years = new Map();
    months.forEach((mo) => {
      const yy = mo.slice(0, 4);
      if (!years.has(yy)) years.set(yy, []);
      years.get(yy).push(mo);
    });
    [...years.keys()].sort().reverse().forEach((yy) => {
      rows.push({
        key: 'y:' + yy, kind: 'year',
        name: yy,
        group: 'A year',
        holds: holds(years.get(yy)),
        covered: years.get(yy).length,
      });
    });
    return rows;
  },
});

dash.calc('safety', {
  title: 'Safety: period KPIs',
  description: 'KPIs 1–5, 11–13, 25, 26 and 31 for the period and the comparison window. LTIFR = LTI × 1,000,000 ÷ manhours; TRIR = TRI × 200,000 ÷ manhours.',
  inputs: ['erp_site_month', 'period', 'hse_month'],
  fn: (erpRows, period, hseRows) => {
    const { org, site } = dash.params();
    // The ERP's per-site monthly file is not connected; the weekly HSE
    // reports are, as a company total with no site against them. Prefer the
    // per-site file so nothing changes here once the ERP arrives.
    const rows = (erpRows && erpRows.length) ? erpRows : (hseRows || []);
    return (period || []).map((w) => {
      const rs = rows.filter((r) => orgOk(r) && siteOk(r) && r.month >= w.from && r.month <= w.to);
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      const mh = sum('manhours');
      // The weekly reports print LTIFR and TRIR themselves, and their two
      // manhours figures contradict each other, so a derived rate would be
      // divided by a denominator the source does not agree on. Take the
      // reported rate where there is exactly one report in the window;
      // otherwise derive, which needs a manhours figure to be trustworthy.
      const reported = (f) => (rs.length === 1 && rs[0][f] !== null && rs[0][f] !== undefined ? +rs[0][f] : null);
      const rate = (f, incidents, k) => {
        const r = reported(f);
        if (r !== null) return r;
        return mh ? Math.round((incidents * k / mh) * 100) / 100 : null;
      };
      return {
        window: w.window, label: w.label, manhours: mh, lti: sum('lti'), tri: sum('tri'),
        ltifr: rate('ltifr', sum('lti'), 1e6), trir: rate('trir', sum('tri'), 2e5),
        fatalities: sum('fatalities'), near_misses: sum('near_misses'), hpi: sum('hpi'),
        trainings: sum('trainings'), persons_trained: sum('persons_trained'), inspections: sum('inspections'),
      };
    });
  },
});

dash.calc('safety_months', {
  title: 'Safety: by month',
  description: 'Safety KPIs for each of the 12 months to the end of the period. LTIFR and TRIR are the rates of each month.',
  inputs: ['erp_site_month', 'period'],
  fn: (rows, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const [y, m] = cur.to.split('-').map(Number);
    return d3.range(11, -1, -1).map((k) => {
      const mo = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      const rs = rows.filter((r) => r.month === mo && orgOk(r) && siteOk(r));
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      const mh = sum('manhours');
      return {
        month: mo, manhours: mh, lti: sum('lti'), tri: sum('tri'),
        ltifr: mh ? Math.round((sum('lti') * 1e6 / mh) * 100) / 100 : null, trir: mh ? Math.round((sum('tri') * 2e5 / mh) * 100) / 100 : null,
        fatalities: sum('fatalities'), near_misses: sum('near_misses'), hpi: sum('hpi'),
        trainings: sum('trainings'), persons_trained: sum('persons_trained'), inspections: sum('inspections'),
      };
    });
  },
});

dash.calc('safety_now', {
  title: 'Safety: open items now',
  description: 'KPIs 10, 17, 18, 20 and 21 on the as-of date. Days since last LTI count from the most recent LTI in the filters (or the site start where none is recorded).',
  inputs: ['erp_sites'],
  fn: (sites) => {
    const { org, site } = dash.params();
    const rs = sites.filter((s) => orgOk(s) && siteOk(s));
    if (!rs.length) return [];
    const day = (d) => Date.parse(d + 'T00:00:00Z');
    // A column no site carries is unknown, not zero. The register holds
    // nulls for all of these today, and `|| 0` turned that into four cards
    // reporting a clean sheet.
    const sum = (f) => (rs.some((x) => x[f] !== null && x[f] !== undefined)
      ? d3.sum(rs, (x) => +x[f] || 0)
      : null);
    const since = rs.filter((x) => (x.last_lti_date || x.site_start) && x.as_of);
    return [{
      days_since_lti: since.length
        ? d3.min(since, (x) => Math.round((day(x.as_of) - day(x.last_lti_date || x.site_start)) / 864e5))
        : null,
      open_high_risk: sum('open_high_risk'), grade_a_to_notify: sum('grade_a_to_notify'),
      ca_open: sum('ca_open'), ca_overdue: sum('ca_overdue'),
    }];
  },
});

dash.calc('safety_sites', {
  title: 'Safety: by site',
  description: 'For each site of the organisation chosen (all sites if none): LTIFR in the period, days since last LTI, and open items on the as-of date.',
  inputs: ['ohs_month', 'erp_sites', 'period'],
  fn: (rows, sites, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org } = dash.params();
    const day = (d) => Date.parse(d + 'T00:00:00Z');
    const num = (v) => (v === null || v === undefined || v === '' ? null : +v);
    return sites.filter((s) => siteOfOrg(s, org)).map((s) => {
      const rs = rows.filter((r) => r.site === s.site && r.month >= cur.from && r.month <= cur.to);
      const mh = d3.sum(rs, (r) => +r.manhours || 0), lti = d3.sum(rs, (r) => +r.lti || 0);
      // Null, not zero, wherever the register holds nothing. The site register
      // carries no site_start and no last_lti_date, so this used to come out
      // as NaN and the open-item columns as a coerced 0.
      const anchorDay = s.last_lti_date || s.site_start;
      return {
        site: s.site, site_name: s.site_name, site_type: s.site_type, ltifr: mh ? Math.round((lti * 1e6 / mh) * 100) / 100 : null,
        days_since_lti: anchorDay && s.as_of ? Math.round((day(s.as_of) - day(anchorDay)) / 864e5) : null,
        open_high_risk: num(s.open_high_risk), grade_a_to_notify: num(s.grade_a_to_notify),
        ca_overdue: num(s.ca_overdue), ca_open: num(s.ca_open),
      };
      // A site with nothing measured is not a site reporting zero. Walking the
      // register and emitting a row each drew 65 zero bars on an empty tab.
    }).filter((r) => r.ltifr !== null || r.days_since_lti !== null
      || r.open_high_risk || r.grade_a_to_notify || r.ca_overdue || r.ca_open);
  },
});

/* ------------------------------------------------------------------ health (ERP OHS) */
dash.calc('health', {
  title: 'Health: period KPIs',
  description: 'KPIs 41–45, 47 and 48 from approved monthly medical reports for the period and the comparison window; KPI 52 (ambulance items not OK) for the last month of each window. Occupational disease and ambulance items are stated company-wide in the reports and carried on no yard, so the report\'s own figure is used where it gives one — and withheld when the page is filtered to a single yard, which it does not describe.',
  inputs: ['ohs_month', 'period', 'ohs_totals'],
  fn: (rows, period, totals) => {
    const { org, site } = dash.params();
    const scoped = rows.filter((r) => orgOk(r) && siteOk(r));
    return (period || []).map((w) => {
      const inWindow = scoped.filter((r) => r.month >= w.from && r.month <= w.to);
      // A company total belongs to the company. Filtered to one yard it is not
      // that yard's figure, so it is not offered.
      //
      // Nor does it belong to another organisation. `!site` alone let the
      // Organisation filter through: picking a highway client emptied every
      // measured figure on the card -- consultations, ambulance, all of it --
      // and left Hitech's 28 occupational diseases sitting there alone, read
      // as that client's. The company figure is only offered while the window
      // still holds the reports it was summed from.
      // !org aussi : orgOk laisse desormais passer les lignes de chantier
      // sous un filtre Projet, donc inWindow n est plus vide et le repli
      // entreprise (maladies professionnelles, ambulances) ressortirait un
      // chiffre societe sous le nom d une route.
      const companyView = !site && !org && inWindow.length > 0;
      const rs = inWindow.filter((r) => r.ohs_status === 'approved');
      // "The last month of the window" means the last month that REPORTED in
      // it. The window now runs to the latest month any register reached, so
      // it can end after the last medical report and w.to would match nothing.
      const lastReported = d3.max(inWindow, (r) => r.month);
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      const inspected = scoped.filter((r) => r.month === lastReported && r.ohs_status !== 'missing'
        && r.ohs_ambulance_items_nok !== null && r.ohs_ambulance_items_nok !== undefined);
      const attributableAmb = inspected.length
        ? d3.sum(inspected, (r) => +r.ohs_ambulance_items_nok || 0) : null;
      return {
        window: w.window, label: w.label, consultations: sum('ohs_consultations'), referrals: sum('ohs_referrals'),
        // Adding three nulls gives 0, which would put one measured-looking
        // figure back on an otherwise empty card.
        recorded_injuries: rs.length
          ? sum('ohs_minor_injuries') + sum('ohs_major_injuries') + sum('ohs_fatalities')
          : null,
        fatalities: sum('ohs_fatalities'), major_injuries: sum('ohs_major_injuries'), lost_working_days: sum('ohs_lost_working_days'),
        // Stated company-wide in the report and carried on no row, so the
        // per-yard sum is null and the report's own figure is used instead.
        occupational_diseases: (() => {
          const perYard = sum('ohs_occupational_diseases');
          if (perYard !== null) return perYard;
          if (!companyView) return null;
          const said = (totals || []).filter((t) => t.month >= w.from && t.month <= w.to
            && t.occupational_diseases !== null && t.occupational_diseases !== undefined);
          return said.length ? d3.sum(said, (t) => +t.occupational_diseases || 0) : null;
        })(),
        // Only the yards whose ambulance was actually inspected this month.
        ambulance_items_nok_attributable: attributableAmb,
        // What the month's report says was flagged, which is the measured
        // figure. November flags 27 across four yards and gives the split for
        // one; showing the 2 that can be pinned to a yard would read as a
        // near-clean fleet. Falls back to the attributable sum for a month
        // whose report states no total of its own, which is how October works.
        ambulance_items_nok: (() => {
          if (!companyView) return attributableAmb;
          const said = (totals || []).find((t) => t.month === lastReported
            && t.ambulance_items_nok !== null && t.ambulance_items_nok !== undefined);
          return said ? +said.ambulance_items_nok : attributableAmb;
        })(),
        ambulance_items_nok_is_company: companyView && (totals || []).some((t) => t.month === lastReported
          && t.ambulance_items_nok !== null && t.ambulance_items_nok !== undefined),
        ambulance_sites_flagged: (() => {
          if (!companyView) return null;
          const said = (totals || []).find((t) => t.month === lastReported);
          return said && said.ambulance_sites_flagged ? said.ambulance_sites_flagged : null;
        })(),
        ambulance_inspected: scoped.filter((r) => r.month === lastReported
          && r.ohs_ambulance_items_nok !== null && r.ohs_ambulance_items_nok !== undefined).length,
      };
    });
  },
});

dash.calc('health_months', {
  title: 'Health: by month',
  description: 'Clinic KPIs from approved medical reports for each of the 12 months to the end of the period.',
  inputs: ['ohs_month', 'period'],
  fn: (rows, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const [y, m] = cur.to.split('-').map(Number);
    return d3.range(11, -1, -1).map((k) => {
      const mo = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      const rs = rows.filter((r) => r.month === mo && r.ohs_status === 'approved' && orgOk(r) && siteOk(r));
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      return {
        month: mo, consultations: sum('ohs_consultations'), referrals: sum('ohs_referrals'),
        // Adding three nulls gives 0, which would put one measured-looking
        // figure back on an otherwise empty card.
        recorded_injuries: rs.length
          ? sum('ohs_minor_injuries') + sum('ohs_major_injuries') + sum('ohs_fatalities')
          : null, major_injuries: sum('ohs_major_injuries'),
      };
    });
  },
});

dash.calc('health_sites', {
  title: 'Health: by yard',
  description: 'For each yard that reported: clinic consultations, injuries, referrals in the period, and ambulance checklist items not OK at its last inspection. Yards that did not report are not listed -- an empty row would read as a quiet month rather than a missing return.',
  inputs: ['ohs_month', 'erp_sites', 'period'],
  fn: (rows, sites, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org } = dash.params();
    const meta = new Map(sites.map((s) => [s.site, s]));
    // 'ambulance_only' is a yard whose ambulance was inspected in a month it
    // filed no medical report -- Lagga Yard in November. Excluding it dropped
    // a yard that WAS checked out of the by-yard chart while its inspection
    // still counted in the company figure above, so the chart showed nine
    // yards for ten inspections. Its medical columns are null in the source
    // and stay null here; only the ambulance column has anything to say.
    const inScope = rows.filter((r) => orgOk(r) && siteOk(r)
      && r.month >= cur.from && r.month <= cur.to
      && (r.ohs_status === 'approved' || r.ohs_status === 'ambulance_only'));
    // Grouped by the yards that actually reported, not walked down the whole
    // register: 35 of the 55 yards filed nothing this month, and a row of
    // zeros for each of them would read as 35 quiet months.
    return d3.groups(inScope, (r) => r.site).map(([code, rs]) => {
      // Likewise per yard: the yard's own last reported month, not the last
      // month of a window that may run past every medical report.
      const last = rs.find((r) => r.month === d3.max(rs, (x) => x.month));
      const has = (f) => rs.some((r) => r[f] !== null && r[f] !== undefined);
      const sum = (f) => (has(f) ? d3.sum(rs, (r) => +r[f] || 0) : null);
      return {
        site: code,
        site_name: (meta.get(code) || {}).site_name || (rs[0] || {}).site_name || code,
        site_type: (meta.get(code) || {}).site_type || '',
        consultations: sum('ohs_consultations'),
        injuries: has('ohs_minor_injuries')
          ? d3.sum(rs, (r) => (+r.ohs_minor_injuries || 0) + (+r.ohs_major_injuries || 0) + (+r.ohs_fatalities || 0))
          : null,
        major_injuries: sum('ohs_major_injuries'),
        fatalities: sum('ohs_fatalities'),
        referrals: sum('ohs_referrals'),
        lost_working_days: sum('ohs_lost_working_days'),
        occupational_diseases: sum('ohs_occupational_diseases'),
        // Null, not zero, when this yard's ambulance was never inspected.
        ambulance_items_nok: last && last.ohs_ambulance_items_nok !== null
          && last.ohs_ambulance_items_nok !== undefined ? +last.ohs_ambulance_items_nok : null,
      };
    }).sort((a, b) => d3.descending(a.consultations, b.consultations));
  },
});

/* ------------------------------------------------------------------ environment (ERP ESG rows, DD Tracker monitoring) */
dash.calc('environment', {
  title: 'Environment: period KPIs',
  description: 'Carbon footprint (KPIs 35 and 36: diesel × diesel factor, grid kWh × grid factor) and the ESG rows of the weekly HSE reports (KPI 37) for the period and the comparison window. Noise and dust are averaged.',
  inputs: ['erp_site_month', 'period', 'targets_factors', 'hse_month'],
  fn: (erpRows, period, refs, hseRows) => {
    const { org, site } = dash.params();
    // Same fallback as safety: the resource rows of the weekly HSE reports.
    const rows = (erpRows && erpRows.length) ? erpRows : (hseRows || []);
    const factor = (k) => +((refs.find((r) => r.key === k) || {}).value || 0);
    return (period || []).map((w) => {
      const rs = rows.filter((r) => orgOk(r) && siteOk(r) && r.month >= w.from && r.month <= w.to);
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      // +null is 0, so a mean taken over the raw rows published "0 dB" for a
      // month that reported no noise at all. Average only the rows that
      // carry the column; a column no row carries is unknown.
      const avg = (f) => {
        const vs = rs.map((r) => (r[f] === null || r[f] === undefined ? NaN : +r[f])).filter((v) => Number.isFinite(v));
        return vs.length ? Math.round(d3.mean(vs) * 10) / 10 : null;
      };
      // Math.round(null * x) is 0, so the derived figures need the same
      // guard as the sums they are built from.
      const derive = (v, f) => (v === null ? null : Math.round(f(v)));
      // Scope 1 as the contractor's own report printed it; the diesel
      // derivation only when the report does not carry the figure.
      const scope1Reported = sum('scope1_reported');
      return {
        window: w.window, label: w.label,
        scope1: scope1Reported !== null ? Math.round(scope1Reported) : derive(sum('diesel_l'), (v) => v * factor('diesel_factor')),
        scope2: derive(sum('electricity_kwh'), (v) => v * factor('grid_factor')),
        diesel_l: sum('diesel_l'), electricity_kwh: sum('electricity_kwh'),
        water_m3: derive(sum('water_l'), (v) => v / 1000),
        haz_waste_kg: sum('haz_waste_kg'), nonhaz_waste_kg: sum('nonhaz_waste_kg'), effluent_m3: sum('effluent_m3'),
        vegetation_m2: sum('vegetation_m2'), noise_db: avg('noise_db'), dust_pm: avg('dust_pm'),
      };
    });
  },
});

dash.calc('environment_months', {
  title: 'Environment: by month',
  description: 'Scope 1 and 2 emissions and the main ESG rows for each of the 12 months to the end of the period.',
  inputs: ['erp_site_month', 'period', 'targets_factors'],
  fn: (rows, period, refs) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const factor = (k) => +((refs.find((r) => r.key === k) || {}).value || 0);
    const [y, m] = cur.to.split('-').map(Number);
    return d3.range(11, -1, -1).map((k) => {
      const mo = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      const rs = rows.filter((r) => r.month === mo && orgOk(r) && siteOk(r));
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      // Math.round(null * x) is 0. Without this guard every month with no row
      // published a zero, and with the ERP not connected that was twelve zero
      // bars of carbon on a chart a lender reads as performance.
      const derive = (f, g) => { const v = sum(f); return v === null ? null : Math.round(g(v)) / 10; };
      return {
        month: mo,
        scope1: derive('diesel_l', (v) => v * factor('diesel_factor') * 10),
        scope2: derive('electricity_kwh', (v) => v * factor('grid_factor') * 10),
        diesel_l: sum('diesel_l'), electricity_kwh: sum('electricity_kwh'),
        water_m3: (() => { const v = sum('water_l'); return v === null ? null : Math.round(v / 1000); })(),
        haz_waste_kg: sum('haz_waste_kg'), nonhaz_waste_kg: sum('nonhaz_waste_kg'),
      };
    });
  },
});

dash.calc('environment_sites', {
  title: 'Environment: ESG rows by site (KPI 37)',
  description: 'Every ESG row of the weekly HSE reports for each site of the organisation chosen, in the period: quantities added up, noise and dust averaged; carbon from the catalogue factors.',
  inputs: ['erp_site_month', 'erp_sites', 'period', 'targets_factors'],
  fn: (rows, sites, period, refs) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org } = dash.params();
    const factor = (k) => +((refs.find((r) => r.key === k) || {}).value || 0);
    return sites.filter((s) => siteOfOrg(s, org)).map((s) => {
      const rs = rows.filter((r) => r.site === s.site && r.month >= cur.from && r.month <= cur.to);
      // No rows in this window means the figure is unknown, not zero: a 0 here
      // reads as "no fatalities" when it means "nothing reported". And a
      // column that no row carries is equally unknown -- the October reports
      // give no lost working days at all, which must not sum to a tidy zero.
      const sum = (f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
        ? d3.sum(rs, (r) => +r[f] || 0)
        : null);
      const avg = (f) => (rs.length ? Math.round(d3.mean(rs, (r) => +r[f]) * 10) / 10 : null);
      return {
        site: s.site, site_name: s.site_name, site_type: s.site_type,
        // Math.round(null * x) is 0, so the derived figures need the same
        // guard as the sums they are built from.
        scope1: rs.length ? Math.round(sum('diesel_l') * factor('diesel_factor')) : null,
        scope2: rs.length ? Math.round(sum('electricity_kwh') * factor('grid_factor')) : null,
        diesel_l: sum('diesel_l'), electricity_kwh: sum('electricity_kwh'),
        water_m3: rs.length ? Math.round(sum('water_l') / 1000) : null,
        haz_waste_kg: sum('haz_waste_kg'), nonhaz_waste_kg: sum('nonhaz_waste_kg'), effluent_m3: sum('effluent_m3'),
        vegetation_m2: sum('vegetation_m2'), noise_db: avg('noise_db'), dust_pm: avg('dust_pm'),
      };
    }).filter((r) => r.diesel_l || r.electricity_kwh || r.water_m3);
  },
});

// La limite se redige a partir de ce qui existe vraiment. Interpoler un
// limit_max absent donnait "5 - null" a l'ecran pour l'oxygene dissous,
// qui est un plancher et n'a pas de plafond ; une unite absente donnait
// "<= 45 null" sur toute la nappe et le bruit.
const limitText = (r) => {
  const u = r.unit ? ' ' + r.unit : '';
  const lo = r.limit_min === null || r.limit_min === undefined ? null : r.limit_min;
  const hi = r.limit_max === null || r.limit_max === undefined ? null : r.limit_max;
  if (lo !== null && hi !== null) return lo + '\u2013' + hi + u;
  if (hi !== null) return '\u2264 ' + hi + u;
  if (lo !== null) return '\u2265 ' + lo + u;
  return null;
};

// Une baseline que personne n'a jugee n'est pas une baseline fiable : elle
// est non evaluee. Les faire tomber sur 'yes' affichait six parametres sans
// aucun chiffre de reference comme credibles.
const trustText = (c) => (c === 'No' ? 'no' : c === 'Doubtful' ? 'doubtful' : c === 'Yes' ? 'yes' : 'not assessed');

// --------------------------------------------------------------------------
// Mieux ou pire que la ligne de base ESIA.
//
// Le depot ne sait le SENS d'aucun parametre: rien ne dit qu'une hausse est
// mauvaise. Le seul fragment est FLOOR_PARAMS cote serveur, deux orthographes
// pour l'oxygene dissous. Ecrire "mieux" ou "pire" sans cette connaissance
// serait inventer la moitie des lignes: sur 64 parametres, 39 n'ont aucune
// limite, 30 ont une reference que le fichier ESIA juge douteuse ou fausse,
// et l'un a une etendue reduite a un point.
//
// Cette fonction separe donc deux choses que l'ecran confondait:
//   position -- un FAIT: au-dessus, en dessous, ou dans l'etendue. Toujours
//               affiche, en gris, sans jugement.
//   verdict  -- un JUGEMENT: mieux, pire, inchange. N'est ecrit que lorsque
//               les cinq conditions sont reunies, et sinon remplace par un
//               tiret ET par le motif, en toutes lettres.
//
// Le sens est deduit des bornes reglementaires: un parametre qui n'a qu'un
// plafond empire en montant, un parametre qui n'a qu'un plancher empire en
// descendant. Un parametre encadre des deux cotes n'a pas UNE bonne
// direction, il a une bonne plage: le pH qui s'ecarte est mauvais dans les
// deux sens. C'est une INFERENCE sur la conformite, pas une connaissance du
// sens de l'ecart; elle sera remplacee, pas consolidee, le jour ou
// env_parameters portera une colonne adverse_direction remplie a la main.
const SENS_INCONNU = 'direction of harm not known';
function baselineVerdict(value, bmin, bmax, limitMin, limitMax, confidence) {
  const vide = { position: null, verdict: null, tone: null, why: null };
  if (value === null || value === undefined || !isFinite(value)) {
    return { ...vide, why: 'no reading' };
  }
  // 1. Pas de chiffre de reference: rien a comparer. Jamais "inside" par
  //    defaut -- ce serait une affirmation.
  if (bmin === null || bmin === undefined || bmax === null || bmax === undefined) {
    return { ...vide, why: 'no ESIA figure' };
  }
  // 2. Un zero la ou la reference est strictement positive. L'importeur ne
  //    saute une ligne que si TOUTES ses cases sont vides, donc un zero de
  //    remplissage pose a cote d'une vraie valeur est conserve tel quel, et la
  //    saisie enregistre un 0 tape dans la grille comme un 0. L'ancienne garde
  //    d'unite portait `mean !== 0`, si bien qu'une moyenne exactement nulle
  //    lui ECHAPPAIT et ressortait en "below" confiant: un parametre que
  //    personne n'a mesure s'affichait meilleur qu'avant travaux.
  if (value === 0 && bmin > 0) {
    return { ...vide, why: 'zero reported, not confirmed' };
  }
  // 3. Garde d'unite. Un ecart de plus de cent fois n'est pas un changement de
  //    l'environnement, c'est un desaccord d'unite: le CO est etiquete µg/m3 et
  //    saisi en mg/m3. La moitie basse est inutilisable quand bmin vaut 0 (4
  //    des 64 lignes), donc on se rabat alors sur bmax seul.
  const tropHaut = value > bmax * 100;
  const tropBas = bmin > 0 && value * 100 < bmin;
  if (tropHaut || tropBas) return { ...vide, why: 'unit mismatch' };

  // 3. La position est un fait: elle s'affiche meme quand le verdict reste
  //    vide. Un zero n'y echappe pas -- il est traite plus haut, par l'appelant,
  //    qui sait s'il s'agit d'une vraie mesure nulle ou d'un remplissage.
  const position = value > bmax ? 'above' : value < bmin ? 'below' : 'within';

  // 4. Le fichier ESIA rejette lui-meme cette reference: un "pire qu'avant"
  //    contre elle serait un changement qui n'a pas eu lieu.
  if (confidence === 'No') return { position, verdict: null, tone: null, why: 'baseline not credible' };

  // 5. Une etendue reduite a un point ne laisse aucune tolerance: toute mesure
  //    future en sortira, pour toujours.
  if (bmin === bmax) return { position, verdict: null, tone: null, why: 'baseline is a single point' };

  // 6. Le sens.
  const aPlafond = limitMax !== null && limitMax !== undefined;
  const aPlancher = limitMin !== null && limitMin !== undefined;
  const adverse = aPlafond && !aPlancher ? 'up' : aPlancher && !aPlafond ? 'down' : null;
  if (adverse === null) return { position, verdict: null, tone: null, why: SENS_INCONNU };

  // 7. Revenu dans l'etendue d'avant travaux n'est pas une victoire, c'est
  //    l'absence de changement. Gris, pas vert.
  if (position === 'within') return { position, verdict: 'as before', tone: null, why: null };

  const pire = (position === 'above') === (adverse === 'up');
  const verdict = pire ? 'worse than baseline' : 'better than baseline';
  // 8. Douteuse: on ne cache pas, on signale. Le mot reste, la couleur passe
  //    a l'ambre quel que soit le sens.
  if (confidence === 'Doubtful') return { position, verdict, tone: 'watch', why: 'doubtful baseline' };
  return { position, verdict, tone: pire ? 'bad' : 'ok', why: null };
}

dash.calc('monitoring', {
  title: 'Environment: monitoring campaigns (KPI 123)',
  description: 'Readings outside their limit values in each monitoring campaign up to the end of the period, for the filters. The last campaign is marked latest, the one before it before.',
  inputs: ['dd_env_monitoring', 'period'],
  fn: (readings, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const end = new Date(Date.UTC(+cur.to.slice(0, 4), +cur.to.slice(5, 7), 0)).toISOString().slice(0, 10);
    // La garde sur campaign_date etait implicite : null <= date est faux par
    // coercition, ce qui ecartait la baseline par accident plutot que par regle.
    const rs = readings.filter((r) => orgOk(r) && siteOk(r) && r.campaign_date && r.campaign_date <= end);
    const outside = (r) => (r.limit_max !== null && +r.value > +r.limit_max) || (r.limit_min !== null && +r.value < +r.limit_min);
    const camps = d3.groups(rs, (r) => r.campaign_date).sort((a, b) => d3.ascending(a[0], b[0]));
    return camps.map(([date, g], i) => ({
      // Seules les mesures qui ont une limite entrent au denominateur, sinon
      // le taux de depassement se dilue dans des mesures inscorables.
      campaign_date: date, readings: g.filter((r) => r.scorable !== false).length, exceedances: g.filter(outside).length,
      latest: i === camps.length - 1 ? 'yes' : i === camps.length - 2 ? 'before' : 'no',
    }));
  },
});

dash.calc('monitoring_exceedances', {
  title: 'Environment: readings outside limits, latest campaign',
  description: 'Each reading of the latest campaign up to the end of the period that is outside its limit value.',
  inputs: ['dd_env_monitoring', 'period'],
  fn: (readings, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const end = new Date(Date.UTC(+cur.to.slice(0, 4), +cur.to.slice(5, 7), 0)).toISOString().slice(0, 10);
    const rs = readings.filter((r) => orgOk(r) && siteOk(r) && r.campaign_date && r.campaign_date <= end);
    const latest = d3.max(rs, (r) => r.campaign_date);
    const outside = (r) => (r.limit_max !== null && +r.value > +r.limit_max) || (r.limit_min !== null && +r.value < +r.limit_min);
    return rs.filter((r) => r.campaign_date === latest && outside(r)).map((r) => ({
      // Le domaine entre dans la cle : les deux profondeurs de sol echantillonnent
      // les memes stations pour des parametres homonymes, et une ligne ecrasait l'autre.
      key: (r.domain || '') + ' · ' + r.station + ' · ' + r.parameter,
      parameter: r.parameter, station: r.station, domain: r.domain || null, value: +r.value,
      limit: limitText(r), unit: r.unit,
    }));
  },
});

dash.calc('monitoring_vs_baseline', {
  title: 'Environment: latest campaign against the ESIA baseline',
  description: 'For each parameter measured in the latest campaign up to the end of the period, the average read now beside the range the ESIA found before works began. Direction says whether it sits above, below or inside that range. Parameters whose baseline the ESIA file itself marks as not credible are flagged rather than hidden: comparing against a wrong reference would read as a change that never happened.',
  inputs: ['dd_env_monitoring', 'period'],
  fn: (readings, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const end = new Date(Date.UTC(+cur.to.slice(0, 4), +cur.to.slice(5, 7), 0)).toISOString().slice(0, 10);
    const rs = readings.filter((r) => orgOk(r) && siteOk(r) && r.campaign_date && r.campaign_date <= end);
    if (!rs.length) return [];

    const latest = d3.max(rs, (r) => r.campaign_date);
    const now = rs.filter((r) => r.campaign_date === latest);

    // Grouper sur parameter_id et non sur le nom: deux series homonymes du
    // meme milieu se fondaient sinon en une ligne qui prenait la reference de
    // l'une et les mesures des deux. Le nom reste pour l'affichage.
    const cle = (r) => (r.parameter_id !== undefined && r.parameter_id !== null)
      ? 'id:' + r.parameter_id
      : (r.domain || '') + String.fromCharCode(31) + r.parameter;

    return d3.groups(now, cle).map(([, g]) => {
      const mean = d3.mean(g, (r) => +r.value);
      const first = g[0];
      const parameter = first.parameter;
      const bmin = first.baseline_min, bmax = first.baseline_max;
      const outside = (r) => (r.limit_max !== null && +r.value > +r.limit_max)
                          || (r.limit_min !== null && +r.value < +r.limit_min);

      const v = baselineVerdict(
        mean === undefined ? null : mean,
        bmin, bmax, first.limit_min, first.limit_max, first.baseline_confidence,
      );

      // Les parametres sans aucune limite ne peuvent pas depasser: compter 0
      // pour eux serait un zero rassurant sans donnee derriere. 39 des 64
      // parametres sont dans ce cas.
      const borne = (first.limit_max !== null && first.limit_max !== undefined)
        || (first.limit_min !== null && first.limit_min !== undefined);

      // Combien de stations ont rendu "sous le seuil de detection" pour ce
      // parametre: elles ne sont pas dans la moyenne ci-dessus, et sans ce
      // chiffre la moyenne a l'air d'etre celle de toutes les stations.
      const nd = first.nondetect || 0;

      return {
        key: (first.domain || '') + ' / ' + parameter,
        parameter,
        unit: first.unit || null,
        domain: first.domain || null,
        campaign: first.campaign || null,
        campaign_date: latest,
        stations: g.length,
        nondetect: nd || null,
        // "4 (+2 nd)": sur combien de points la moyenne repose vraiment.
        stations_text: nd ? g.length + ' (+' + nd + ' nd)' : String(g.length),
        value_now: mean === undefined ? null : Math.round(mean * 1000) / 1000,
        baseline_min: bmin,
        baseline_avg: first.baseline_avg,
        baseline_max: bmax,
        // L'etendue contre laquelle le verdict est rendu. Sans elle, on relit
        // le verdict comme un ecart a la moyenne, ce qu'il n'est pas.
        baseline_range: (bmin === null || bmin === undefined || bmax === null || bmax === undefined)
          ? null : bmin + '–' + bmax + (first.unit ? ' ' + first.unit : ''),
        baseline_stations: first.baseline_stations ?? null,
        // Le fait, toujours affiche, sans jugement.
        direction: v.position,
        // Le jugement, seulement quand il est merite.
        verdict: v.verdict,
        verdict_tone: v.tone,
        // Le motif, en toutes lettres, pour qu'un tiret ne se lise pas comme
        // une absence de donnee.
        why: v.why || (first.baseline_note && first.baseline_confidence === 'Doubtful'
          ? first.baseline_note : null),
        baseline_note: first.baseline_note || null,
        unit_mismatch: v.why === 'unit mismatch' ? 'yes' : null,
        exceedances: borne ? g.filter(outside).length : null,
        limit: limitText(first),
        limit_source: first.limit_source || null,
        baseline_trusted: trustText(first.baseline_confidence),
      };
    }).sort((a, b) => d3.descending(a.exceedances || 0, b.exceedances || 0)
      || d3.ascending(a.parameter, b.parameter));
  },
});

// Le meme rapprochement, mais au RELEVE: une station, un parametre, une
// mesure. La carte au-dessus moyenne les stations d'un parametre, ce qui
// suffit a rendre un verdict mais efface quelle station depasse.
//
// Ici on n'ecrit PAS mieux/pire, et c'est deliberé: la reference d'une station
// n'est qu'UN nombre, sans etendue, donc sans tolerance le moindre ecart
// ferait basculer un jugement et on afficherait du bruit presente comme un
// constat. On dessine le repere et on ecrit la position. Le jour ou
// env_parameters portera une tolerance par parametre, le verdict pourra
// descendre jusqu'ici.
dash.calc('monitoring_station_vs_baseline', {
  title: 'Environment: each reading against its bounds and the ESIA reference',
  description: 'Every reading of the latest campaign, station by station, drawn against the band its own limits allow and against the range the ESIA measured before works began. Readings with no limit at all are not drawn: there is nothing to be inside or outside of. The ESIA bracket is left off a reading whose figures disagree with the reference by more than a hundredfold, which is a unit mismatch rather than a change in the environment.',
  inputs: ['dd_env_monitoring', 'period'],
  fn: (readings, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const end = new Date(Date.UTC(+cur.to.slice(0, 4), +cur.to.slice(5, 7), 0)).toISOString().slice(0, 10);
    // is_baseline est exclu: une ligne de reference comparee a elle-meme
    // rendrait toujours "as ESIA", et ferait nombre dans une figure censee
    // montrer la campagne.
    const rs = readings.filter((r) => orgOk(r) && siteOk(r) && !r.is_baseline
      && r.campaign_date && r.campaign_date <= end);
    if (!rs.length) return [];

    const latest = d3.max(rs, (r) => r.campaign_date);
    return rs.filter((r) => r.campaign_date === latest).map((r) => {
      const v = +r.value;
      const hasBound = (r.limit_max !== null && r.limit_max !== undefined)
        || (r.limit_min !== null && r.limit_min !== undefined);
      if (!hasBound) return null;   // rien a dessiner: la jauge l'ecarterait de toute facon

      // La garde d'unite doit tourner a CHAQUE niveau. Elle ne tournait que
      // sur la moyenne du parametre; portee ici releve par releve, elle evite
      // que le crochet de reference parte hors echelle sur une seule station.
      const j = baselineVerdict(v, r.baseline_min, r.baseline_max, r.limit_min, r.limit_max, r.baseline_confidence);
      const refUtilisable = j.why !== 'unit mismatch' && j.why !== 'no ESIA figure'
        && r.baseline_confidence !== 'No';

      return {
        key: (r.domain || '') + ' / ' + r.parameter + ' / ' + (r.station || ''),
        name: r.parameter,
        note: r.station || null,
        domain: r.domain || null,
        unit: r.unit || null,
        value: v,
        min: r.limit_min ?? null,
        max: r.limit_max ?? null,
        refMin: refUtilisable ? (r.baseline_min ?? null) : null,
        refMax: refUtilisable ? (r.baseline_max ?? null) : null,
        campaign: r.campaign || null,
        campaign_date: latest,
        out: (r.limit_max !== null && v > r.limit_max) || (r.limit_min !== null && v < r.limit_min),
      };
    }).filter(Boolean)
      // Les depassements d'abord: c'est ce qu'on vient chercher.
      .sort((a, b) => d3.descending(a.out ? 1 : 0, b.out ? 1 : 0)
        || d3.ascending(a.name, b.name) || d3.ascending(a.note || '', b.note || ''));
  },
});

/* ------------------------------------------------------------------ environment: the ESIA reference */
// Les trois cartes de campagne ne s'allument qu'une fois un trimestre saisi.
// La baseline, elle, est deja la : 950 mesures qui ne s'affichaient nulle part.
// C'est la reference contre laquelle tout le suivi sera lu, donc elle se montre,
// y compris la ou le fichier ESIA juge lui-meme sa propre mesure non credible.
dash.calc('env_baseline', {
  title: 'Environment: the ESIA baseline, parameter by parameter',
  description: 'The state the ESIA recorded before works began: the range measured across its stations, the regulatory limit that applies, and whether the ESIA file itself judges that baseline credible. A parameter whose baseline is not credible is kept and flagged rather than dropped, because a reading compared against a wrong reference reads as a change that never happened.',
  inputs: ['dd_env_monitoring'],
  fn: (readings) => {
    const rs = (readings || []).filter((r) => orgOk(r) && siteOk(r) && r.is_baseline);
    if (!rs.length) return [];
    const RANK = { no: 0, doubtful: 1, yes: 2 };
    return d3.groups(rs, (r) => (r.domain || '') + String.fromCharCode(31) + r.parameter).map(([, g]) => {
      const first = g[0];
      const parameter = first.parameter;
      const vals = g.map((r) => +r.value).filter((v) => Number.isFinite(v));
      const trusted = trustText(first.baseline_confidence);
      return {
        key: (first.domain || '') + ' / ' + parameter,
        parameter,
        unit: first.unit || null,
        domain: first.domain || null,
        // Stations distinctes, pas nombre de relevés : les deux coincident
        // aujourd'hui parce que l'ESIA a mesure chaque parametre une fois par
        // station, et cesseront de coincider des le premier doublon.
        stations: new Set(g.map((r) => r.station).filter(Boolean)).size || null,
        // Mesure si elle existe, sinon la valeur du fichier. Jamais zero par defaut.
        range: vals.length
          ? (Math.round(d3.min(vals) * 1000) / 1000) + ' - ' + (Math.round(d3.max(vals) * 1000) / 1000)
          : null,
        baseline_avg: first.baseline_avg === undefined ? null : first.baseline_avg,
        limit: limitText(first),
        trusted,
      };
    }).sort((a, b) => d3.ascending(RANK[a.trusted], RANK[b.trusted])
      || d3.ascending(a.domain || '', b.domain || '')
      || d3.ascending(a.parameter, b.parameter));
  },
});

dash.calc('env_baseline_domains', {
  title: 'Environment: baseline coverage by domain',
  description: 'How much of the ESIA baseline each environmental domain carries, and how many of its parameters rest on a baseline the ESIA file marks as doubtful or not credible. The unreliable count is what decides whether this quarter can be read against the reference at all.',
  inputs: ['dd_env_monitoring'],
  fn: (readings) => {
    const rs = (readings || []).filter((r) => orgOk(r) && siteOk(r) && r.is_baseline);
    if (!rs.length) return [];
    return d3.groups(rs, (r) => r.domain || 'unassigned').map(([domain, g]) => {
      const params = d3.groups(g, (r) => r.parameter);
      const conf = (name) => params.filter(([, p]) => p[0].baseline_confidence === name).length;
      // Un parametre que le fichier n'a jamais juge ne tombe plus dans la colonne
      // propre : il a sa propre colonne, sinon il se lit comme fiable.
      const unassessed = params.filter(([, p]) => !p[0].baseline_confidence).length;
      return {
        key: domain,
        domain,
        parameters: params.length,
        stations: new Set(g.map((r) => r.station).filter(Boolean)).size || null,
        readings: g.length,
        doubtful: conf('Doubtful'),
        not_credible: conf('No'),
        unassessed,
      };
    }).sort((a, b) => d3.descending(a.not_credible, b.not_credible) || d3.ascending(a.domain, b.domain));
  },
});

/* ------------------------------------------------------------------ workforce (ERP HR) */
dash.calc('workforce', {
  title: 'Workforce now',
  description: 'Active employees on the as-of date (KPI 55) and subcontractor workers among them (KPI 57).',
  inputs: ['erp_workforce', 'hr_now'],
  fn: (people, hr) => {
    const { org, site } = dash.params();
    const rs = people.filter((r) => orgOk(r) && siteOk(r));
    // Nobody on the register is not the same as nobody on site. With the ERP's
    // live workforce table not connected, fall back to the monthly HR
    // snapshot, which is company-wide and so ignores the site filter.
    if (!rs.length) {
      const h = (hr || [])[0] || {};
      return [{ active: h.active ?? null, subcontractors: h.subcontractors ?? null }];
    }
    const sum = (x) => d3.sum(x, (r) => +r.headcount || 0);
    return [{ active: sum(rs), subcontractors: sum(rs.filter((r) => r.staff_category === 'Subcontractor')) }];
  },
});

dash.calc('workforce_by', {
  title: 'Headcount by site, department and division (KPI 59)',
  description: 'Active employees on the as-of date by site (all sites of the organisation chosen), by department and by division (site type), split into own staff and subcontractors.',
  inputs: ['erp_workforce', 'erp_sites'],
  fn: (people, sites) => {
    const { org, site } = dash.params();
    const sum = (x) => d3.sum(x, (r) => +r.headcount || 0);
    const split = (x) => ({ own_staff: sum(x.filter((r) => r.staff_category !== 'Subcontractor')), subcontractors: sum(x.filter((r) => r.staff_category === 'Subcontractor')), total: sum(x) });
    const inOrg = people.filter((r) => !org || r.org === org);
    const inScope = inOrg.filter((r) => siteOk(r));
    const out = [];
    sites.filter((s) => siteOfOrg(s, org)).forEach((s) => out.push({ dim: 'site', key: s.site, label: s.site_name, site_type: s.site_type, ...split(inOrg.filter((r) => r.site === s.site)) }));
    d3.groups(inScope, (r) => r.department).forEach(([d, g]) => out.push({ dim: 'department', key: d, label: d, ...split(g) }));
    d3.groups(inScope, (r) => r.site_type).forEach(([d, g]) => out.push({ dim: 'division', key: d, label: d, ...split(g) }));
    return out;
  },
});

dash.calc('hr_moves', {
  title: 'Workforce movements: period KPIs',
  description: 'New hires (KPI 61), resignations (62) and terminations (63) with an effective date in the period and the comparison window.',
  inputs: ['erp_site_month', 'period'],
  fn: (rows, period) => {
    const { org, site } = dash.params();
    return (period || []).map((w) => {
      const rs = rows.filter((r) => orgOk(r) && siteOk(r) && r.month >= w.from && r.month <= w.to);
      if (!rs.length) return { window: w.window, label: w.label, new_hires: null, resignations: null, terminations: null };
      return { window: w.window, label: w.label, new_hires: d3.sum(rs, (r) => +r.hr_new_hires || 0), resignations: d3.sum(rs, (r) => +r.hr_resignations || 0), terminations: d3.sum(rs, (r) => +r.hr_terminations || 0) };
    });
  },
});

dash.calc('hr_moves_months', {
  title: 'Workforce movements: by month',
  description: 'New hires, resignations and terminations in each of the 12 months to the end of the period.',
  inputs: ['erp_site_month', 'period'],
  fn: (rows, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const [y, m] = cur.to.split('-').map(Number);
    return d3.range(11, -1, -1).map((k) => {
      const mo = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      const rs = rows.filter((r) => r.month === mo && orgOk(r) && siteOk(r));
      return { month: mo, new_hires: d3.sum(rs, (r) => +r.hr_new_hires || 0), resignations: d3.sum(rs, (r) => +r.hr_resignations || 0), terminations: d3.sum(rs, (r) => +r.hr_terminations || 0) };
    });
  },
});

dash.calc('worker_grievances', {
  title: 'Worker grievances: KPIs 70–73',
  description: 'Grievances raised in the period and the comparison window (70); on the as-of date, not closed (71), still unacknowledged after 5 days (72) and open for over 30 days (73).',
  inputs: ['erp_worker_grievances', 'erp_sites', 'period'],
  fn: (grievances, sites, period) => {
    if (!sites.length) return [];
    const { org, site } = dash.params();
    const rs = grievances.filter((r) => orgOk(r) && siteOk(r));
    const asOf = Date.parse(sites[0].as_of + 'T00:00:00Z');
    const age = (r) => (asOf - Date.parse(r.recorded_on + 'T00:00:00Z')) / 864e5;
    const open = rs.filter((r) => r.status !== 'closed');
    // An empty register is not a register of none: counting rows that are not
    // there gives 0, which reads as "no worker grievances open".
    if (!rs.length) return (period || []).map((w) => ({
      window: w.window, label: w.label,
      raised: null, not_closed: null, not_acknowledged_5d: null, open_over_30d: null,
    }));
    return (period || []).map((w) => ({
      window: w.window, label: w.label,
      raised: rs.filter((r) => r.recorded_on.slice(0, 7) >= w.from && r.recorded_on.slice(0, 7) <= w.to).length,
      not_closed: open.length, not_acknowledged_5d: open.filter((r) => r.status === 'open' && age(r) > 5).length, open_over_30d: open.filter((r) => age(r) > 30).length,
    }));
  },
});

dash.calc('worker_grievance_months', {
  title: 'Worker grievances: by month',
  description: 'Worker grievances raised in each of the 12 months to the end of the period.',
  inputs: ['erp_worker_grievances', 'period'],
  fn: (grievances, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const rs = grievances.filter((r) => orgOk(r) && siteOk(r));
    const [y, m] = cur.to.split('-').map(Number);
    return d3.range(11, -1, -1).map((k) => {
      const mo = new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
      return { month: mo, raised: rs.filter((r) => r.recorded_on.slice(0, 7) === mo).length };
    });
  },
});

dash.calc('worker_grievance_sites', {
  title: 'Worker grievances: by site',
  description: 'For each site of the organisation chosen: grievances raised in the period, and not closed on the as-of date.',
  inputs: ['erp_worker_grievances', 'erp_sites', 'period'],
  fn: (grievances, sites, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org } = dash.params();
    return sites.filter((s) => siteOfOrg(s, org)).map((s) => {
      const rs = grievances.filter((r) => r.site === s.site);
      const open = rs.filter((r) => r.status !== 'closed');
      const age = (r) => (Date.parse(s.as_of + 'T00:00:00Z') - Date.parse(r.recorded_on + 'T00:00:00Z')) / 864e5;
      return { site: s.site, site_name: s.site_name, site_type: s.site_type,
        raised: rs.filter((r) => r.recorded_on.slice(0, 7) >= cur.from && r.recorded_on.slice(0, 7) <= cur.to).length,
        not_closed: open.length, not_ack_5d: open.filter((r) => r.status === 'open' && age(r) > 5).length, open_30d: open.filter((r) => age(r) > 30).length };
    });
  },
});

/* ------------------------------------------------------------------ communities (DD Tracker grievances) */
dash.calc('community', {
  title: 'Community grievances: period KPIs',
  description: 'Grievances received (KPI 101) and closed (103) by date of receipt, and the closure rate (104: closed ÷ received; catalogue target 80%), for the period and the comparison window.',
  inputs: ['dd_grievances', 'period'],
  fn: (grievances, period) => {
    const { org, site } = dash.params();
    const rs = grievances.filter((r) => orgOk(r) && siteOk(r));
    // Nothing filed against this selection: received, closed and the closure
    // rate are all unknown. "Total grievances 0 / Closed 0" is a measurement,
    // and this is the absence of one.
    if (!rs.length) {
      return (period || []).map((w) => ({ window: w.window, label: w.label, received: null, closed: null, closure_rate: null }));
    }
    return (period || []).map((w) => {
      const got = rs.filter((r) => r.received_on.slice(0, 7) >= w.from && r.received_on.slice(0, 7) <= w.to);
      const closed = got.filter((r) => r.status === 'closed').length;
      return { window: w.window, label: w.label, received: got.length, closed, closure_rate: got.length ? Math.round((closed / got.length) * 1000) / 10 : null };
    });
  },
});

dash.calc('community_now', {
  title: 'Community grievances now',
  description: 'On the as-of date: open (KPI 102), overdue (105: open past the deadline) and escalated (107: open at level 3 or above, L3–L5).',
  inputs: ['dd_grievances', 'asof'],
  fn: (grievances, sites) => {
    const { org, site } = dash.params();
    const asOf = (sites || [])[0] ? sites[0].as_of : '';
    const rs = (grievances || []).filter((r) => orgOk(r) && siteOk(r));
    // An empty filtered register is unknown, not clean. "0 open, 0 overdue,
    // 0 escalated" in green reads as a settled record, where the truth is that
    // no grievance was ever filed against this selection -- and 44 of the 65
    // yards are in exactly that position.
    //
    // Guarded on rs.length and deliberately NOT on the open count: a register
    // that holds rows but none of them open has genuinely measured zero, and
    // that zero belongs on the page in green.
    if (!rs.length) return [{ open: null, overdue: null, escalated: null }];
    const open = rs.filter((r) => r.status === 'open');
    return [{ open: open.length, overdue: open.filter((r) => r.deadline && r.deadline < asOf).length, escalated: open.filter((r) => +r.escalation_level >= 3).length }];
  },
});

dash.calc('community_months', {
  title: 'Community grievances: monthly trend',
  description: 'Grievances received in each of the 12 months to the end of the period, and how many of them are now closed.',
  inputs: ['dd_grievances', 'period'],
  fn: (grievances, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const rs = grievances.filter((r) => orgOk(r) && siteOk(r));
    const [y, m] = cur.to.split('-').map(Number);
    const months = d3.range(11, -1, -1)
      .map((k) => new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7));
    // Twelve null months, not an empty array. An empty array flips the card to
    // "No data for this selection", which on this dashboard means the source is
    // not connected -- a different statement from "this selection has no
    // grievances", and one that would have a lender asking the wrong question.
    // All three fields null: leaving still_open at received - closed would put
    // a measured 0 back one field over.
    if (!rs.length) return months.map((mo) => ({ month: mo, received: null, closed: null, still_open: null }));
    return months.map((mo) => {
      const got = rs.filter((r) => r.received_on.slice(0, 7) === mo);
      const closed = got.filter((r) => r.status === 'closed').length;
      // The cohort split: of the grievances RECEIVED in this month, how many
      // have since been closed and how many are still open. Stacked, the two
      // add back to what was received. This needs no closure dates, which is
      // just as well -- most imported rows do not carry one.
      return { month: mo, received: got.length, closed, still_open: got.length - closed };
    });
  },
});

dash.calc('community_nature', {
  title: 'Community grievances by nature (KPI 110)',
  description: 'Grievances received in the period, by nature, largest first, with their share of the total.',
  inputs: ['dd_grievances', 'period'],
  fn: (grievances, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const rs = grievances.filter((r) => orgOk(r) && siteOk(r) && r.received_on.slice(0, 7) >= cur.from && r.received_on.slice(0, 7) <= cur.to);
    return d3.groups(rs, (r) => r.nature).map(([nature, g]) => ({ nature, received: g.length, share_pct: Math.round((g.length / rs.length) * 1000) / 10 }))
      .sort((a, b) => b.received - a.received);
  },
});

dash.calc('community_sites', {
  title: 'Community grievances: by site',
  description: 'For each site with community grievances: those received in the period, and open, overdue and escalated on the as-of date. Most received first.',
  inputs: ['dd_grievances', 'asof', 'period'],
  fn: (grievances, sites, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const asOf = (sites || [])[0] ? sites[0].as_of : '';
    // Grouped by the sites that actually have grievances, rather than walked
    // down the ERP's site register: the grievances come from the E&S DD
    // Tracker, which is organised by project section, so a register built
    // elsewhere would list sites that can never match and hide the ones that do.
    //
    // orgOk, not a raw r.org match. The two entry paths disagreed otherwise: a
    // yard clicked on the map sets org AND site, and a raw match on the ERP's
    // org emptied this panel entirely while the cards above it went on showing
    // the section's figures. siteOk is deliberately left out -- this is the
    // by-site panel, and the dropdown path already lists every section.
    const rows = grievances.filter((r) => orgOk(r));
    const rows2 = d3.groups(rows, (r) => r.site).map(([code, rs]) => {
      const meta = sites.find((s) => s.site === code) || {};
      const open = rs.filter((r) => r.status === 'open');
      return { site: code, site_name: meta.site_name || code, site_type: meta.site_type || '',
        received: rs.filter((r) => r.received_on.slice(0, 7) >= cur.from && r.received_on.slice(0, 7) <= cur.to).length,
        open: open.length, overdue: open.filter((r) => r.deadline && r.deadline < asOf).length,
        escalated: open.filter((r) => +r.escalation_level >= 3).length };
    });
    // Worst first, by what is actually late, and each row carries its length
    // as a share of the worst so a count can be drawn as a bar.
    rows2.sort((a, b) => d3.descending(a.overdue, b.overdue) || d3.ascending(a.site_name, b.site_name));
    const worst = d3.max(rows2, (r) => r.overdue) || 1;
    return rows2.map((r) => ({ ...r, share: Math.round((r.overdue / worst) * 100) }));
  },
});

dash.calc('community_priority', {
  title: 'Priority action: community grievances',
  description: 'Open grievances escalated to level 3 or above, or past their deadline: highest escalation first, then the oldest deadline. The 15 most urgent.',
  inputs: ['dd_grievances', 'asof'],
  fn: (grievances, sites) => {
    const { org, site } = dash.params();
    const asOf = (sites || [])[0] ? sites[0].as_of : '';
    const levels = { 1: 'L1 · Site team', 2: 'L2 · Project management', 3: 'L3 · Senior management', 4: 'L4 · External mediator', 5: 'L5 · Court' };
    const siteName = (c) => (sites.find((s) => s.site === c) || {}).site_name || c;
    const day = (d) => Date.parse(d + 'T00:00:00Z');
    return grievances
      .filter((r) => orgOk(r) && siteOk(r) && r.status === 'open' && (+r.escalation_level >= 3 || r.deadline < asOf))
      .map((r) => ({ id: r.id, nature: r.nature, site_name: siteName(r.site), risk: r.risk, level: +r.escalation_level,
        escalation: levels[+r.escalation_level] || 'L' + r.escalation_level, deadline: r.deadline, overdue: r.deadline < asOf ? 'yes' : 'no',
        days_open: Math.round((day(asOf) - day(r.received_on)) / 864e5) }))
      .sort((a, b) => b.level - a.level || d3.ascending(a.deadline, b.deadline))
      .slice(0, 15);
  },
});

dash.calc('community_kpis', {
  title: 'Community grievances: environmental, security and resettlement',
  description: 'Of the grievances received in the period: those about noise or pollution, those about noise alone, and those about security. Plus the open grievances under the land, livelihood and compensation heading, counted on the as-of date.',
  inputs: ['dd_grievances', 'period', 'asof'],
  fn: (grievances, period, asof) => {
    const { org, site } = dash.params();
    const rs = (grievances || []).filter((r) => orgOk(r) && siteOk(r));
    const empty = { env_complaints: null, noise_complaints: null, security_grievances: null, rap_open: null };
    // A filter that matches no grievance leaves the register unknown, not
    // clean: every field stays null rather than counting down to zero.
    if (!rs.length) return [empty];
    const cur = (period || []).find((w) => w.window === 'current');
    // Received inside the window, by date of receipt, as the 'community' calc counts.
    const got = cur ? rs.filter((r) => (r.received_on || '').slice(0, 7) >= cur.from && (r.received_on || '').slice(0, 7) <= cur.to) : null;
    const inPeriod = (f) => (got ? got.filter(f).length : null);
    const ENV = ['Noise and vibration', 'Pollution (air, water, soil)'];
    return [{
      env_complaints: inPeriod((r) => ENV.includes(r.nature)),
      noise_complaints: inPeriod((r) => r.nature === 'Noise and vibration'),
      security_grievances: inPeriod((r) => r.nature === 'Security issues'),
      rap_open: rs.filter((r) => r.status === 'open' && r.nature_group === 'Land, livelihood and compensation').length,
    }];
  },
});

/* ------------------------------------------------------------------ KPI cards */
dash.calc('cards', {
  title: 'KPI cards',
  description: 'Each card’s value for the filters, its change on the comparison window, and its colour: red or amber only when the KPI itself calls for it (a fatality, an open risk or overdue item above zero, readings outside limits, or the 80% closure target in the catalogue).',
  // inputs and the fn parameters are positional: a name added here needs its
  // parameter added in the same position, or every card on every tab blanks.
  inputs: ['safety', 'safety_now', 'health', 'environment', 'monitoring', 'workforce', 'hr_moves', 'worker_grievances', 'community', 'community_now', 'targets_factors', 'hr_now', 'hse_now', 'community_kpis'],
  fn: (safety, safetyNow, health, environment, monitoring, workforce, hrMoves, workerGrievances, community, communityNow, refs, hrNow, hseNow, communityKpis) => {
    const cur = (rows) => (rows || []).find((r) => r.window === 'current') || {};
    const prev = (rows) => (rows || []).find((r) => r.window === 'previous') || {};
    const one = (rows) => (rows || [])[0] || {};
    const latest = (monitoring || []).find((r) => r.latest === 'yes') || {};
    const before = (monitoring || []).find((r) => r.latest === 'before') || {};
    const target = +((refs.find((r) => r.key === 'grievance_closure_rate') || {}).value ?? NaN);
    // A death appears in two registers that disagree. Taking the higher of
    // the two is the only reading that cannot under-report; summing them
    // would invent a second death out of one event seen twice. Null only
    // when NEITHER register carries the column, so an unreported month
    // still reads as unknown rather than as a clean record.
    const reconcile = (w) => {
      const a = w(safety).fatalities;
      const b = w(health).fatalities;
      if (a == null && b == null) return null;
      return Math.max(a == null ? 0 : +a, b == null ? 0 : +b);
    };
    // [card, tab, value, previous, better (lower | higher), colour rule (red | amber | target), change in points]
    const P = (rows, f, better, rule) => [cur(rows)[f], prev(rows)[f], better, rule];
    const N = (rows, f, rule) => [one(rows)[f], undefined, null, rule];
    // Un chiffre que le registre ne ventile PAS par site.
    //
    // hr_now ne sait reduire qu un seul champ, l effectif: le rapport mensuel
    // ventile la tete de chantier et rien d autre. Tous les autres -- part de
    // femmes, part de Nigerians, mouvements, pointages, qualite du registre --
    // sont des totaux entreprise. Ils etaient republies tels quels par cards,
    // donc sous un filtre par chantier la page montrait un petit effectif
    // reduit a cote de grands chiffres entreprise, sans que rien ne dise
    // lesquels avaient ete reduits. Le contraste rendait l ensemble credible.
    //
    // hr_now marque deja son refus (company_scope_ok), mais seules cinq cartes
    // de la page lisaient ce drapeau. Le poser ici le fait respecter par TOUS
    // les consommateurs de cards -- les tuiles, et le PDF qui les reprend.
    //
    // Un tiret se voit et se demande. Un total entreprise sous le nom d un
    // chantier ne se voit pas.
    const NC = (rows, f, rule) => (one(rows).company_scope_ok === 'no'
      ? [null, undefined, null, null]
      : [one(rows)[f], undefined, null, rule]);
    const CARDS = {
      manhours: ['hse', ...P(safety, 'manhours', null)], lti: ['hse', ...P(safety, 'lti', 'lower')], tri: ['hse', ...P(safety, 'tri', 'lower')],
      ltifr: ['hse', ...P(safety, 'ltifr', 'lower')], trir: ['hse', ...P(safety, 'trir', 'lower')], days_since_lti: ['hse', ...N(safetyNow, 'days_since_lti')],
      fatalities: ['hse', reconcile(cur), reconcile(prev), 'lower', 'red'], near_misses: ['hse', ...P(safety, 'near_misses', null)], hpi: ['hse', ...P(safety, 'hpi', 'lower')],
      open_high_risk: ['hse', ...N(safetyNow, 'open_high_risk', 'red')], grade_a: ['hse', ...N(safetyNow, 'grade_a_to_notify', 'red')],
      ca_open: ['hse', ...N(safetyNow, 'ca_open')], ca_overdue: ['hse', ...N(safetyNow, 'ca_overdue', 'red')],
      trainings: ['hse', ...P(safety, 'trainings', 'higher')], persons_trained: ['hse', ...P(safety, 'persons_trained', 'higher')], inspections: ['hse', ...P(safety, 'inspections', 'higher')],
      // The leading indicators: what is being done so that the lagging
      // figures stay at zero. A month of no incidents on one site report in
      // ten says nothing; thirty inspections at least say someone looked.
      toolbox_talks: ['hse', ...N(hseNow, 'toolbox_talks')], pep_talks: ['hse', ...N(hseNow, 'pep_talks')],
      emergency_drills: ['hse', ...N(hseNow, 'emergency_drills')],
      leading_total: ['hse', ...N(hseNow, 'leading_total')],
      // Unsafe acts and conditions seen and written down. These are the one
      // pair here where a LOW number is the worrying one, so no tone rule
      // is attached: amber on 22 observations would read as a failure.
      unsafe_acts: ['hse', ...N(hseNow, 'unsafe_acts')], unsafe_conditions: ['hse', ...N(hseNow, 'unsafe_conditions')],
      first_aid_cases: ['hse', ...N(hseNow, 'first_aid_cases')],
      medical_treatment_cases: ['hse', ...N(hseNow, 'medical_treatment_cases')],
      hse_reporting: ['hse', ...N(hseNow, 'reporting_pct', 'coverage')],
      manhours_all_staff: ['hse', ...N(hseNow, 'manhours_all_staff')],
      manhours_hitech_staff: ['hse', ...N(hseNow, 'manhours_hitech_staff')],
      consultations: ['hse', ...P(health, 'consultations', null)], referrals: ['hse', ...P(health, 'referrals', 'lower')],
      recorded_injuries: ['hse', ...P(health, 'recorded_injuries', 'lower')],
      major_injuries: ['hse', ...P(health, 'major_injuries', 'lower')], lost_working_days: ['hse', ...P(health, 'lost_working_days', 'lower')],
      occupational_diseases: ['hse', ...P(health, 'occupational_diseases', 'lower', 'amber')], ambulance: ['hse', ...P(health, 'ambulance_items_nok', 'lower', 'amber')],
      scope1: ['environment', ...P(environment, 'scope1', 'lower')], scope2: ['environment', ...P(environment, 'scope2', 'lower')],
      exceedances: ['environment', latest.exceedances, before.exceedances, 'lower', 'red'],
      diesel: ['environment', ...P(environment, 'diesel_l', 'lower')], electricity: ['environment', ...P(environment, 'electricity_kwh', 'lower')],
      water: ['environment', ...P(environment, 'water_m3', 'lower')], haz_waste: ['environment', ...P(environment, 'haz_waste_kg', 'lower')],
      nonhaz_waste: ['environment', ...P(environment, 'nonhaz_waste_kg', 'lower')], effluent: ['environment', ...P(environment, 'effluent_m3', 'lower')],
      vegetation: ['environment', ...P(environment, 'vegetation_m2', 'lower')], noise: ['environment', ...P(environment, 'noise_db', 'lower')],
      dust: ['environment', ...P(environment, 'dust_pm', 'lower')],
      env_complaints: ['environment', ...N(communityKpis, 'env_complaints', 'amber')],
      active: ['workforce', ...N(workforce, 'active')], subcontractors: ['workforce', ...NC(hrNow, 'subcontractors')],
      expatriates: ['workforce', ...NC(hrNow, 'expatriates')], own_staff: ['workforce', ...NC(hrNow, 'own_staff')],
      active_sites: ['workforce', ...N(hrNow, 'active_sites')],
      female_pct: ['workforce', ...NC(hrNow, 'female_pct')], nigerian_pct: ['workforce', ...NC(hrNow, 'nigerian_pct')],
      // Reporting coverage is the KPI the rest of this tab depends on: with a
      // handful of sites reporting, every movement figure below is a floor
      // rather than a count. It is amber below 100% and red below half.
      reporting_pct: ['workforce', ...NC(hrNow, 'reporting_pct', 'coverage')],
      sites_missing: ['workforce', ...N(hrNow, 'sites_missing', 'amber')],
      attendance_clocked: ['workforce', ...NC(hrNow, 'attendance_clocked')],
      attendance_coverage: ['workforce', ...N(hrNow, 'attendance_coverage_pct')],
      // NC, pas N : des totaux entreprise, que hr_now refuse deja de ventiler
      // (company_scope_ok). En N ils ressortaient tels quels sous le nom d une
      // route ou d un chantier.
      hr_new_hires: ['workforce', ...NC(hrNow, 'new_hires')], hr_exits: ['workforce', ...NC(hrNow, 'exits')],
      hr_transfers: ['workforce', ...NC(hrNow, 'transfers')], hr_net_change: ['workforce', ...NC(hrNow, 'net_change')],
      // The figure the November data actually has. internal_grievances comes
      // from a weekly HR report, and none was filed for November; the online
      // worker channel did record 13. Falling back the other way keeps older
      // months reading as they always did.
      // Red when any of them is flagged as urgent danger, and only then. A
      // grievance channel that receives nothing is the failure here, so the
      // count alone must not turn the card red -- but 10 urgent reports under
      // a green tile would be the most misleading thing on the page.
      // NC aussi : le canal ouvriers ne porte ni chantier ni route, donc son
      // compte est un total entreprise et quitte la page des qu on retrecit.
      hr_internal_grievances: ['workforce', ...NC(hrNow,
        one(hrNow).worker_grievances != null ? 'worker_grievances' : 'internal_grievances',
        one(hrNow).worker_grievances_urgent > 0 ? 'red' : null)],
      no_division: ['workforce', ...NC(hrNow, 'employees_without_division', 'amber')],
      unmatched_punches: ['workforce', ...NC(hrNow, 'unmatched_punches', 'amber')],
      new_hires: ['workforce', ...P(hrMoves, 'new_hires', null)], resignations: ['workforce', ...P(hrMoves, 'resignations', 'lower')],
      terminations: ['workforce', ...P(hrMoves, 'terminations', 'lower')], wg_raised: ['workforce', ...P(workerGrievances, 'raised', 'lower')],
      wg_open: ['workforce', cur(workerGrievances).not_closed, undefined, null], wg_not_ack: ['workforce', cur(workerGrievances).not_acknowledged_5d, undefined, null, 'red'],
      wg_30d: ['workforce', cur(workerGrievances).open_over_30d, undefined, null, 'amber'],
      received: ['communities', ...P(community, 'received', null)], closed: ['communities', ...P(community, 'closed', 'higher')],
      closure_rate: ['communities', ...P(community, 'closure_rate', 'higher', 'target'), true],
      open: ['communities', ...N(communityNow, 'open')], overdue: ['communities', ...N(communityNow, 'overdue', 'red')], escalated: ['communities', ...N(communityNow, 'escalated', 'red')],
      security_grievances: ['communities', ...N(communityKpis, 'security_grievances', 'amber')],
      rap_grievances_open: ['communities', ...N(communityKpis, 'rap_open', 'amber')],
    };
    return Object.entries(CARDS).map(([key, [tab, value, previous, better, rule, pts]]) => {
      const v = value ?? null, p = previous ?? null;
      let dir = 'none', abs = null;
      if (v !== null && p !== null) {
        const diff = v - p;
        abs = diff === 0 ? 0 : pts ? Math.round(Math.abs(diff) * 10) / 10 : p !== 0 ? Math.round(Math.abs(diff / p) * 100) : null;
        dir = abs === null ? 'none' : abs === 0 ? 'flat' : diff > 0 ? 'up' : 'down';
      }
      let tone = 'none';
      if (v !== null) {
        if (rule === 'red') tone = v > 0 ? 'bad' : 'ok';
        else if (rule === 'amber') tone = v > 0 ? 'watch' : 'ok';
        else if (rule === 'target' && !isNaN(target)) tone = v >= target ? 'ok' : 'bad';
        else if (rule === 'coverage') tone = v >= 100 ? 'ok' : v < 50 ? 'bad' : 'watch';
      }
      return {
        key, tab, value: v, previous: p, change_abs: abs, change_dir: dir,
        change_tone: (dir === 'up' || dir === 'down') && better ? ((better === 'lower') === (dir === 'down') ? 'good' : 'bad') : 'neutral',
        tone, target: rule === 'target' && !isNaN(target) ? target : null,
      };
    });
  },
});

dash.calc('harm_sources', {
  title: 'Harm: what each register says',
  description: 'The two registers that record harm to workers, side by side: the weekly HSE reports and the monthly medical reports. They are kept apart on purpose — the headline fatality card shows the higher of the two, and this is what lets the page say which source it came from and whether the other one agrees.',
  inputs: ['safety', 'health'],
  fn: (safety, health) => {
    const cur = (rows) => (rows || []).find((r) => r.window === 'current') || {};
    const a = cur(safety).fatalities;
    const b = cur(health).fatalities;
    const num = (v) => (v === null || v === undefined ? null : +v);
    // Injuries are counted on two different ladders. The HSE report classifies
    // them (recordable, medical treatment, first aid); the clinics count every
    // person they treated. Neither is wrong and neither is a subset of the
    // other, so they are never added together.
    const hseInj = [cur(safety).tri, cur(safety).first_aid_cases, cur(safety).medical_treatment_cases]
      .filter((v) => v !== null && v !== undefined);
    return [{
      hse_fatalities: num(a),
      clinic_fatalities: num(b),
      fatalities: a == null && b == null ? null : Math.max(a == null ? 0 : +a, b == null ? 0 : +b),
      // 'yes' only when both registers reported AND they differ. One silent
      // register is a gap, not a contradiction, and saying otherwise would send
      // someone looking for a reconciliation that is really a missing report.
      conflict: a != null && b != null && +a !== +b ? 'yes' : 'no',
      hse_injuries: hseInj.length ? d3.sum(hseInj, (v) => +v || 0) : null,
      clinic_injuries: num(cur(health).recorded_injuries),
    }];
  },
});

dash.calc('tab_flags', {
  title: 'Red and amber cards by tab',
  description: 'How many KPI cards are red or amber in each tab, for the filters.',
  inputs: ['cards', 'erp_site_month', 'erp_workforce', 'dd_env_monitoring', 'dd_grievances', 'ohs_month', 'hr_month', 'filter_scope', 'hse_month'],
  fn: (cards, erpMonths, workforce, readings, grievances, ohs, hr, scope, hse) => {
    // Nothing measured is not the same as nothing wrong. Summing an empty
    // dataset gives 0, and a card reading 0 fatalities looks like a clean
    // record rather than an absent one -- so the tab is judged on whether its
    // source has any rows at all, not on the figures that fall out of it.
    const rows = {
      // HSE is fed by three registers that arrive separately: the weekly HSE
      // reports, the monthly medical reports, and the ERP's per-site file.
      // Any one of them makes the tab readable, so the badge is 'empty' only
      // when all three are absent.
      hse: (erpMonths || []).length + (hse || []).length + (ohs || []).length,
      environment: (erpMonths || []).length + (readings || []).length + (hse || []).length,
      // Workforce is fed by the monthly HR snapshot, typed in from the
      // contractor's HR system, so it stands up without the ERP.
      workforce: (erpMonths || []).length + (workforce || []).length + (hr || []).length,
      communities: (grievances || []).length,
    };
    // A tab the filter cannot reach must not report 'on track'. Its cards are
    // all null, which without this would read as nothing wrong rather than as
    // nothing asked. The tab itself says why, in its scope note.
    const sc = (scope || [])[0] || {};
    const outOfScope = (tab) => (sc.site || sc.org)
      && (tab === 'communities' ? !sc.covers_community : !sc.covers_operational);
    return ['hse', 'environment', 'workforce', 'communities'].map((tab) => {
      const hot = (cards || []).filter((c) => c.tab === tab && (c.tone === 'bad' || c.tone === 'watch'));
      return {
        tab,
        flagged: hot.length,
        scope: outOfScope(tab) ? 'out' : 'in',
        badge: outOfScope(tab) || !rows[tab] ? 'empty'
          : !hot.length ? 'none'
          : hot.some((c) => c.tone === 'bad') ? 'bad' : 'watch',
      };
    });
  },
});

/* ------------------------------------------------------------------ overview: board briefing */
dash.calc('safety_rolling', {
  title: 'Safety trajectory: rolling 12 months',
  description: 'LTIFR and TRIR over the 12 months ending each of the 12 months to the end of the period. One incident swings a single month, so boards usually follow the rolling rate.',
  inputs: ['erp_site_month', 'period'],
  fn: (rows, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org, site } = dash.params();
    const byMonth = d3.rollup(rows.filter((r) => orgOk(r) && siteOk(r)),
      (v) => ({ mh: d3.sum(v, (r) => +r.manhours || 0), lti: d3.sum(v, (r) => +r.lti || 0), tri: d3.sum(v, (r) => +r.tri || 0) }), (r) => r.month);
    const months = [...new Set(rows.map((r) => r.month))].sort();
    const end = months.indexOf(cur.to);
    const zero = { mh: 0, lti: 0, tri: 0 };
    const out = [];
    for (let i = Math.max(11, end - 11); i <= end; i++) {
      const win = months.slice(i - 11, i + 1).map((mo) => byMonth.get(mo) || zero);
      const mh = d3.sum(win, (d) => d.mh), lti = d3.sum(win, (d) => d.lti), tri = d3.sum(win, (d) => d.tri);
      out.push({ month: months[i], ltifr: mh ? Math.round((lti * 1e6 / mh) * 100) / 100 : null, trir: mh ? Math.round((tri * 2e5 / mh) * 100) / 100 : null, lti, tri, manhours: mh });
    }
    return out;
  },
});

dash.calc('monitoring_sites', {
  title: 'Environment: readings over limits by site',
  description: 'Readings outside their limit values in the latest campaign up to the end of the period, for each site of the organisation chosen.',
  inputs: ['dd_env_monitoring', 'erp_sites', 'period'],
  fn: (readings, sites, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    if (!cur) return [];
    const { org } = dash.params();
    const end = new Date(Date.UTC(+cur.to.slice(0, 4), +cur.to.slice(5, 7), 0)).toISOString().slice(0, 10);
    const rs = readings.filter((r) => orgOk(r) && siteOk(r) && r.campaign_date && r.campaign_date <= end);
    const latest = d3.max(rs, (r) => r.campaign_date);
    const outside = (r) => (r.limit_max !== null && +r.value > +r.limit_max) || (r.limit_min !== null && +r.value < +r.limit_min);
    return sites.filter((s) => siteOfOrg(s, org)).map((s) => ({ site: s.site, site_name: s.site_name, exceedances: rs.filter((r) => r.site === s.site && r.campaign_date === latest && outside(r)).length }));
  },
});

dash.calc('site_matrix', {
  title: 'Site risk heatmap',
  description: 'For each site of the organisation chosen: LTIFR, lost working days and suspected occupational diseases in the period; open high-risk incidents, overdue corrective actions, overdue and escalated community grievances and worker grievances not closed on the as-of date; readings over limits in the latest campaign.',
  inputs: ['safety_sites', 'health_sites', 'community_sites', 'worker_grievance_sites', 'monitoring_sites'],
  fn: (safety, health, community, workers, monitoring) => (safety || []).map((s) => {
    const at = (rows) => (rows || []).find((r) => r.site === s.site) || {};
    const h = at(health), c = at(community), w = at(workers), m = at(monitoring);
    return {
      site: s.site, site_name: s.site_name, site_type: s.site_type, ltifr: s.ltifr, open_high_risk: s.open_high_risk, ca_overdue: s.ca_overdue,
      lost_working_days: h.lost_working_days ?? 0, occupational_diseases: h.occupational_diseases ?? 0, exceedances: m.exceedances ?? 0,
      griev_overdue: c.overdue ?? 0, griev_escalated: c.escalated ?? 0, wg_open: w.not_closed ?? 0,
    };
  }),
});

dash.calc('yoy', {
  title: 'What improved, what got worse',
  description: 'Percentage change of the main period KPIs on the comparison window. Green when the KPI moved the right way, red when it moved the wrong way, grey when neither direction is better.',
  inputs: ['cards'],
  fn: (cards) => [
    ['ltifr', 'LTIFR'], ['trir', 'TRIR'], ['lti', 'Lost time injuries'], ['tri', 'Recordable injuries'], ['hpi', 'High-potential incidents'],
    ['near_misses', 'Near misses reported'], ['lost_working_days', 'Lost working days'], ['recorded_injuries', 'Clinic injuries'],
    ['occupational_diseases', 'Occupational diseases'], ['inspections', 'HSE inspections'], ['persons_trained', 'Persons trained'],
    ['wg_raised', 'Worker grievances'], ['received', 'Community grievances'], ['resignations', 'Resignations'],
  ].map(([key, label]) => {
    const c = (cards || []).find((r) => r.key === key);
    if (!c || c.value === null || c.previous === null || c.previous === 0) return null;
    return { key, label, change_pct: Math.round(((c.value - c.previous) / c.previous) * 100), tone: c.change_tone, value: c.value, previous: c.previous };
  }).filter(Boolean),
});

dash.calc('attention', {
  title: 'Board attention',
  description: 'The KPIs that are red or amber for the filters, most serious first, with the site where each one is most concentrated.',
  inputs: ['cards', 'safety_sites', 'health_sites', 'community_sites', 'worker_grievance_sites', 'monitoring_sites'],
  fn: (cards, safetySites, healthSites, communitySites, workerSites, monitoringSites) => {
    const { site } = dash.params();
    const ISSUES = [
      ['fatalities', 'critical'], ['grade_a', 'critical', safetySites, 'grade_a_to_notify'], ['open_high_risk', 'high', safetySites, 'open_high_risk'],
      ['ca_overdue', 'high', safetySites, 'ca_overdue'], ['escalated', 'high', communitySites, 'escalated'], ['overdue', 'medium', communitySites, 'overdue'],
      ['closure_rate', 'medium'], ['exceedances', 'medium', monitoringSites, 'exceedances'], ['wg_not_ack', 'medium', workerSites, 'not_ack_5d'],
      ['wg_30d', 'medium', workerSites, 'open_30d'], ['occupational_diseases', 'medium', healthSites, 'occupational_diseases'], ['ambulance', 'low', healthSites, 'ambulance_items_nok'],
    ];
    return ISSUES.map(([key, severity, siteRows, field]) => {
      const c = (cards || []).find((r) => r.key === key) || {};
      const pool = (siteRows || []).filter((r) => siteOk(r));
      const top = field ? pool.slice().sort((a, b) => (+b[field] || 0) - (+a[field] || 0))[0] : null;
      const hot = top && +top[field] > 0;
      return { key, severity, value: c.value ?? null, flagged: c.tone === 'bad' || c.tone === 'watch' ? 'yes' : 'no',
        hotspot: hot ? top.site_name : null, hotspot_count: hot ? +top[field] : null };
    });
  },
});

dash.calc('attention_summary', {
  title: 'Board attention: count',
  description: 'How many KPIs need board attention for the filters.',
  inputs: ['attention'],
  fn: (attention) => {
    const rows = attention || [];
    // How many of the twelve issues any register could speak to at all. When
    // that is none, there is no count to report: an em dash, not a 0. A 0 in
    // this badge is the most reassuring figure on the page, and it is what
    // sk-export.js prints onto the cover of the lender's PDF.
    const answered = rows.filter((a) => a.value !== null).length;
    return [{
      flagged: answered ? rows.filter((a) => a.flagged === 'yes').length : null,
      answered,
      issues: rows.length,
    }];
  },
});

/* ===========================================================================
   The two registers this app actually owns.

   Everything above this line was written for the ERP. These are fed from the
   E&S DD Tracker's own database through /api/esg-dashboard, so the Overview
   has real figures to show on the day the ERP is still not connected.
   =========================================================================== */

// The snapshot date, from the feed rather than from erp_sites[0].as_of. The
// grievance figures must not be judged against a date the ERP happened to set.
dash.calc('asof', {
  title: 'Snapshot date',
  description: 'The date open, overdue and escalated are counted against. Set by the server to the day the figures were read.',
  inputs: ['dd_asof', 'erp_sites'],
  fn: (asof, sites) => [{
    as_of: (asof || [])[0]?.as_of || (sites.length ? sites[0].as_of : null),
  }],
});

// One row, already shaped by the server. Filtering by org/site narrows the
// registers, so the item figures are recomputed from the rows that remain.
dash.calc('obligations', {
  title: 'Obligations to the lenders',
  description: 'Live ESAP, RFI, SMR and management-plan items: how many are past their agreed date, how many fall due within 30 days, and how much of the paper trail is missing. An item on a superseded revision is not counted twice.',
  inputs: ['dd_obligations', 'dd_registers'],
  fn: (obligations, registers) => {
    const base = (obligations || [])[0];
    if (!base) return [];
    const { org, site } = dash.params();
    if (!org && !site) return [base];
    // Scoped: the register rows carry their own counts, so a filtered view is
    // the sum of the registers that survive the filter.
    const rs = (registers || []).filter((r) => orgOk(r) && siteOk(r));
    const withPct = rs.filter((r) => r.pct !== null);

    // WHAT THESE FIGURES ARE ACTUALLY COUNTED OVER.
    //
    // A register is filed against a project or a grievance sub-section, never
    // against a yard. When a yard is selected, siteKeys() widens it to the
    // section it sits on, so a register keyed on that section passes the
    // filter -- and its items belong to every yard on the section, not to the
    // one that was clicked.
    //
    // Measured on the live register: selecting LAGGA-YARD alone returns
    // items 190, overdue 17 across 2 registers, which are exactly Kebbi
    // Section 2's totals, while all 64 other yards return 0. Read as a yard
    // figure that makes Lagga look like the only yard carrying obligations.
    // `scoped: true` previously said "correctly scoped" precisely when it was
    // not, so the one case that needed a caveat was the one that denied it.
    const keys = [...new Set(rs.map((r) => r.site))];
    const widened = !!site && rs.length > 0 && keys.indexOf(site) < 0;

    // No register survives the filter. Summing an empty list gives 0, and
    // "0 items, 0 overdue" is the most reassuring thing this card can say --
    // while the truth is that nothing is filed at this level at all. Every
    // count goes null so it renders as an em dash, which is the same
    // discipline the rest of the dashboard keeps.
    // Company figures that CANNOT be narrowed, because dd_registers carries
    // per-register counts and nothing item-level: the evidence gap, the unfiled
    // items and the register totals are all computed across every live item on
    // the server. Spreading `base` carried them through unchanged, so a yard
    // filter inherited the company's missing paper trail as if it were its own.
    // Null under any filter, so they read as "not answerable here".
    const UNSCOPABLE = {
      evidence_gap: null,
      evidence_oldest_ref: null,
      evidence_oldest_topic: null,
      evidence_smr_excluded: null,
      unfiled_items: null,
      unfiled_overdue: null,
      registers_total: null,
    };

    if (!rs.length) {
      return [{
        ...base,
        ...UNSCOPABLE,
        registers_live: 0,
        esap_registers: 0,
        items: null,
        overdue: null,
        due_30d: null,
        pct_complete: null,
        scoped: true,
        scope_basis: 'none',
        scope_keys: [],
        scope_note: 'No lender register is filed against this selection. Registers are filed against a '
          + 'road or a section, so this is not a clean record — there is nothing recorded here to be clean.',
      }];
    }

    return [{
      ...base,
      ...UNSCOPABLE,
      registers_live: rs.length,
      // This one CAN be narrowed: dd_registers rows carry their own kind.
      esap_registers: rs.filter((r) => r.kind === 'ESAP').length,
      items: d3.sum(rs, (r) => +r.items || 0),
      overdue: d3.sum(rs, (r) => +r.overdue || 0),
      due_30d: d3.sum(rs, (r) => +r.due_30d || 0),
      pct_complete: withPct.length ? Math.round(d3.mean(withPct, (r) => r.pct)) : null,
      scoped: true,
      // 'site' when the registers really are filed against the selection,
      // 'section' when the selection only reaches them through its section,
      // 'org' when a road or the contractor is selected with no site,
      // 'none' when nothing is filed against the selection at all.
      scope_basis: widened ? 'section' : (site ? 'site' : 'org'),
      // Whose figures these are, by the register's own key.
      scope_keys: keys,
      // Ready to print beside the figures. Null when no caveat is needed, so a
      // renderer can show it unconditionally and stay quiet when it is honest.
      scope_note: widened
        ? ('Filed against ' + keys.join(' and ') + ', not against this yard — these are the whole '
          + (keys.length === 1 ? 'section’s' : 'sections’') + ' obligations.')
        : null,
    }];
  },
});

dash.calc('registers', {
  title: 'Live registers',
  description: 'One row per live ESAP, RFI, SMR or plan: how far through it is, what is overdue, what falls due within 30 days, and the next date it is measured against. Worst first.',
  inputs: ['dd_registers'],
  fn: (registers) => {
    const { org, site } = dash.params();
    return (registers || [])
      .filter((r) => orgOk(r) && siteOk(r))
      .slice(0, 6);
  },
});

dash.calc('ps_overdue', {
  title: 'Overdue obligations by Performance Standard',
  description: 'The IFC Performance Standard each overdue obligation sits under. PS1-PS8 is the vocabulary every ESAP, RFI and SMR is structured by.',
  inputs: ['dd_ps_overdue'],
  fn: (rows) => {
    const top = (rows || []).slice(0, 8);
    const max = d3.max(top, (r) => r.overdue) || 1;
    // share of the longest row, so a count can be drawn at a readable length
    // without being mistaken for a percentage of anything.
    return top.map((r) => ({ ...r, share: Math.round((r.overdue / max) * 100) }));
  },
});

dash.calc('nature_groups', {
  title: 'Open grievances by IFC group',
  description: 'The four headings the grievance categories are grouped under for IFC reporting. Not the same axis as the Performance Standards beside it, and not summed with them.',
  inputs: ['dd_grievances'],
  fn: (grievances) => {
    const { org, site } = dash.params();
    const open = (grievances || []).filter((r) =>
      orgOk(r) && siteOk(r) && r.status === 'open');
    const rows = d3.groups(open, (r) => r.nature_group || 'Project and governance')
      .map(([group, g]) => ({ group, open: g.length }))
      .sort((a, b) => b.open - a.open);
    const max = d3.max(rows, (r) => r.open) || 1;
    return rows.map((r) => ({ ...r, share: Math.round((r.open / max) * 100) }));
  },
});

// The grievance figures the hero row and the covenant card need, counted
// against the feed's own snapshot date.
dash.calc('grievance_now', {
  title: 'Grievances now',
  description: 'Open, overdue, escalated to L3 or above, high risk, untouched for 14 days and open longer than 90 days -- all among OPEN grievances, on the snapshot date.',
  inputs: ['dd_grievances', 'asof', 'community', 'targets_factors'],
  fn: (grievances, scope, community, refs) => {
    const asOf = (scope || [])[0] && (scope || [])[0].as_of;
    if (!asOf) return [];
    const { org, site } = dash.params();
    const rs = (grievances || []).filter((r) => orgOk(r) && siteOk(r));
    const open = rs.filter((r) => r.status === 'open');
    const day = (d) => Date.parse(d + 'T00:00:00Z');
    const sinceStamp = (ts) => Math.round((day(asOf) - Date.parse(ts)) / 864e5);
    const ageDays = (r) => Math.round((day(asOf) - day(r.received_on)) / 864e5);
    // A grievance with no deadline is not on time -- it has no deadline. It is
    // counted out loud rather than folded in with the rest.
    const overdue = open.filter((r) => r.deadline && r.deadline < asOf);
    const target = +((refs || []).find((r) => r.key === 'grievance_closure_rate') || {}).value;
    const cur = (community || []).find((w) => w.window === 'current') || {};
    // Aucune ligne dans le perimetre : des NULS, pas des zeros. Un zero est
    // une mesure ("rien d ouvert") ; ici le registre n a rien a dire pour
    // cette selection. community_now fait deja exactement cela.
    if (!rs.length) {
      return [{
        open: null, overdue: null, no_deadline: null, escalated: null,
        high_risk: null, risk_unknown: null, untouched_14d: null,
        backlog_90d: null, oldest_open_days: null, worst_overdue_days: null,
        closures_needed: null, closure_rate: null,
        closure_target: isNaN(target) ? null : target,
        closure_tone: 'none', received: null, closed: null,
        received_90d: null, received_prior_90d: null,
      }];
    }
    return [{
      open: open.length,
      overdue: overdue.length,
      no_deadline: open.filter((r) => !r.deadline).length,
      escalated: open.filter((r) => +r.escalation_level >= 3).length,
      high_risk: open.filter((r) => r.risk === 'high').length,
      risk_unknown: open.filter((r) => !r.risk).length,
      untouched_14d: open.filter((r) => r.last_touched_at && sinceStamp(r.last_touched_at) >= 14).length,
      backlog_90d: open.filter((r) => ageDays(r) >= 90).length,
      oldest_open_days: open.length ? d3.max(open, ageDays) : null,
      worst_overdue_days: overdue.length
        ? d3.max(overdue, (r) => Math.round((day(asOf) - day(r.deadline)) / 864e5))
        : null,
      // A work order, not a complaint: how many more closures reach the target.
      closures_needed: cur.received && !isNaN(target)
        ? Math.max(0, Math.ceil((target / 100) * cur.received) - (cur.closed || 0))
        : null,
      closure_rate: cur.closure_rate ?? null,
      closure_target: isNaN(target) ? null : target,
      // A covenant is met or it is not; there is no amber band on a target.
      closure_tone: cur.closure_rate == null || isNaN(target) ? 'none'
        : cur.closure_rate >= target ? 'ok' : 'bad',
      received: cur.received ?? null,
      closed: cur.closed ?? null,
      received_90d: rs.filter((r) => ageDays(r) < 90).length,
      received_prior_90d: rs.filter((r) => ageDays(r) >= 90 && ageDays(r) < 180).length,
    }];
  },
});

// The named, dated, owned list. Everything on it is open and flagged for a
// reason the reader can see in the row.
dash.calc('grievance_worklist', {
  title: 'Open grievances needing action',
  description: 'Open grievances that are escalated to L3 or above, past their deadline, high risk, or untouched for 14 days. Highest escalation first, then the longest overdue.',
  inputs: ['dd_grievances', 'asof'],
  fn: (grievances, scope) => {
    const asOf = (scope || [])[0] && (scope || [])[0].as_of;
    if (!asOf) return [];
    const { org, site } = dash.params();
    const day = (d) => Date.parse(d + 'T00:00:00Z');
    return (grievances || [])
      .filter((r) => orgOk(r) && siteOk(r) && r.status === 'open')
      .map((r) => ({
        ...r,
        days_overdue: r.deadline && r.deadline < asOf
          ? Math.round((day(asOf) - day(r.deadline)) / 864e5) : null,
        untouched: r.last_touched_at
          ? Math.round((day(asOf) - Date.parse(r.last_touched_at)) / 864e5) : null,
      }))
      .filter((r) => +r.escalation_level >= 3 || r.days_overdue !== null
        || r.risk === 'high' || (r.untouched !== null && r.untouched >= 14))
      .sort((a, b) =>
        (+b.escalation_level || 0) - (+a.escalation_level || 0)
        || (b.days_overdue || 0) - (a.days_overdue || 0)
        || d3.ascending(a.received_on, b.received_on))
      .slice(0, 8)
      .map((r) => ({
        ...r,
        level_chip: +r.escalation_level >= 3 ? 'L' + r.escalation_level : '',
        risk_label: r.risk || 'unknown',
        deadline_text: r.days_overdue !== null ? 'Overdue — ' + r.days_overdue + ' d' : '—',
      }));
  },
});

// What is live and what is not, said once at the top of the Overview.
dash.calc('provenance', {
  title: 'What is live and what is not',
  description: 'Which of the dashboard registers are actually connected on this screen, so no figure has to be taken on trust.',
  inputs: ['dd_grievances', 'dd_obligations', 'erp_site_month', 'erp_sites'],
  fn: (grievances, obligations, erpMonths, sites) => {
    const ob = (obligations || [])[0];
    return [{
      grievances: (grievances || []).length,
      obligations_wired: !!(ob && ob.feed_wired),
      obligations_items: ob ? ob.items : null,
      registers_live: ob ? ob.registers_live : null,
      erp_wired: (erpMonths || []).length > 0,
      yards: (sites || []).length,
      // Which hero row to show: the obligations pair only earns its place when
      // the register behind it is actually connected.
      hero: ob && ob.feed_wired && ob.registers_live > 0 ? 'a' : 'b',
    }];
  },
});

/* ------------------------------------------------------------------ clinic (OHS monthly report) */

// Both of these are company figures: the monthly medical report breaks them
// down by department and by condition, but not by yard. Shown with the top
// rows and the tail rolled into one "other" row, so the bars stay readable
// and nothing is silently dropped off the bottom.
const topWithRest = (rows, key, n, restLabel) => {
  const sorted = [...(rows || [])].sort((a, b) => b.cases - a.cases);
  const head = sorted.slice(0, n);
  const tail = sorted.slice(n);
  const out = head.map((r) => ({ label: r[key], cases: r.cases, kind: 'row' }));
  if (tail.length) {
    out.push({
      label: restLabel.replace('{n}', tail.length),
      cases: d3.sum(tail, (r) => r.cases),
      kind: 'rest',
    });
  }
  const max = d3.max(out, (r) => r.cases) || 1;
  const total = d3.sum(sorted, (r) => r.cases) || 1;
  return out.map((r) => ({
    ...r,
    share: Math.round((r.cases / max) * 100),
    pct: Math.round((r.cases / total) * 1000) / 10,
  }));
};

// Cases carry a month, and more than one month can be loaded. Adding them up
// across the window is right -- these are counts, and the Health card sums the
// same window -- but it has to be done on purpose rather than by having no
// month in the calc at all.
// Each month's report is typed up by hand, so the same condition arrives
// under different capitalisation -- October's "Hypertension" and November's
// "HYPERTENSION" drew two bars, splitting one condition's caseload in half
// and pushing the halves down the ranking. Merging on a case-folded key is
// safe because it only ever joins the identical word; two genuinely different
// names stay apart. The spelling shown is the one carrying the most cases.
const clinicKey = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');

const clinicInWindow = (rows, period) => {
  const cur = (period || []).find((w) => w.window === 'current');
  const mine = (rows || []).filter((r) => !r.month || !cur || (r.month >= cur.from && r.month <= cur.to));
  const byName = new Map();
  mine.forEach((r) => {
    const k = clinicKey(r.name);
    const got = byName.get(k) || { name: r.name, cases: 0, best: -1 };
    got.cases += (+r.cases || 0);
    if ((+r.cases || 0) > got.best) { got.best = +r.cases || 0; got.name = r.name; }
    byName.set(k, got);
  });
  return [...byName.values()].map((r) => ({ name: r.name, cases: r.cases }));
};

dash.calc('clinic_departments', {
  title: 'Clinic cases by department',
  description: 'Which trades the clinic treated in the period. From the monthly medical report, which gives this company-wide and not per yard. The 12 largest, then every remaining department as one row.',
  inputs: ['ohs_departments', 'period'],
  fn: (rows, period) => topWithRest(clinicInWindow(rows, period), 'name', 12, 'Other departments ({n})'),
});

dash.calc('clinic_conditions', {
  title: 'Main conditions treated',
  description: 'What people came to the clinic with. From the monthly medical report, company-wide. The 12 most common, then every remaining condition as one row. The itemised cases and the consultation count do not have to match, and they do not match in the same direction every month: October itemised 184 fewer than it recorded, November 74 more, because a visit can be logged against several conditions. The unitemised row counts each month\'s shortfall on its own and never nets one month against another.',
  inputs: ['ohs_conditions', 'ohs_month', 'period'],
  fn: (raw, ohsMonth, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    const inWin = (m) => !m || !cur || (m >= cur.from && m <= cur.to);
    const rows = clinicInWindow(raw, period);
    const out = topWithRest(rows, 'name', 12, 'Other conditions ({n})');

    // What the report counted as a consultation but never itemised. Said out
    // loud: the alternative is a chart that quietly accounts for 3,775 of
    // 3,959 visits and looks complete.
    //
    // Worked out A MONTH AT A TIME. Over a window holding both months the old
    // single subtraction netted October's 184 unitemised visits against
    // November's 74 double-logged ones and drew a bar of 110 -- a figure
    // neither report states, from an arithmetic neither performs, which also
    // buried the fact that November itemises more than it records. A month
    // that itemises more adds nothing here; it is not an unreported visit.
    const months = [...new Set((raw || []).map((r) => r.month).filter((m) => inWin(m)))];
    // Company-wide, like the conditions themselves, so the two sides of the
    // subtraction describe the same population.
    const seenIn = (m) => d3.sum((ohsMonth || []).filter((r) => r.month === m && r.ohs_status === 'approved'),
      (r) => +r.ohs_consultations || 0);
    const listedIn = (m) => d3.sum((raw || []).filter((r) => r.month === m), (r) => +r.cases || 0);
    const gap = d3.sum(months, (m) => Math.max(0, seenIn(m) - listedIn(m)));
    const consultations = d3.sum(months, (m) => seenIn(m));

    if (gap > 0) {
      const max = d3.max(out, (r) => r.cases) || 1;
      out.push({
        label: 'Not itemised in the report',
        cases: gap,
        kind: 'gap',
        share: Math.round((gap / max) * 100),
        pct: Math.round((gap / (consultations || 1)) * 1000) / 10,
      });
    }
    return out;
  },
});

/* ------------------------------------------------------------------ workforce (monthly HR snapshot) */

/* The HR figures are typed in from the contractor's own HR dashboard once a
   month. Three things about them govern how they are shown:

   1. They are a SNAPSHOT of the register on the day it was read, not an
      average over the month. A headcount, not a man-month.
   2. Most of them are COMPANY-WIDE. The ERP breaks headcount down by site,
      department and role and nothing else, so every other card says
      "company-wide" rather than appearing to answer the site filter.
   3. Several of them are TRUNCATED or PARTIAL at source -- the ERP's own page
      shows a top-10, and the movement figures come only from the site reports
      that were actually submitted. Those are stated on the card, because a
      figure that is small for want of data reads exactly like a figure that is
      small because nothing happened. */

// Every field hr_now returns, all null. Shared by the "nothing typed in"
// branch and the out-of-scope guard, so "no HR register at all" and "the
// register says nothing about this selection" render identically. They should:
// in both cases nothing has been measured.
const EMPTY_HR = {
  month: null, snapshot_on: null, active: null, active_sites: null, subcontractors: null, expatriates: null,
  own_staff: null, female: null, female_pct: null, male: null, gender_unknown: null,
  nigerian: null, nigerian_pct: null, non_nigerian: null, non_nigerian_pct: null,
  company_active: null, site_scoped: false, scope_label: null,
  sites_reported: null, sites_expected: null, reporting_pct: null, sites_missing: null, week_ending: null,
  attendance_clocked: null, attendance_expected: null, attendance_pct: null, attendance_coverage_pct: null,
  unmatched_punches: null, new_hires: null, exits: null, terminations: null, transfers: null, net_change: null,
  internal_grievances: null, employees_without_division: null, source: null,
};

// Does the current filter reach the operational register at all?
//
// The workforce report is keyed on Hitech's yard codes. A highway section is a
// grievance-register key, and a section deliberately does not widen to its
// yards (only 21 of 65 are placed, so it would sum whichever fraction happens
// to be on the map). So under a section filter the HR register has nothing to
// say -- and saying nothing has to mean an em dash, not the company total.
//
// There is a second way for the register to have nothing to say, and it only
// appeared when November arrived. October's export listed all 65 yards, 16 of
// them at zero, so every yard had a row and site_headcount was always a
// number. November's export lists only the 51 yards that have someone on
// them. For the other 15 the month holds no row at all -- and because those
// yards ARE Hitech's, covers_operational is true, so the clause above waves
// them through and every figure on the tab falls back to the company. Picking
// Eleko/Refinery Yard printed "15,488 people" under one yard's name.
//
// No row is not a headcount of zero and it is not the company's headcount. It
// is no answer, so the tab goes blank and the note says which month it is
// blank for.
const hrOutOfScope = (scope) => {
  const sc = (scope || [])[0] || {};
  if ((sc.org || sc.site) && !sc.covers_operational) return true;
  return !!(sc.site && sc.site_headcount == null);
};

const hrLatest = (months) => {
  const rows = (months || []).filter((r) => r && r.month).slice().sort((a, b) => (a.month < b.month ? -1 : 1));
  return rows[rows.length - 1] || null;
};

const hrPct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);

// Shared shape for the breakdowns the ERP truncates. The visible bars account
// for part of the workforce; the remainder gets its own row rather than being
// left for the reader to work out from a total that does not add up.
const hrRank = (rows, month, total, restLabel) => {
  const mine = (rows || []).filter((r) => !month || r.month === month);
  if (!mine.length) return [];
  const sorted = mine.slice().sort((a, b) => (+b.headcount || 0) - (+a.headcount || 0));
  const listed = d3.sum(sorted, (r) => +r.headcount || 0);
  const out = sorted.map((r) => ({ label: r.name, headcount: +r.headcount || 0, kind: 'row' }));
  const gap = (+total || 0) - listed;
  if (gap > 0 && restLabel) out.push({ label: restLabel, headcount: gap, kind: 'gap' });
  const max = d3.max(out, (r) => r.headcount) || 1;
  return out.map((r) => Object.assign({}, r, {
    share: Math.round((r.headcount / max) * 100),
    pct: total ? Math.round((r.headcount / total) * 1000) / 10 : null,
  }));
};

// A composition bar: the parts of one whole, largest first, with the share of
// the total each part carries.
const hrSplit = (rows, month) => {
  const mine = (rows || []).filter((r) => !month || r.month === month);
  const total = d3.sum(mine, (r) => +r.headcount || 0);
  if (!total) return [];
  return mine.slice().sort((a, b) => (+b.headcount || 0) - (+a.headcount || 0))
    .map((r) => ({ label: r.name, headcount: +r.headcount || 0, pct: hrPct(+r.headcount || 0, total) }));
};

/* ------------------------------------------------- le filtre et les effectifs

   POURQUOI LE REGISTRE REMPLACE LE TABLEAU ENTREPRISE DES QU ON FILTRE.
   Le releve mensuel ne ventile par chantier que l effectif. hr_gender,
   hr_nationality, hr_divisions, hr_departments, hr_roles et hr_employment
   sont des totaux ENTREPRISE: pas une de leurs lignes ne nomme un chantier.
   Les dessiner sous un filtre "Lagga Yard", c est imprimer les milliers de
   personnes de la societe sous le nom d un chantier qui en compte neuf cents,
   avec une mention "company-wide" en petit a cote. Le registre employes
   (reg_gender, reg_nationality, reg_division, reg_department,
   reg_labour_type, reg_category) porte les memes dimensions PAR CHANTIER:
   c est la seule source qui puisse repondre au filtre, donc c est elle qui
   parle des qu un chantier ou une section est selectionne.

   LES DEUX SOURCES NE SONT PAS CENSEES COINCIDER, ET C EST UNE INFORMATION
   POUR LE LECTEUR, PAS UN BUG A MASQUER. Le registre est un INSTANTANE DATE
   (snapshot_on); le releve est MENSUEL. Sur les chantiers communs le registre
   compte plusieurs centaines de personnes de plus que le dernier mois -- des
   transferts et deux dates d arretee differentes, pas une erreur. Aucun des
   deux chiffres n est corrige pour ressembler a l autre: chaque ligne rendue
   porte scope_source et scope_asof pour que la carte dise lequel elle montre
   et de quand il date.

   CE QUI N EST JAMAIS FAIT. Aucun total entreprise n est reparti, proratise
   ni estime par chantier. Quand la selection n atteint aucun chantier du
   registre, le calcul rend un tableau VIDE marque scope_source 'none'; il ne
   retombe pas sur le chiffre entreprise. Une carte vide qui le dit vaut mieux
   qu une carte pleine qui ment.                                             */

// Les jeux reg_* ne sont pas declares en `inputs`. Ils arrivent du meme flux
// que le reste, mais un flux plus ancien ne les porte pas, et le shim leve
// "Unknown source" pour une entree absente: la carte afficherait alors
// "Failed to load" meme sans filtre. Lus a la main, un jeu absent vaut une
// absence de couverture, pas une panne.
const skRawRows = (name) => {
  const d = (typeof window !== 'undefined' ? window : globalThis).SK_DATA;
  return (d && Array.isArray(d[name])) ? d[name] : [];
};

// reg_* et hr_sites portent le NOM imprime du chantier ("Lagga Yard"),
// siteKeys() rend des CODES ("LAGGA-YARD"). erp_sites est le seul endroit ou
// les deux se rencontrent, donc toute traduction passe par lui.
const skSiteName = (v) => String(v === null || v === undefined ? '' : v).trim().toLowerCase();

/* Ce que le filtre courant demande aux effectifs.

     filtered  un chantier ou une section est selectionne. Un filtre
               d organisation seul n en est pas un: siteKeys() rend null et le
               comportement company-wide reste inchange, mention comprise.
     names     les noms de chantiers que la selection atteint, de quoi lire
               reg_* et hr_sites, qui sont nommes et non codes.
     label     le nom de ce qui est filtre, pour que la carte le dise.
     asof      la date de l instantane du registre. Ce n est pas le mois du
               releve et les deux sont affichees telles quelles.
     missing   les chantiers de la selection que le registre ne porte pas.
               Un chantier absent du registre n est pas un chantier vide: la
               carte peut le nommer au lieu de compter le reste comme le tout. */
const hrScope = () => {
  // roadKeys en second recours: une route choisie seule atteint ses chantiers
  // au lieu de retomber sur le chiffre entreprise. C est la seule facon
  // d avoir un effectif par route, le registre RH etant nomme par chantier.
  const parRoute = !dash.params().site && !!dash.params().org;
  const keys = siteKeys() || roadKeys();
  const reg = skRawRows('reg_sites');
  const asof = (reg.find((r) => r.snapshot_on) || {}).snapshot_on || null;
  if (!keys) return { filtered: false, names: null, label: null, asof, yards: null, missing: [] };
  const { site } = dash.params();
  const erp = skRawRows('erp_sites');
  const reached = erp.filter((s) => keys.has(s.site) && s.site_name);
  const held = new Set(reg.map((r) => skSiteName(r.site_name)));
  const named = erp.find((s) => s.site === site)
    || skRawRows('dd_sites').find((s) => s.site === site) || null;
  // Sous une ROUTE, la couverture doit etre dite: le registre nomme bien plus
  // de chantiers que la route n en revendique, et un total qui ne couvre qu une
  // partie ne doit pas se lire comme le tout.
  const nommes = new Set(skRawRows('hr_sites').map((r) => skSiteName(r.name)));
  const atteints = new Set(reached.map((s) => skSiteName(s.site_name)));
  return {
    filtered: true,
    road: parRoute,
    names: atteints,
    label: parRoute
      ? (dash.params().org || null)
      : ((named && named.site_name) || site || null),
    asof,
    yards: reached.length,
    // Combien de chantiers le registre RH nomme en tout, pour que la carte
    // puisse dire "N des M chantiers declarants".
    named_total: nommes.size || null,
    named_here: [...atteints].filter((n) => nommes.has(n)).length,
    missing: reached.filter((s) => !held.has(skSiteName(s.site_name))).map((s) => s.site_name),
  };
};

// Une dimension du registre, repliee sur les chantiers de la selection.
// Rend null -- pas un tableau vide, pas zero -- quand aucun chantier atteint
// n est au registre: "le registre ne couvre pas cette selection" et "personne
// sur ce chantier" sont deux faits differents et ne doivent pas se ressembler.
const hrRegDim = (dataset, sc) => {
  if (!sc.filtered || !sc.names || !sc.names.size) return null;
  const rows = skRawRows(dataset).filter((r) => sc.names.has(skSiteName(r.site_name)));
  if (!rows.length) return null;
  const by = new Map();
  rows.forEach((r) => {
    const n = r.name === null || r.name === undefined || String(r.name).trim() === ''
      ? '(not recorded)' : String(r.name);
    by.set(n, (by.get(n) || 0) + (+r.headcount || 0));
  });
  return Array.from(by, (e) => ({ name: e[0], headcount: e[1] }))
    .sort((a, b) => b.headcount - a.headcount || a.name.localeCompare(b.name));
};

// La phrase qui remplace la mention "company-wide" de la carte. Ecrite ici et
// non dans la page, parce qu elle depend de la source qui a repondu et que
// seule la source le sait.
const hrNote = (source, sc, why) => {
  if (source === 'company') return 'company-wide';
  const who = sc.label || 'this selection';
  // Deux facons de n avoir rien a dire, et elles ne se disent pas pareil:
  // absent du registre, ou absent du dernier mois du releve.
  if (source === 'none') {
    return who + (why === 'monthly'
      ? ' \u00b7 no row in the latest monthly HR report'
      : ' \u00b7 not covered by the employee register');
  }
  if (source === 'register') {
    const base = who + ' \u00b7 employee register, ' + SK.format(sc.asof, 'date');
    return sc.missing.length
      ? base + ' \u00b7 ' + (sc.yards - sc.missing.length) + ' of ' + sc.yards + ' yards'
      : base;
  }
  if (source === 'monthly-site') {
    const base = who + ' \u00b7 monthly HR report';
    // Sous une ROUTE, dire la couverture. Le registre nomme bien plus de
    // chantiers que la route n en revendique -- 43 des 65 n ont ni projet ni
    // section -- et un total partiel annonce comme un tout est exactement le
    // defaut que ce tableau de bord s interdit. Un total dont la couverture est
    // dite reste une information; un tiret n en est pas une.
    if (sc.road && sc.named_total) {
      return base + ' \u00b7 ' + sc.named_here + ' of ' + sc.named_total
        + ' reporting yards attach to this road';
    }
    return base;
  }
  return who;
};

/* Le tampon que la carte lit pour remplacer sa mention "company-wide" par
   quelque chose de vrai. Pose sur CHAQUE ligne rendue, parce que ces calculs
   rendent des tableaux de lignes et qu un dessin lit une ligne.

     scope_source  'company'       le tableau entreprise du releve mensuel,
                                   aucun chantier filtre: la mention
                                   "company-wide" est alors justifiee.
                   'register'      le registre employes, replie sur les
                                   chantiers de la selection.
                   'monthly-site'  le releve mensuel, par la seule de ses
                                   tables qui descende au chantier (hr_sites).
                   'none'          rien ne couvre cette selection; le tableau
                                   est vide et le reste.
     scope_label   le nom de ce qui est filtre, null sans filtre.
     scope_note    la phrase prete a afficher, les trois cas couverts.
     scope_asof    la date de l instantane, sur les lignes qui en viennent.
     scope_yards   combien de chantiers la selection atteint.
     scope_missing combien d entre eux manquent AU REGISTRE. Null sur une
                   ligne qui ne vient pas du registre: ce serait un chiffre
                   de couverture pose sur une autre source.                 */
const hrStamp = (rows, source, sc, extra) => (rows || []).map((r) => Object.assign({}, r, {
  scope_source: source,
  scope_label: sc.label,
  scope_note: hrNote(source, sc),
  scope_asof: source === 'register' ? sc.asof : null,
  scope_yards: sc.filtered ? sc.yards : null,
  scope_missing: source === 'register' ? sc.missing.length : null,
}, extra || {}));

/* Ce que rend un calcul quand le registre ne couvre pas la selection: un
   tableau VIDE, qui porte sur lui-meme de quoi dire pourquoi.

   Vide, parce que c est la seule reponse vraie: le chiffre entreprise serait
   un mensonge et un zero en serait un autre. Chaque carte a deja son etat
   vide, elle n affiche donc rien de faux en attendant.

   Les drapeaux sont poses sur le TABLEAU et non sur une ligne, faute de ligne
   ou les poser. Array.isArray reste vrai et length vaut 0, donc aucun dessin
   existant ne change de comportement; celui qui veut dire pourquoi lit
   data.scope_note (data-draw="scopesrc" sait le faire) ou le calcul hr_scope,
   qui rend toujours une ligne, lui. */
const hrNoScope = (sc, why) => {
  const out = [];
  out.scope_source = 'none';
  out.scope_label = sc.label;
  out.scope_note = hrNote('none', sc, why);
  out.scope_asof = sc.asof;
  out.scope_yards = sc.yards;
  out.scope_missing = sc.missing ? sc.missing.length : null;
  // 'register': aucun chantier de la selection n est au registre.
  // 'monthly':  aucun n apparait dans la table mensuelle par chantier.
  out.scope_reason = why || 'register';
  return out;
};

// Les quatre barres de composition suivent exactement la meme regle, donc
// elles partagent le meme corps: sans filtre le tableau entreprise, avec un
// filtre le registre, et rien quand le registre ne couvre pas la selection.
//
// hrOutOfScope n est volontairement consulte que dans le premier cas: il juge
// le RELEVE mensuel, et un chantier absent du dernier mois peut tres bien
// etre au registre. Le registre repond pour lui-meme, a sa propre date.
const hrSplitScoped = (dataset, rows, months, scope) => {
  const sc = hrScope();
  if (!sc.filtered) {
    return hrStamp(hrOutOfScope(scope) ? [] : hrSplit(rows, (hrLatest(months) || {}).month), 'company', sc);
  }
  const reg = hrRegDim(dataset, sc);
  if (!reg) return hrNoScope(sc);
  return hrStamp(hrSplit(reg, null), 'register', sc);
};

/* What the month's worker grievances were about.
 *
 * The count on the card says 13 were raised and 10 were urgent; it cannot say
 * that 10 of the 13 are about bullying or unfair treatment, which is the part
 * a PS2 reviewer needs. The dataset carrying it was plumbed all the way to
 * the page and then read by nothing, so the split existed in the feed and
 * nowhere a reader could see it. */
dash.calc('hr_wg_concerns', {
  title: 'Worker grievances by concern',
  description: 'What the month\'s grievances on the online worker channel were about, largest first. Company-wide: the channel records no site, so this is withheld rather than guessed when the page is filtered to one.',
  inputs: ['wg_concerns', 'wg_months', 'filter_scope', 'period'],
  fn: (concerns, months, scope, period) => {
    const sc = (scope || [])[0] || {};
    // The channel holds no site, so under a site filter this describes some
    // other yard's complaints as well as this one's.
    if (sc.site) return [];
    // Grievances received are a flow, so they answer to the period picker.
    const win = (period || []).find((w) => w.window === 'current');
    const got = (months || []).map((m) => m.month)
      .filter((m) => !win || (m >= win.from && m <= win.to)).sort();
    const latest = got.length ? got[got.length - 1] : null;
    const mine = latest ? (concerns || []).filter((c) => c.month === latest) : [];
    const total = d3.sum(mine, (c) => +c.count || 0);
    if (!total) return [];
    return mine.slice().sort((a, b) => (+b.count || 0) - (+a.count || 0))
      .map((c) => ({ label: c.name, headcount: +c.count || 0, pct: hrPct(+c.count || 0, total) }));
  },
});

dash.calc('hr_now', {
  title: 'Workforce snapshot',
  description: 'The latest monthly HR snapshot: headcount, how it is made up, how much of it the site reports actually cover, and the register problems the HR system is flagging. Company-wide; the report is not broken down by site except for headcount.',
  inputs: ['hr_month', 'hr_gender', 'hr_nationality', 'hr_employment', 'filter_scope', 'wg_months', 'period'],
  fn: (months, gender, nationality, employment, scope, wgMonths, period) => {
    const r = hrLatest(months);
    // Nothing typed in is not the same as nobody on the register.
    if (!r) return [{ ...EMPTY_HR }];
    // A selection the workforce register cannot answer. Without this the
    // headcount fell through to the company figure, so filtering to a highway
    // section printed all 14,404 people under that section's name -- directly
    // above this tab's own note saying nothing is reported for it.
    //
    // company_scope_ok est pose ICI AUSSI, et c est le point: `scopehide` ne
    // masque que sur un refus EXPLICITE, et EMPTY_HR ne portait pas le champ.
    // Les 15 chantiers des 65 que le dernier releve mensuel n enumere pas
    // (Eleko/Refinery, Wali, Okobo, Ikot Inyang Esuk...) passent par ici: le
    // drapeau sortait `undefined`, aucune carte ne se masquait, et "Clinic
    // cases by department" et "Main conditions treated" affichaient les 7554
    // cas de TOUTE la societe sous le nom d un seul chantier -- exactement la
    // plainte que ce travail ferme pour les 50 autres.
    //
    // 'no' et non 'yes': une selection que le registre ne sait pas lire est le
    // cas ou une carte company-wide ment le plus, pas le moins. Le cas `!r`
    // ci-dessus ne le pose pas, lui: rien n est charge, rien n est filtre, et
    // masquer des cartes faute de donnees ne dirait pas la meme chose.
    if (hrOutOfScope(scope)) {
      const sc = (scope || [])[0] || {};
      return [{ ...EMPTY_HR, company_scope_ok: 'no', scope_label: sc.site_name || sc.org || null }];
    }
    const m = r.month;
    const pick = (rows, names) => d3.sum((rows || []).filter((x) => x.month === m && names.includes(x.name)), (x) => +x.headcount || 0);
    // The company figure stays the denominator for every share on this tab.
    const companyActive = +r.active || null;
    // One figure here CAN answer the site filter, because the monthly report
    // breaks headcount down by site. Nothing else on the tab can.
    const sc = (scope || [])[0] || {};
    // UNE ROUTE RETRECIT AUTANT QU UN CHANTIER.
    //
    // Cette condition exigeait un SITE. Choisir seulement une route ne la
    // declenchait donc pas, et la ligne suivante retombait sur companyActive:
    // le tableau affichait l effectif de TOUTE la societe sous le nom d une
    // seule route. Un chiffre faux se lit beaucoup plus mal qu un tiret, parce
    // que rien n avertit le lecteur.
    const retreci = !!(sc.site || sc.org);
    // Le releve mensuel ventile l effectif par chantier, donc filter_scope sait
    // le sommer sur ce que la selection atteint. Lui seul le peut ici.
    const ventile = sc.site_headcount !== null && sc.site_headcount !== undefined;
    const siteScoped = retreci && ventile;
    // Retreci mais hors de portee du registre: NULL, jamais le total societe.
    // C est le point qui manquait -- sans lui, toute selection que la source ne
    // sait pas lire reaffichait le chiffre de l entreprise sous son nom.
    const active = retreci ? (ventile ? sc.site_headcount : null) : companyActive;
    const female = pick(gender, ['Female']);
    const male = pick(gender, ['Male']);
    const genderUnknown = pick(gender, ['Not recorded', 'Unknown', 'Not specified']);
    const nigerian = pick(nationality, ['Nigerian']);
    const nonNigerian = pick(nationality, ['Non-Nigerian', 'Non Nigerian', 'Expatriate']);
    const subcon = r.subcontractors == null ? pick(employment, ['Subcontractor']) : +r.subcontractors;
    const reported = r.sites_reported == null ? null : +r.sites_reported;
    const expected = r.sites_expected == null ? null : +r.sites_expected;
    const hires = r.new_hires == null ? null : +r.new_hires;
    const exits = r.exits == null ? null : +r.exits;
    const transfers = r.transfers == null ? null : +r.transfers;
    return [{
      month: m,
      snapshot_on: r.snapshot_on || null,
      source: r.source || null,
      active,
      company_active: companyActive,
      site_scoped: siteScoped,
      // A string, because `pick` matches on the rendered value.
      scoped: siteScoped ? 'yes' : 'no',
      // Le verdict que lit `scopehide`. Des qu un site ou une section est
      // choisi, tout ce que la source ne ventile pas -- genre, nationalite,
      // divisions, qualite du registre -- cesse de pouvoir repondre, et sa
      // carte quitte la page au lieu d afficher le total entreprise sous le
      // nom du chantier. L effectif, lui, se ventile et reste.
      // On lit ici "retreci" et non "siteScoped": des qu une ROUTE ou un
      // chantier est choisi, tout ce que la source ne ventile PAS doit quitter
      // la page. Sur siteScoped, une route dont le registre ne sait rien dire
      // rouvrait toutes les cartes company-wide sous son nom.
      company_scope_ok: retreci ? 'no' : 'yes',
      scope_label: retreci ? (sc.site_name || sc.org) : null,
      // reach_yards couvre la route; site_yards ne vaut que pour un chantier.
      active_sites: siteScoped ? (sc.site_yards || sc.reach_yards || 1) : (r.active_sites == null ? null : +r.active_sites),
      company_active_sites: r.active_sites == null ? null : +r.active_sites,
      subcontractors: subcon || null,
      subcontractor_pct: hrPct(subcon, companyActive),
      expatriates: r.expatriates == null ? null : +r.expatriates,
      // A company figure, like the two chips beside it: the register's
      // subcontractor count is not broken down by site, so it can only be
      // taken off the company headcount.
      own_staff: companyActive == null ? null : companyActive - (subcon || 0),
      female: female || null, female_pct: (gender || []).length ? hrPct(female, companyActive) : null,
      male: male || null, gender_unknown: genderUnknown || null,
      nigerian: nigerian || null, nigerian_pct: (nationality || []).length ? hrPct(nigerian, companyActive) : null,
      non_nigerian: nonNigerian || null, non_nigerian_pct: hrPct(nonNigerian, companyActive),
      sites_reported: reported, sites_expected: expected,
      reporting_pct: reported == null || !expected ? null : Math.round((reported / expected) * 1000) / 10,
      sites_missing: reported == null || expected == null ? null : expected - reported,
      week_ending: r.week_ending || null,
      attendance_clocked: r.attendance_clocked == null ? null : +r.attendance_clocked,
      attendance_expected: r.attendance_expected == null ? null : +r.attendance_expected,
      attendance_pct: (r.attendance_expected && r.attendance_clocked != null)
        ? Math.round((+r.attendance_clocked / +r.attendance_expected) * 1000) / 10 : null,
      // The figure that decides whether "100% attendance" means anything: how
      // much of the workforce the clocking system expects to see at all.
      // `+null || 0` turned a month with no attendance file into a coverage of
      // 0.0% -- which reads as "the clocking system expects to see nobody",
      // a finding, rather than "no attendance data was filed".
      attendance_coverage_pct: r.attendance_expected == null
        ? null : hrPct(+r.attendance_expected, companyActive),
      unmatched_punches: r.unmatched_punches == null ? null : +r.unmatched_punches,
      new_hires: hires, exits: exits,
      terminations: r.terminations == null ? null : +r.terminations,
      resignations: exits == null || r.terminations == null ? null : exits - +r.terminations,
      transfers: transfers,
      net_change: hires == null || exits == null ? null : hires - exits,
      internal_grievances: r.internal_grievances == null ? null : +r.internal_grievances,
      // The online worker channel, for the same month. A separate mechanism
      // from internal_grievances, so it is a separate field -- and withheld
      // the moment a site is picked, because the channel records no site and
      // 10 urgent reports shown under one yard's name would be an accusation
      // the source does not make.
      //
      // Headcount is a SNAPSHOT and rightly ignores the period picker: there
      // is one register and it was read on one day. Grievances received are a
      // FLOW, so they belong to their month. Without the window check the
      // card printed November's 13 under any period the reader chose,
      // including months before the channel recorded anything.
      ...(() => {
        const win = (period || []).find((x) => x.window === 'current');
        const inWindow = !win || (m >= win.from && m <= win.to);
        const w = inWindow ? ((wgMonths || []).find((x) => x.month === m) || null) : null;
        const hide = !!sc.site;
        return {
          worker_grievances: !w || hide ? null : +w.received,
          worker_grievances_urgent: !w || hide ? null : +w.urgent,
          worker_grievances_contact: !w || hide ? null : +w.asked_contact,
          worker_grievances_source: !w || hide ? null : w.source,
          worker_grievances_scoped_out: !!w && hide,
        };
      })(),
      employees_without_division: r.employees_without_division == null ? null : +r.employees_without_division,
      sites_itemised: r.sites_itemised == null ? null : +r.sites_itemised,
      departments_itemised: r.departments_itemised == null ? null : +r.departments_itemised,
      roles_itemised: r.roles_itemised == null ? null : +r.roles_itemised,
    }];
  },
});

dash.calc('hr_months', {
  title: 'Workforce by month',
  description: 'The headcount in each monthly HR snapshot, oldest first. Company-wide while nothing is filtered; under a site or section filter the same monthly report summed over the yards the selection reaches. A month in which none of them appears stays null, so the series breaks rather than falling to zero.',
  inputs: ['hr_month', 'filter_scope', 'hr_sites'],
  fn: (months, scope, sites) => {
    const sc = hrScope();
    if (!sc.filtered && hrOutOfScope(scope)) return [];
    const rows = (months || []).filter((r) => r && r.month).slice().sort((a, b) => (a.month < b.month ? -1 : 1));
    const last = rows[rows.length - 1];
    if (!last) return sc.filtered ? hrNoScope(sc, 'monthly') : [];
    // The 12 months to the latest snapshot, like every other monthly chart on
    // the dashboard. Months with no snapshot draw nothing, which is the point:
    // the gaps say how much of the year has actually been collected.
    const [y, m] = last.month.split('-').map(Number);
    const win = d3.range(11, -1, -1).map((k) => new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7));

    /* Avec un filtre, la serie vient de hr_sites: c est le seul jeu MENSUEL
       qui descende au chantier. Le registre ne peut pas la porter -- il est
       un instantane date, une seule colonne, et en tirer douze mois serait
       inventer onze points.

       LE PARTAGE DIRECT / SOUS-TRAITANT NE SUIT PAS. Il n existe qu au total
       entreprise (hr_month.subcontractors), et hr_sites ne porte qu un
       effectif par chantier. Verser cet effectif sous "Direct employees"
       affirmerait que pas un sous-traitant ne travaille la. Les deux series
       sortent donc a null, le total sort sous `headcount`, et split_known
       'no' le dit pour que la carte montre une serie unique au lieu de deux
       series vides. */
    if (sc.filtered) {
      const scoped = new Map();
      (sites || []).forEach((r) => {
        if (!r || !r.month || !sc.names.has(skSiteName(r.name))) return;
        scoped.set(r.month, (scoped.get(r.month) || 0) + (+r.headcount || 0));
      });
      if (!scoped.size) return hrNoScope(sc, 'monthly');
      return hrStamp(win.map((mo) => {
        // Un mois ou aucun chantier de la selection n apparait est un mois
        // sans mesure, pas un mois sans personne: null, jamais zero.
        const v = scoped.has(mo) ? scoped.get(mo) : null;
        return { month: mo, active: v, headcount: v, subcontractors: null, own_staff: null };
      }), 'monthly-site', sc, { split_known: 'no' });
    }

    const by = new Map(rows.map((r) => [r.month, r]));
    return hrStamp(win.map((mo) => {
      const r = by.get(mo);
      // A month with no snapshot is unknown, not a month of nobody. The bars
      // skip a null the same way they skip a zero, but the tooltip then reads
      // an em dash instead of "0 people", and the figures cannot contradict the
      // hero card above, which already nulls these fields.
      if (!r) return { month: mo, active: null, headcount: null, subcontractors: null, own_staff: null };
      const active = +r.active || null;
      const sub = r.subcontractors == null ? null : +r.subcontractors;
      return { month: mo, active, headcount: active, subcontractors: sub, own_staff: active == null ? null : active - (sub || 0) };
    }), 'company', sc, { split_known: 'yes' });
  },
});

// hr_divisions est un tableau entreprise; reg_division porte la meme
// ventilation chantier par chantier. Voir le bloc "le filtre et les
// effectifs" plus haut pour la regle et pour les deux dates.
dash.calc('hr_division_split', {
  title: 'Where they work, by division',
  description: 'The headcount split across the operating divisions. Company-wide while nothing is filtered; from the dated employee register when a site or a section is selected, because the monthly report records no division against a yard.',
  inputs: ['hr_divisions', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => hrSplitScoped('reg_division', rows, months, scope),
});

// hr_employment est un tableau entreprise; reg_labour_type porte l employeur
// par personne, donc par chantier.
dash.calc('hr_employment_split', {
  title: 'Employment type',
  description: 'Direct employees against subcontractor workers. Company-wide while nothing is filtered; from the dated employee register when a site or a section is selected, because the monthly report records no employment type against a yard.',
  inputs: ['hr_employment', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => hrSplitScoped('reg_labour_type', rows, months, scope),
});

// hr_gender est un tableau entreprise; reg_gender porte le genre par
// personne, donc par chantier.
dash.calc('hr_gender_split', {
  title: 'Gender',
  description: 'The gender recorded on the register, including those with none recorded. Company-wide while nothing is filtered; from the dated employee register when a site or a section is selected. IFC PS2 asks for this; it is not a performance figure but it is a reported one.',
  inputs: ['hr_gender', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => hrSplitScoped('reg_gender', rows, months, scope),
});

// hr_nationality est un tableau entreprise; reg_nationality porte la
// nationalite par personne, donc par chantier. Le contenu local d un
// chantier est precisement ce qu un preteur demande par chantier.
dash.calc('hr_nationality_split', {
  title: 'Nationality',
  description: 'Nigerian against non-Nigerian workers -- the local-content figure a lender asks for. Company-wide while nothing is filtered; from the dated employee register when a site or a section is selected, because the monthly report records no nationality against a yard.',
  inputs: ['hr_nationality', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => hrSplitScoped('reg_nationality', rows, months, scope),
});

dash.calc('hr_site_rows', {
  title: 'Headcount by site',
  description: 'Every active site in the monthly HR report, largest first, and a final row for anyone the register holds with no site recorded. How many that is depends on the month and on where the figures came from: a screen that scrolls leaves people unaccounted for, a full register export does not. Under a site or section filter it lists only the yards the selection reaches, and no remainder row.',
  inputs: ['hr_sites', 'hr_month', 'erp_sites', 'filter_scope'],
  fn: (rows, months, register, scope) => {
    const sc = hrScope();
    if (!sc.filtered && hrOutOfScope(scope)) return [];
    const r = hrLatest(months) || {};
    // Le filtre nomme des chantiers, la carte ne doit donc lister que
    // ceux-la. Elle listait les 51 du mois, c est a dire toute l entreprise,
    // sous le nom d un seul. hr_sites descend au chantier, donc il n y a rien
    // a changer de source ici: il suffisait de filtrer.
    const mine = sc.filtered
      ? (rows || []).filter((x) => x && x.month === r.month && sc.names.has(skSiteName(x.name)))
      : (rows || []);
    if (sc.filtered && !mine.length) return hrNoScope(sc, 'monthly');
    const others = r.active_sites && r.sites_itemised ? r.active_sites - r.sites_itemised : null;
    // With every active site listed, what is left over is not a site at all:
    // it is the people the register holds with no site against their name.
    // Labelling that "other sites" would invent somewhere for them to be.
    const label = others > 0 ? `Other sites (${others})` : 'No site recorded';
    // Sous filtre, aucune ligne de reste: la difference entre le total
    // entreprise et la selection n est pas un chantier de la selection, et
    // les parts se lisent sur l effectif atteint, pas sur celui de la boite.
    const total = sc.filtered ? d3.sum(mine, (x) => +x.headcount || 0) : (r.company_active || r.active);
    const out = hrRank(mine, r.month, total, sc.filtered ? null : label);
    // The site filter works on the register's CODE; these rows carry the name
    // the HR screen prints. Match them up where the names agree, and leave
    // `site` null where they do not rather than inventing a code: a click
    // that filtered the page to a code nothing else uses would empty every
    // other tab without saying why.
    const byName = new Map((register || []).map((s) => [String(s.site_name || '').trim().toLowerCase(), s.site]));
    return hrStamp(out.map((x) => Object.assign({}, x, {
      site: x.kind === 'gap' ? null : byName.get(String(x.label).trim().toLowerCase()) || null,
    })), sc.filtered ? 'monthly-site' : 'company', sc);
  },
});

dash.calc('hr_department_rows', {
  title: 'Headcount by department',
  description: 'The departments itemised in the monthly HR report, largest first, and the remainder of the workforce as one further row. Under a site or section filter the figures come from the dated employee register instead, the only source that records a department against a yard; the register itemises everyone, so there is no remainder row and no month to match.',
  inputs: ['hr_departments', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => {
    const sc = hrScope();
    if (!sc.filtered) {
      if (hrOutOfScope(scope)) return [];
      const r = hrLatest(months) || {};
      return hrStamp(hrRank(rows, r.month, r.company_active || r.active, 'Departments not itemised in the report'), 'company', sc);
    }
    // hr_departments ne nomme aucun chantier: filtre, il repetait le total
    // entreprise sous le nom du chantier choisi. Le registre porte un
    // departement par personne, donc par chantier.
    const reg = hrRegDim('reg_department', sc);
    if (!reg) return hrNoScope(sc);
    // Pas de ligne "non ventile": au registre chaque personne du chantier
    // porte un departement, "(not recorded)" compris, donc les barres
    // additionnent deja l effectif du chantier. Il n y a pas de reste a
    // montrer, et en fabriquer un contre le total entreprise serait faux.
    return hrStamp(hrRank(reg, null, d3.sum(reg, (x) => x.headcount), null), 'register', sc);
  },
});

dash.calc('hr_role_rows', {
  title: 'Headcount by job role',
  description: 'The job roles itemised in the monthly HR report, largest first, and the remainder of the workforce as one further row. Under a site or section filter the only per-yard source is the employee register, whose department column IS the trade, so the rows then repeat the department card; scope_dimension and scope_same_as say so rather than passing it off as a second measurement.',
  inputs: ['hr_roles', 'hr_month', 'filter_scope'],
  fn: (rows, months, scope) => {
    const sc = hrScope();
    if (!sc.filtered) {
      if (hrOutOfScope(scope)) return [];
      const r = hrLatest(months) || {};
      return hrStamp(hrRank(rows, r.month, r.company_active || r.active, 'Roles not itemised in the report'),
        'company', sc, { scope_dimension: 'role' });
    }
    /* Le registre ne porte pas de metier a lui: sa colonne department EST le
       metier (Concrete Works, Driver, Laboratory, Plant Operator). Filtree,
       cette carte montre donc les memes barres que "Headcount by department"
       juste au-dessus. C est dit plutot que deguise:
         scope_dimension 'trade'  ce que les barres mesurent reellement,
         scope_same_as            la carte jumelle, pour que celle-ci se
                                  masque ou change de titre au lieu de passer
                                  pour une seconde mesure independante.
       La seule autre option serait de ventiler le total entreprise des
       metiers par chantier, c est a dire d inventer les chiffres. */
    const reg = hrRegDim('reg_department', sc);
    if (!reg) return hrNoScope(sc);
    return hrStamp(hrRank(reg, null, d3.sum(reg, (x) => x.headcount), null), 'register', sc,
      { scope_dimension: 'trade', scope_same_as: 'hr_department_rows' });
  },
});

/* Une ligne, toujours, pour les cartes Effectifs.

   Les calculs ci-dessus tamponnent chacune de leurs lignes, ce qui suffit a
   une carte qui en dessine. Il reste le cas ou il n y a aucune ligne -- le
   registre ne couvre pas la selection -- et celui d un en-tete de section qui
   doit parler avant que la carte ait dessine quoi que ce soit. Ce calcul rend
   une ligne dans tous les cas, filtre ou non, vide ou non.

   Il dit aussi ce que les deux sources ne disent pas ensemble: scope_month est
   le mois du releve, scope_asof la date de l instantane du registre. Les deux
   sont ecrits, parce qu ils ne sont pas censes coincider et que le lecteur a
   le droit de savoir lequel il regarde. */
dash.calc('hr_scope', {
  title: 'Workforce: where the figures come from',
  description: 'Which source answers the workforce breakdowns under the current filter: the company-wide monthly report when nothing is selected, the dated employee register when a site or a section is, and nothing at all when the register does not cover the selection. Carries both dates, the number of yards reached and the names of those the register does not hold.',
  inputs: ['hr_month', 'filter_scope'],
  fn: (months) => {
    const sc = hrScope();
    const covered = sc.filtered ? sc.yards - sc.missing.length : null;
    const source = !sc.filtered ? 'company' : (covered ? 'register' : 'none');
    return [{
      filtered: sc.filtered ? 'yes' : 'no',
      // La source des six cartes alimentees par le registre.
      scope_source: source,
      // Celle des deux cartes que le releve mensuel sait deja ventiler par
      // chantier: "Headcount by site" et "Headcount by month".
      scope_source_monthly: sc.filtered ? 'monthly-site' : 'company',
      scope_label: sc.label,
      scope_note: hrNote(source, sc),
      scope_note_monthly: hrNote(sc.filtered ? 'monthly-site' : 'company', sc),
      // La date de l instantane du registre, et le mois du releve. Deux
      // dates, deux chiffres, aucune des deux corrigee pour l autre.
      scope_asof: sc.asof,
      scope_month: (hrLatest(months) || {}).month || null,
      scope_yards: sc.filtered ? sc.yards : null,
      scope_yards_covered: covered,
      scope_missing: sc.filtered ? sc.missing.length : null,
      // Nommes, pour qu un chantier absent du registre soit visible plutot
      // que fondu dans un total qui ne le contient pas.
      scope_missing_names: sc.filtered && sc.missing.length ? sc.missing.join(', ') : null,
    }];
  },
});

/* ------------------------------------------------------------------ what the filter actually reaches */

/* The site filter runs over TWO registers that do not share a single code:
 *
 *   erp_sites  — Hitech's own 65 sites, org "Hitech Construction".
 *                Safety, Health, Environment and Workforce hang off these.
 *   dd_sites   — the 11 highway sections of the financed projects, orgs
 *                "LCCH" and "Sokoto Badagry". Grievances hang off these.
 *
 * One dropdown offers both, so picking "Maruwa Plant Yard" used to empty the
 * grievance tab and picking "Section 3a" used to empty the operational tabs,
 * in both cases silently — the tab just said "No data", which on this
 * dashboard means "the source is not connected". It is a different thing and
 * it has to read differently.
 */
dash.calc('filter_scope', {
  title: 'What the current filter reaches',
  description: 'Whether the selected site belongs to the operational register (Hitech sites: safety, health, environment, workforce) or to the grievance register (highway sections), so a tab that cannot answer the filter can say why instead of reporting nothing.',
  inputs: ['erp_sites', 'dd_sites', 'hr_sites', 'hr_month'],
  fn: (erpSites, ddSites, hrSites, months) => {
    const { org, site } = dash.params();
    const erpAll = erpSites || [];
    const ddAll = ddSites || [];
    // What the selection reaches once the place map has expanded it, not what
    // was literally clicked: a section reaches its yards, a yard its section.
    const keys = siteKeys();
    // ROUTE SEULE: siteKeys() ne rend rien faute de chantier, et le repli
    // tombait sur orgOk -- qui compare org a une ligne du registre ERP, laquelle
    // porte le CONTRACTANT. Aucune ligne ne passait, donc inErp etait faux,
    // covers_operational faux, et hrOutOfScope vidait TOUTES les cartes RH.
    // C est pour cela que choisir une route ne donnait que des tirets alors que
    // le registre nomme bien chaque chantier et porte son effectif.
    const keysEff = keys || roadKeys();
    const erp = keysEff ? erpAll.filter((s) => keysEff.has(s.site))
      : erpAll.filter((s) => siteOfOrg(s, org));
    const dd = keys ? ddAll.filter((s) => keys.has(s.site)) : ddAll.filter((s) => orgOk(s));

    // Ce que la selection atteint du registre, pour que les compteurs de
    // securite disent sur quelle part ils portent au lieu d’un zero nu.
    // keysEff: la couverture doit decrire la ROUTE quand c est elle qui est
    // choisie, sinon la carte annonce "4 chantiers" pour une route qui en a deux.
    const coverage = sectionCoverage(erpAll, keysEff);
    const inErp = erp.length > 0;
    const inDd = dd.length > 0;
    const namedRow = site
      ? (erpAll.find((s) => s.site === site) || ddAll.find((s) => s.site === site) || null)
      : null;
    const named = site ? ((namedRow || {}).site_name || site) : null;

    // The headcount of every yard the filter reaches. Summing one yard was
    // right while a filter could only ever name one; a section covers several,
    // and taking the company figure instead put 14,404 under a section that
    // holds a few hundred people.
    const month = (hrLatest(months) || {}).month;
    const reached = new Set(erp.map((x) => x.site_name));
    // Also when only an organisation is chosen: picking a road should give
    // that road's headcount, not the contractor's company total.
    // keysEff et non site: une route seule retrecit aussi, et c est tout
    // l objet de la demande -- voir un total par route sans descendre au chantier.
    const narrowed = keysEff && erp.length && erp.length < erpAll.length;
    const rows = narrowed && month
      ? (hrSites || []).filter((x) => x.month === month && reached.has(x.name))
      : [];
    const row = rows.length ? { headcount: d3.sum(rows, (x) => +x.headcount || 0) } : null;

    return [{
      org: org || null,
      site: site || null,
      site_name: named,
      // Which register's organisation the selection actually belongs to.
      // orgOk returns true for every row once a site is set, so the chosen org
      // is inert under a site filter -- printing it on a cover would assert a
      // narrowing that was never applied. null when the code is in neither
      // register, which the cover then says plainly rather than guessing.
      site_org: site ? ((namedRow || {}).org_name || (namedRow || {}).org || null) : null,
      covers_operational: inErp,
      // Combien de chantiers la selection atteint, combien le registre en
      // rattache a une section, et combien lui echappent entierement.
      reach_yards: coverage ? coverage.reached : null,
      reach_placed: coverage ? coverage.placed : null,
      reach_unplaced: coverage ? coverage.unplaced : null,
      reach_partial: coverage && coverage.partial ? 'yes' : 'no',
      covers_community: inDd,
      // 'none' when nothing is filtered; otherwise which register answers.
      kind: !site && !org ? 'none' : inErp && inDd ? 'both' : inErp ? 'operational' : inDd ? 'community' : 'unknown',
      site_headcount: row ? +row.headcount || 0 : null,
      // Which month site_headcount was looked for in, so a tab that is blank
      // because that month's export skipped the yard can name the month
      // rather than leaving the reader to assume the yard is empty.
      hr_month: month || null,
      // How many yards that headcount is summed over: 1 for a yard, several
      // for a section, null when nothing is filtered.
      site_yards: site ? erp.length : null,
    }];
  },
});

/* ------------------------------------------------------------------ HSE weekly reports */

/* The leading indicators, the observations and the coverage behind them, from
   the latest monthly aggregate of the weekly HSE reports.

   Leading indicators are the point of this panel. Lagging figures tell you
   what already went wrong; trainings, toolbox talks, inspections and drills
   tell you what is being done so it does not. A month of zero incidents on
   one site report in ten says nothing; thirty inspections and seventeen
   toolbox talks at least say someone was looking. */
dash.calc('hse_now', {
  title: 'HSE reports: leading indicators and coverage',
  description: 'The latest month of the weekly HSE reports: leading indicators (trainings, people trained, toolbox talks, pep talks, inspections, emergency drills), the unsafe acts and conditions observed, and how many sites actually reported. Company totals; the reports are not broken down by site on this panel.',
  inputs: ['hse_month', 'period'],
  fn: (rows, period) => {
    const cur = (period || []).find((w) => w.window === 'current');
    const { org, site } = dash.params();
    const inScope = (rows || []).filter((r) => orgOk(r) && siteOk(r));
    const rs = cur ? inScope.filter((r) => r.month >= cur.from && r.month <= cur.to) : inScope;
    if (!rs.length) {
      return [{ month: null, trainings: null, people_trained: null, toolbox_talks: null, pep_talks: null,
        inspections: null, emergency_drills: null, leading_total: null,
        first_aid_cases: null, medical_treatment_cases: null, unsafe_acts: null, unsafe_conditions: null,
        observations: null, sites_reported: null, sites_expected: null, reporting_pct: null,
        sites_missing: null, week_ending: null, weekly_reports_in_month: null,
        manhours_all_staff: null, manhours_hitech_staff: null, manhours_conflict: 'no',
        snapshot_on: null }];
    }
    const sum = (f) => (rs.some((r) => r[f] !== null && r[f] !== undefined) ? d3.sum(rs, (r) => +r[f] || 0) : null);
    const last = rs[rs.length - 1];
    const add = (...vals) => (vals.every((v) => v === null) ? null : d3.sum(vals, (v) => +v || 0));

    const all = last.manhours_all_staff == null ? null : +last.manhours_all_staff;
    const hitech = last.manhours_hitech_staff == null ? null : +last.manhours_hitech_staff;
    const reported = last.sites_reported == null ? null : +last.sites_reported;
    const expected = last.sites_expected == null ? null : +last.sites_expected;

    return [{
      month: last.month,
      snapshot_on: last.snapshot_on || null,
      trainings: sum('trainings'),
      people_trained: sum('persons_trained'),
      toolbox_talks: sum('toolbox_talks'),
      pep_talks: sum('pep_talks'),
      inspections: sum('inspections'),
      emergency_drills: sum('emergency_drills'),
      // One number for "how much prevention work was recorded at all".
      leading_total: add(sum('trainings'), sum('toolbox_talks'), sum('pep_talks'), sum('inspections'), sum('emergency_drills')),

      first_aid_cases: sum('first_aid_cases'),
      medical_treatment_cases: sum('mtc'),
      unsafe_acts: sum('unsafe_acts'),
      unsafe_conditions: sum('unsafe_conditions'),
      observations: add(sum('unsafe_acts'), sum('unsafe_conditions')),

      sites_reported: reported,
      sites_expected: expected,
      reporting_pct: reported == null || !expected ? null : Math.round((reported / expected) * 1000) / 10,
      sites_missing: reported == null || expected == null ? null : expected - reported,
      week_ending: last.week_ending || null,
      weekly_reports_in_month: last.weekly_reports_in_month == null ? null : +last.weekly_reports_in_month,

      manhours_all_staff: all,
      manhours_hitech_staff: hitech,
      // All staff cannot be fewer hours than a subset of staff. Flagged rather
      // than resolved, because resolving it would mean choosing a denominator
      // the source itself does not agree on.
      manhours_conflict: all !== null && hitech !== null && all < hitech ? 'yes' : 'no',
    }];
  },
});
if (typeof window !== 'undefined') window.SK_SCOPE = { siteKeys };
