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

    const scoped = (r) => (!org || r.org === org) && (!site || r.site === site);

    /* ---------------------------------------------------------- registers */
    const hse = rowsOf('hse_month').filter(scoped);
    const hseAt = (m) => hse.filter((r) => r.month === m);
    const hseWin = hse.filter((r) => inWin(r.month));

    // Only an approved medical report counts.
    const ohs = rowsOf('ohs_month').filter((r) => scoped(r) && r.ohs_status === 'approved');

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
    // One death recorded in both the HSE and the medical register is still one
    // death: the higher of the two, never their sum.
    const fatalAt = (m) => {
      const h = sumOf(hseAt(m), 'fatalities');
      const med = sumOf(ohs.filter((r) => r.month === m), 'ohs_fatalities');
      if (h === null && med === null) return null;
      return Math.max(h === null ? -Infinity : h, med === null ? -Infinity : med);
    };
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
    const exceed = (label, target, domain) => {
      const rs = env.filter((r) => r.domain === domain && r.campaign_date);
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
          exceed('Air-quality / dust exceedance incidents', '0 / month', 'air_quality'),
          exceed('Noise / vibration exceedance incidents', '0 / month', 'noise'),
          grvRow('Dust / noise complaints from communities', 'no.', '0 / month',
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
          derived('GHG emissions \u2014 Scope 1 / Scope 2', 'kg CO\u2082e', 'Report', ghgOf),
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
          share('% local workforce', 'Maximise; track', 'hr_nationality', ['Nigerian']),
          share('% women in workforce', 'Track & improve', 'hr_gender', ['Female']),
          absent('SEA/SH allegations (aggregated)', 'no.', '0 from workers', 'int'),
          absent('PAPs compensated this period', 'no.', 'Per RAP schedule', 'int'),
          absent('% PAPs compensated vs. RAP census (cumulative)', '%', '100% before works on plot', 'pct1'),
          absent('Livelihood-restoration beneficiaries (active)', 'no.', 'Per LRP', 'int'),
          row('RAP/LRP grievances open at period end', 'no.', 'Downward trend', 'int', nulls(), rapOpen),
        ],
      },
      {
        title: 'SECURITY (cross-ref PS4.4)',
        rows: [
          absent('Security incidents \u2014 assets / personnel', 'no.', 'Log & report', 'int'),
          absent('Use-of-force events', 'no.', '0', 'int'),
          grvRow('Community\u2013security interface concerns', 'no.', '0 substantiated',
            (r) => r.nature === 'Security issues'),
          absent('% security workforce VPSHR-trained', '%', '100%', 'pct1'),
        ],
      },
    ];

    return { periodLabel: cur ? cur.label : null, columns, groups };
  };
}());
