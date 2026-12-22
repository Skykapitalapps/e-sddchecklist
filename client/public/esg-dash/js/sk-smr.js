/* SMR export: section 3 "E&S Performance Summary", Table 8 "Consolidated E&S
   Performance Dashboard".

   SK.smrRows() returns the template's 41 rows, in the template's order, with
   the template's own label, unit and target, each resolved against the live
   registers under the dashboard's current org/site filter.

   The one rule the whole table hangs on: a figure nothing measured is null and
   renders as an em dash. A measured zero is 0. Nothing here ever turns an
   absent register into a reassuring zero. */
(function () {
  const SK = (window.SK = window.SK || {});

  const rowsOf = (id) => {
    try {
      const d = dash.data(id);
      return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
    } catch (e) { return []; }
  };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Table 8 prints P1 | P2 | P3.
  const MAX_COLS = 3;

  const monthRange = (from, to) => {
    const out = [];
    let [y, m] = from.split('-').map(Number);
    const [ey, em] = to.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      out.push(String(y) + '-' + String(m).padStart(2, '0'));
      if (++m > 12) { m = 1; y += 1; }
      if (out.length > 600) break;
    }
    return out;
  };

  // A column no row carries is unknown, not zero -- the same guard every calc
  // on this dashboard uses.
  const sumOf = (rs, f) => (rs.length && rs.some((r) => r[f] !== null && r[f] !== undefined)
    ? rs.reduce((a, r) => a + (+r[f] || 0), 0)
    : null);

  const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
  const r2 = (v) => (v === null ? null : Math.round(v * 100) / 100);

  SK.smrRows = function smrRows(opts) {
    const o = opts || {};
    const maxCols = o.maxColumns || MAX_COLS;
    const { org, site } = (typeof dash !== 'undefined' && dash.params) ? dash.params() : { org: '', site: '' };

    const cur = rowsOf('period').find((w) => w.window === 'current') || null;
    // The FULL window drives every "Period Total"; the columns are the last
    // few months of it, because the template prints at most P1-P6.
    const all = cur ? monthRange(cur.from, cur.to) : [];
    const shown = all.length > maxCols ? all.slice(all.length - maxCols) : all;
    // Years on the labels only when the window needs them to be unambiguous.
    const spansYears = !!cur && cur.from.slice(0, 4) !== cur.to.slice(0, 4);
    const columns = shown.map((m) => ({
      key: m,
      label: MONTHS[+m.slice(5, 7) - 1] + (spansYears ? ' ' + m.slice(2, 4) : ''),
    }));
    const inWin = (m) => !!m && !!cur && m >= cur.from && m <= cur.to;

    // Les deux registres n appellent pas une route pareil.
    //
    // Le registre des doleances porte grv_projects.name ("LCCH"), tandis que
    // les lignes de section construites depuis le registre des chantiers
    // portent project_name ("Lagos-Calabar Coastal Road"). Le menu propose les
    // deux. Avec une egalite litterale, choisir le nom long ne correspondait a
    // AUCUNE ligne de doleance: le tableau rendait absent() -- "inconnu" --
    // pour une route dont le registre est pourtant rempli, sous une couverture
    // qui nomme cette route. Un preteur y lisait l absence de doleances.
    //
    // On resout par alias, dans cet ordre, du plus sur au moins sur:
    //   1. egalite exacte
    //   2. la paire (project, project_name) du registre des chantiers, qui
    //      relie "LCCH" a "Lagos-Calabar Coastal Road" de source sure
    //   3. a defaut, forme normalisee dont l une prefixe l autre, ce qui relie
    //      "Sokoto Badagry" a "Sokoto-Badagry Super Highway" sans rapprocher
    //      deux routes distinctes, leurs premiers mots differant.
    const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const orgAliases = (() => {
      if (!org) return null;
      const want = norm(org);
      const set = new Set([org]);
      rowsOf('erp_sites').forEach((s) => {
        const code = s.project;
        const long = s.project_name;
        if (!code || !long) return;
        if (norm(code) === want || norm(long) === want) { set.add(code); set.add(long); }
      });
      return set;
    })();
    const orgOk = (r) => {
      if (!org) return true;
      if (r.org === org) return true;
      if (orgAliases && orgAliases.has(r.org)) return true;
      const a = norm(r.org);
      const b = norm(org);
      return !!a && !!b && (a.startsWith(b) || b.startsWith(a));
    };
    // Une SECTION ENTIERE n est portee par aucune ligne.
    //
    // Le menu offre "Section 1 (whole section)", dont le code est
    // ROLLUP:<route>:<chiffre>. Ce code est une etiquette de regroupement: il
    // n existe dans AUCUN registre. Comparer r.site a ce code ne rendait donc
    // jamais rien, et le SMR sortait ses 41 lignes entierement en tirets sous
    // un en-tete qui nommait correctement la section -- une feuille d apparence
    // complete ou chaque cellule etait vide.
    //
    // Il faut l ouvrir vers les lignes reelles, dans les DEUX vocabulaires:
    // les chantiers de cette route et de ce chiffre, et les sections de
    // doleances de la meme route, qui ecrivent leur section autrement
    // ("Sokoto Section 1") mais portent le meme chiffre de tete.
    const siteKeys = (() => {
      if (!site) return null;
      const roll = /^ROLLUP:([^:]+):(\d+)$/.exec(site);
      if (!roll) return new Set([site]);
      const keys = new Set();
      const route = roll[1];
      const chiffre = roll[2];
      // Le chiffre OU QU IL SOIT, pas seulement en tete: un chantier ecrit sa
      // section '1A', mais le registre des doleances ecrit 'Sokoto Section 1'.
      // N accepter qu un chiffre initial ne trouvait donc aucune doleance, et
      // la feuille restait vide pour l autre moitie du probleme.
      const tete = (v) => (String(v || '').match(/(\d+)/) || [])[1] || null;
      rowsOf('erp_sites').forEach((s2) => {
        const memeRoute = s2.project === route || s2.project_name === route
          || norm(s2.project) === norm(route) || norm(s2.project_name) === norm(route);
        if (memeRoute && tete(s2.section) === chiffre) keys.add(s2.site);
      });
      rowsOf('dd_sites').forEach((s2) => {
        const memeRoute = [s2.org, s2.org_name, s2.rollup_project].some((v) => {
          const h = norm(v);
          const w = norm(route);
          return h && w && (h === w || h.startsWith(w) || w.startsWith(h));
        });
        if (memeRoute && tete(s2.site_name) === chiffre) keys.add(s2.site);
      });
      // Rien derriere ce code: on ne restreint pas sur le site plutot que de
      // rendre une feuille entierement vide. L en-tete nomme deja la section,
      // et orgOk garde la route.
      return keys.size ? keys : null;
    })();
    const scoped = (r) => orgOk(r) && (!siteKeys || siteKeys.has(r.site));

    /* ---------------------------------------------------------- registers */
    const hse = rowsOf('hse_month').filter(scoped);
    const hseAt = (m) => hse.filter((r) => r.month === m);
    const hseWin = hse.filter((r) => inWin(r.month));

    // The HR register is a company total with no org or site on it, so a
    // filtered SMR cannot answer for its own project: scoped, it empties.
    // Company-wide under a filter would be a reassuring figure with nothing
    // behind it for the project the document is about.
    const hr = rowsOf('hr_month').filter(scoped);
    const grv = rowsOf('dd_grievances').filter(scoped);
    // Baseline chemistry is the environment as it was found, not this period's
    // performance, so it can never become an exceedance count.
    const env = rowsOf('dd_env_monitoring').filter((r) => scoped(r) && r.is_baseline === false);

    const factor = (k) => {
      const r = rowsOf('targets_factors').find((x) => x.key === k);
      return r && r.value !== null && r.value !== undefined ? +r.value : null;
    };

    /* ------------------------------------------------------------ builders */
    const nulls = () => shown.map(() => null);
    const row = (label, unit, target, fmt, cells, total) => ({
      label, unit, target, cells: cells || nulls(), total: total === undefined ? null : total, fmt,
    });
    // Nothing in any register answers this indicator.
    const absent = (label, unit, target, fmt) => row(label, unit, target, fmt, nulls(), null);

    // A monthly flow off the HSE reports.
    const hseRow = (label, unit, target, field, fmt) => row(
      label, unit, target, fmt || 'int',
      shown.map((m) => sumOf(hseAt(m), field)),
      sumOf(hseWin, field),
    );

    /* -------------------------------------------------------------- rates */
    // "All staff" hours smaller than the HITECH-staff subset is the source
    // contradicting itself; a rate is not divided by a denominator its own
    // source disagrees on.
    const hoursOf = (rs) => {
      const mh = sumOf(rs, 'manhours');
      if (mh) return mh;
      const all2 = sumOf(rs, 'manhours_all_staff');
      const hit = sumOf(rs, 'manhours_hitech_staff');
      if (all2 && !(hit !== null && all2 < hit)) return all2;
      return null;
    };
    const afr = (rs) => {
      const lti = sumOf(rs, 'lti');
      const h = hoursOf(rs);
      return lti !== null && h ? r2(lti * 2e5 / h) : null;
    };
    // The weekly report prints TRIR itself; take it where exactly one report
    // covers the span, otherwise derive it.
    const trir = (rs) => {
      // Exactly one SOURCE ROW in the span, not one row that happens to
      // carry the column: with two months reported and only one carrying a
      // printed rate, that month's rate was being published as the window's.
      if (rs.length === 1 && rs[0].trir !== null && rs[0].trir !== undefined) return +rs[0].trir;
      const tri = sumOf(rs, 'tri');
      const h = hoursOf(rs);
      return tri !== null && h ? r2(tri * 2e5 / h) : null;
    };

    /* --------------------------------------------------------- fatalities */
    // Le registre medical ne peut PAS alimenter cette ligne.
    //
    // Elle siege sous "OCCUPATIONAL HEALTH & SAFETY (cross-ref PS2.2)" avec
    // une cible de "0 (absolute)": un preteur y lit des deces LIES AU TRAVAIL.
    // Or ohs_fatalities vient du rapport mensuel de la clinique de chantier,
    // qui enregistre les deces vus par la clinique sans aucun marqueur de lien
    // avec le travail -- la forme de ligne n en porte pas. Un deces naturel
    // survenu sur site remontait donc en deces professionnel PS2.2, sans que
    // rien ne permette de le distinguer.
    //
    // Pire, hse_month porte site:null tandis que ohs_month porte le code du
    // chantier: sous un filtre par chantier, la moitie HSE disparaissait et le
    // chiffre imprime devenait purement medical, toujours sans le dire.
    //
    // On ne garde que le registre HSE, qui est celui du lien au travail. Un
    // mois sans releve HSE rend null, donc un tiret -- l absence de mesure se
    // dit, elle ne s emprunte pas a un autre registre.
    const fatalAt = (m) => sumOf(hseAt(m), 'fatalities');
    const fatalTotal = (() => {
      const vs = all.map(fatalAt).filter((v) => v !== null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
    })();

    /* -------------------------------------------------------- grievances */
    // A filter that reaches no grievance leaves the register unknown, not
    // clean. Where it does reach the register, a month with none is a measured
    // zero: the register is live and recorded nothing.
    const grvRow = (label, unit, target, pred) => {
      if (!grv.length) return absent(label, unit, target, 'int');
      return row(label, unit, target, 'int',
        shown.map((m) => grv.filter((r) => (r.received_on || '').slice(0, 7) === m && pred(r)).length),
        grv.filter((r) => inWin((r.received_on || '').slice(0, 7)) && pred(r)).length);
    };

    // Closures have to be counted by the date they closed. Most imported rows
    // carry no closure date, so any count is a known undercount -- unknown
    // beats a wrong number that reads as performance.
    const closedRow = (() => {
      const closed = grv.filter((r) => r.status === 'closed');
      const dated = closed.filter((r) => r.closed_on);
      if (!closed.length || dated.length !== closed.length) return { cells: nulls(), total: null };
      return {
        cells: shown.map((m) => dated.filter((r) => r.closed_on.slice(0, 7) === m).length),
        total: dated.filter((r) => inWin(r.closed_on.slice(0, 7))).length,
      };
    })();

    const ENV_NATURE = ['Noise and vibration', 'Pollution (air, water, soil)'];

    // A stock, not a flow: the register carries today's status with no
    // history, so only the period end is knowable.
    // The register keeps today's status with no history, so "open at period
    // end" can only be approximated. Excluding receipts after the period end
    // is the part that IS knowable; without it a July-September report counted
    // grievances that did not exist when the period closed.
    const rapOpen = grv.length
      ? grv.filter((r) => r.status === 'open'
        && r.nature_group === 'Land, livelihood and compensation'
        && (!cur || !r.received_on || r.received_on.slice(0, 7) <= cur.to)).length
      : null;

    /* ------------------------------------------------- monitoring domains */
    const outside = (r) => (r.limit_max !== null && r.limit_max !== undefined && +r.value > +r.limit_max)
      || (r.limit_min !== null && r.limit_min !== undefined && +r.value < +r.limit_min);
    // Deux corrections ici, toutes deux sur ce que le chiffre VEUT DIRE.
    //
    // 1. Une ligne de dd_env_monitoring est UN RELEVE -- un parametre, a une
    //    station, pour une campagne. Une seule campagne a une seule station
    //    produisait donc autant de "incidents" qu elle avait de parametres
    //    hors limite. Le mot incident se lit comme un evenement distinct, et
    //    gonflait mecaniquement le chiffre. Les libelles disent maintenant
    //    "readings outside limit", ce que le compte mesure vraiment.
    //
    // 2. Le serveur marque chaque releve scorable ou non (une mesure sans
    //    limite n est ni conforme ni non conforme). Ce drapeau n etait jamais
    //    lu: un mois dont AUCUN releve n avait de limite imprimait un zero
    //    mesure -- "aucun depassement" -- alors que rien n avait pu etre
    //    evalue. On ne compte que les relevés evaluables, et un mois sans
    //    aucun releve evaluable rend null, donc un tiret.
    const scorableOf = (r) => r.scorable !== false;
    const exceed = (label, target, domain) => {
      const rs = env.filter((r) => r.domain === domain && r.campaign_date && scorableOf(r));
      const win = rs.filter((r) => inWin(r.campaign_date.slice(0, 7)));
      return row(label, 'no.', target, 'int',
        shown.map((m) => {
          const g = rs.filter((r) => r.campaign_date.slice(0, 7) === m);
          return g.length ? g.filter(outside).length : null;
        }),
        win.length ? win.filter(outside).length : null);
    };

    /* ----------------------------------------------------- workforce share */
    // A share of nothing is unknown, not 0%. The period figure is the latest
    // snapshot inside the window: a percentage cannot be added up.
    // A share of the register, over the register's own headcount.
    //
    // It is only a share if the register actually recorded the attribute. In
    // November 1,445 of 15,488 rows have no nationality at all, and the old
    // arithmetic counted every one of them as not-local: "% local workforce"
    // fell from 96.3 to 89.4 without a single worker changing, which in a
    // lender's report reads as local content going backwards.
    //
    // Nor is the other reading available. Dropping the blanks from the
    // denominator gives 98.6, and that is just as unfounded -- all the figure
    // honestly supports is "somewhere between 89.4 and 98.6". A nine-point
    // band is not a percentage to one decimal, so the month does not state
    // one. The dashboard's own workforce tab says why, naming the 1,445.
    const UNRECORDED = ['Not recorded', 'Unknown', 'Not specified', 'Unassigned'];
    const share = (label, target, register, names) => {
      const reg = rowsOf(register).filter(scoped);
      const at = (m) => {
        const base = hr.find((r) => r.month === m);
        const active = base ? +base.active || null : null;
        const mine = reg.filter((r) => r.month === m);
        const hits = mine.filter((r) => names.indexOf(r.name) >= 0);
        if (!active || !hits.length) return null;
        // Tolerated below 1% of the register: October's four unrecorded
        // genders cannot move a figure shown to one decimal.
        const blank = mine.filter((r) => UNRECORDED.indexOf(r.name) >= 0)
          .reduce((a, r) => a + (+r.headcount || 0), 0);
        if (blank / active > 0.01) return null;
        return r1((hits.reduce((a, r) => a + (+r.headcount || 0), 0) / active) * 100);
      };
      // The period figure is the latest month the register was READ, whether
      // or not that month can state the share. Taking the latest month that
      // could would have printed October's 96.3 as the current position while
      // November sat beside it as an em dash.
      const read = all.filter((m) => hr.some((r) => r.month === m));
      const last = read.length ? read[read.length - 1] : null;
      return row(label, '%', target, 'pct1', shown.map(at), last ? at(last) : null);
    };

    /* -------------------------------------------------------- environment */
    const waterOf = (rs) => { const v = sumOf(rs, 'water_l'); return v === null ? null : Math.round(v / 1000); };
    // The report gives tCO2e; the template asks for kg CO2e.
    const ghgOf = (rs) => {
      const rep = sumOf(rs, 'scope1_reported');
      if (rep !== null) return Math.round(rep * 1000);
      const d = sumOf(rs, 'diesel_l');
      const f = factor('diesel_factor');
      return d !== null && f ? Math.round(d * f * 1000) : null;
    };
    const derived = (label, unit, target, fn) => row(label, unit, target, 'int',
      shown.map((m) => fn(hseAt(m))), fn(hseWin));

    /* -------------------------------------------------------------- table */
    const groups = [
      {
        title: 'OCCUPATIONAL HEALTH & SAFETY (cross-ref PS2.2)',
        rows: [
          hseRow('Near-miss events', 'no.', '\u22651 / site / week', 'near_misses'),
          hseRow('First-aid cases (FAC)', 'no.', 'Track; downward trend', 'first_aid_cases'),
          hseRow('Medical treatment cases', 'no.', 'Track', 'mtc'),
          hseRow('Lost Time Incidents (LTI)', 'no.', '0; investigate <24 h', 'lti'),
          row('Accident Frequency Rate (AFR)', 'rate', '\u22640.6 / 200,000 h', 'rate',
            shown.map((m) => afr(hseAt(m))), afr(hseWin)),
          row('Total Recordable Incident Rate (TRIR)', 'rate', '\u22643.5 / 200,000 h', 'rate',
            shown.map((m) => trir(hseAt(m))), trir(hseWin)),
          absent('DART rate', 'rate', '0', 'rate'),
          absent('Days lost (LTI)', 'days', 'Track; target 0', 'int'),
          row('Fatalities (worker)', 'no.', '0 (absolute)', 'int', shown.map(fatalAt), fatalTotal),
          absent('Property-damage incidents', 'no.', '\u22641 / month; target 0', 'int'),
          absent('Vehicle / road-traffic incidents (works)', 'no.', '\u22641 / month; target 0', 'int'),
          hseRow('Emergency drills / exercises', 'no.', '\u22651 / quarter / site', 'emergency_drills'),
        ],
      },
      {
        title: 'ENVIRONMENT (cross-ref PS3)',
        rows: [
          exceed('Air-quality / dust readings outside limit', '0 / month', 'air_quality'),
          exceed('Noise / vibration readings outside limit', '0 / month', 'noise'),
          grvRow('Environmental complaints (noise, vibration, pollution)', 'no.', '0 / month',
            (r) => ENV_NATURE.indexOf(r.nature) >= 0),
          absent('On-site soil / fuel / hazmat spill incidents', 'no.', '0', 'int'),
          absent('Spills reaching soil / watercourse', 'no.', '0', 'int'),
          // The register records cleared AREA with no planned/unplanned flag,
          // so it cannot answer for events.
          absent('Unplanned vegetation / habitat clearance events', 'no.', '0', 'int'),
          absent('Wildlife incidents / mortality', 'no.', 'Log & investigate <5 d', 'int'),
          absent('Waste recycled / reused', '%', '\u226570% (municipal)', 'pct1'),
          // Hazardous waste is weighed, but nothing splits it by disposal route.
          absent('Hazardous waste via licensed contractor', '%', '100% tracked', 'pct1'),
          hseRow('Wastewater discharged / treated (compliant)', 'm\u00b3', '100% compliant', 'effluent_m3'),
          derived('Water abstracted (construction)', 'm\u00b3', 'Within permit', waterOf),
          hseRow('Fuel consumption (Scope 1)', 'litres', 'No unexplained rise', 'diesel_l'),
          derived('GHG emissions \u2014 Scope 1 only', 'kg CO\u2082e', 'Report', ghgOf),
        ],
      },
      {
        title: 'SOCIAL (cross-ref PS1.4/PS1.5, PS4, PS5)',
        rows: [
          grvRow('Community grievances received', 'no.', 'Log all', () => true),
          row('Community grievances closed this period', 'no.', '\u226590% within 2 weeks', 'int',
            closedRow.cells, closedRow.total),
          absent('Average grievance resolution time', 'days', '\u226414', 'rate'),
          absent('Stakeholder engagement activities', 'no.', '\u22651 / month (community)', 'int'),
          absent('Community awareness sessions delivered', 'no.', 'Track', 'int'),
          share('% Nigerian nationals', 'Maximise; track', 'hr_nationality', ['Nigerian']),
          share('% women in workforce', 'Track & improve', 'hr_gender', ['Female']),
          absent('SEA/SH allegations (aggregated)', 'no.', '0 from workers', 'int'),
          absent('PAPs compensated this period', 'no.', 'Per RAP schedule', 'int'),
          absent('% PAPs compensated vs. RAP census (cumulative)', '%', '100% before works on plot', 'pct1'),
          absent('Livelihood-restoration beneficiaries (active)', 'no.', 'Per LRP', 'int'),
          row('RAP/LRP grievances open NOW (no status history)', 'no.', 'Downward trend', 'int', nulls(), rapOpen),
        ],
      },
      {
        title: 'SECURITY (cross-ref PS4.4)',
        rows: [
          absent('Security incidents \u2014 assets / personnel', 'no.', 'Log & report', 'int'),
          absent('Use-of-force events', 'no.', '0', 'int'),
          grvRow('Community grievances logged as security issues', 'no.', 'Log all',
            (r) => r.nature === 'Security issues'),
          absent('% security workforce VPSHR-trained', '%', '100%', 'pct1'),
        ],
      },
    ];

    /* --------------------------------------------------------------- notes */
    // La feuille imprime ce que chaque silence veut dire. Chaque note ne sort
    // que quand son cas se presente, et chaque chiffre vient du registre au
    // moment de l export -- rien ici n est ecrit d avance.
    const notes = [];
    const moisLabel = (m) => MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
    const nb = (v) => (+v).toLocaleString('en-GB');
    // Le perimetre d une route est un plancher, comme sur le tableau de bord.
    const fsRow = rowsOf('filter_scope')[0] || null;
    if (fsRow && fsRow.org && !fsRow.site
        && fsRow.reach_yards !== null && fsRow.reach_yards !== undefined) {
      notes.push(fsRow.org + ': the figures cover the ' + fsRow.reach_yards
        + (fsRow.reach_yards === 1 ? ' yard' : ' yards')
        + ' the register attaches to this road'
        + (fsRow.reach_partial === 'yes'
          ? '; yards not yet attached to any road are counted in no road\u2019s figures, so these are a floor, not the road\u2019s total'
          : '') + '.');
    }
    // Combien de sites le rapport HSE consolide agrege reellement.
    const hseCouv = hseWin.filter((r) => r.sites_reported !== null && r.sites_reported !== undefined
      && r.sites_expected !== null && r.sites_expected !== undefined);
    const hseLast = hseCouv.length ? hseCouv[hseCouv.length - 1] : null;
    if (hseLast && +hseLast.sites_expected > 0 && +hseLast.sites_reported < +hseLast.sites_expected) {
      notes.push('The ' + moisLabel(hseLast.month) + ' consolidated HSE report covers '
        + nb(hseLast.sites_reported) + ' of ' + nb(hseLast.sites_expected)
        + ' reporting sites, so its safety and environment figures are a floor, not a company total.');
    }
    // Les mois affiches qu aucun rapport HSE ne couvre.
    const sansHse = shown.filter((m) => !hseAt(m).length);
    if (sansHse.length && hse.length) {
      notes.push('No consolidated HSE report is filed for ' + sansHse.map(moisLabel).join(', ')
        + '; the safety and environment cells there print an em dash, not a zero.');
    }
    // Des taux sans denominateur utilisable.
    if (hseWin.length && hoursOf(hseWin) === null) {
      notes.push('The reported manhours are missing or disagree with their own staff subset, so no rate is derived from them; derived rates print an em dash until the hours are consistent.');
    }
    // Une part que le registre ne peut pas chiffrer au dernier mois lu.
    const shareNote = (register, attribute) => {
      const reg2 = rowsOf(register).filter(scoped);
      const read2 = all.filter((m) => hr.some((r) => r.month === m));
      const last2 = read2.length ? read2[read2.length - 1] : null;
      if (!last2) return;
      const base2 = hr.find((r) => r.month === last2);
      const active2 = base2 ? +base2.active || null : null;
      const blank2 = reg2.filter((r) => r.month === last2 && UNRECORDED.indexOf(r.name) >= 0)
        .reduce((a, r) => a + (+r.headcount || 0), 0);
      if (active2 && blank2 / active2 > 0.01) {
        notes.push('In ' + moisLabel(last2) + ', ' + nb(blank2) + ' of ' + nb(active2)
          + ' workers have no recorded ' + attribute
          + ', so the sheet does not state that share for the month: the spread the blanks allow is wider than the precision shown.');
      }
    };
    shareNote('hr_nationality', 'nationality');
    shareNote('hr_gender', 'gender');
    // Un registre de doleances que la selection n atteint pas est inconnu.
    if (!grv.length) {
      notes.push('The selection reaches no rows of the grievance register; grievance lines are unknown, not zero.');
    }

    return { periodLabel: cur ? cur.label : null, columns, groups, notes };
  };
}());
