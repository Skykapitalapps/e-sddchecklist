/* Operational ESG dashboard: charts. Series names come from each chart's legend or view switch in the HTML. */
(function () {
  const SK = window.SK;
  const fmt = (v, f) => SK.format(v, f);
  const month = (r) => SK.monthShort(r.month);
  const monthLong = (r) => SK.format(r.month, 'month');
  const lines = (r, series, f, unit) => series.map((s) => ({ label: s.label, value: fmt(r[s.key], f) + (unit || ''), color: s.color }));
  const viewLabel = (el) => {
    const card = el.closest('.sk-chart');
    const b = card && card.querySelector(`.sk-view[data-view="${SK.viewOf(el)}"]`);
    return b ? b.textContent.trim() : '';
  };
  // A chart is about two thirds as tall on paper. The height goes into the
  // SVG viewBox, so CSS cannot shrink it without letterboxing the drawing.
  const chartH = (h) => (document.documentElement.classList.contains('sk-printing') ? Math.round(h * 0.62) : h);
  const VIEW_FMT = { ltifr: 'd2', trir: 'd2' };
  const VIEW_COLOR = {
    ltifr: 'var(--sk-red)', trir: 'var(--sk-orange)', inspections: 'var(--sk-blue)', trainings: 'var(--sk-purple)', persons_trained: 'var(--sk-teal)',
    consultations: 'var(--sk-teal)', referrals: 'var(--sk-purple)', occupational_diseases: 'var(--sk-amber)', ambulance_items_nok: 'var(--sk-red)',
    diesel_l: 'var(--sk-ink)', electricity_kwh: 'var(--sk-amber)', water_m3: 'var(--sk-blue)', haz_waste_kg: 'var(--sk-red)', nonhaz_waste_kg: 'var(--sk-slate)',
    raised: 'var(--sk-ink)', not_closed: 'var(--sk-red)', received: 'var(--sk-ink)', open: 'var(--sk-red)', overdue: 'var(--sk-amber)', escalated: 'var(--sk-orange)',
  };
  const single = (el) => { const v = SK.viewOf(el); return [{ key: v, label: viewLabel(el), color: VIEW_COLOR[v] || 'var(--sk-ink)' }]; };
  const siteIcon = (r) => SK.iconFor('sitetype', r.site_type);

  // Monthly bar charts driven by the legend (grouped or stacked).
  const monthly = (name, id, stacked, f, unit) => SK.chart(name, [id], (el, [rows]) => {
    if (!rows.length) return false;
    const series = SK.shown(SK.legend(el));
    SK.bars(el, { rows, series, stacked, xLabel: month, height: chartH(210),
      tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, f || 'int', unit) }) });
  });
  monthly('ch_injuries', 'safety_months', false);
  monthly('ch_nm', 'safety_months', false);
  monthly('ch_carbon', 'environment_months', true, 'd1', ' tCO₂e');
  monthly('ch_ctrend', 'community_months', true);
  monthly('ch_hinjuries', 'health_months', false);
  monthly('ch_wgriev', 'worker_grievance_months', false);

  // Monthly single-series charts whose measure is picked with the view switch.
  const monthlyView = (name, id) => SK.chart(name, [id], (el, [rows]) => {
    if (!rows.length) return false;
    const series = single(el);
    const f = VIEW_FMT[series[0].key] || 'int';
    SK.bars(el, { rows, series, stacked: true, xLabel: month, height: chartH(210), fmt: f === 'd2' ? (v) => d3.format('~f')(v) : undefined,
      tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, f) }) });
  });
  monthlyView('ch_rates', 'safety_months');
  monthlyView('ch_leading', 'safety_months');
  monthlyView('ch_clinic', 'health_months');
  monthlyView('ch_resources', 'environment_months');

  // Site charts: a click on a site filters the whole dashboard to it.
  const bySite = (name, id, useView, endFmt) => SK.chart(name, [id], (el, [rows]) => {
    if (!rows.length) return false;
    const series = useView ? single(el) : SK.shown(SK.legend(el));
    const keys = series.map((s) => s.key);
    let sorted = rows.slice().sort((a, b) => d3.sum(keys, (k) => +b[k] || 0) - d3.sum(keys, (k) => +a[k] || 0));
    // On paper a long site list runs to a page of its own. Keep the ten
    // largest and roll the rest into one labelled row, so the reader is told
    // the list was cut rather than left to assume it was the whole thing.
    if (document.documentElement.classList.contains('sk-printing') && sorted.length > 12) {
      const head = sorted.slice(0, 10);
      const tail = sorted.slice(10);
      const rest = { site: null, site_name: `${tail.length} further sites`, site_type: null };
      keys.forEach((k) => { rest[k] = d3.sum(tail, (r) => +r[k] || 0); });
      sorted = head.concat([rest]);
    }
    SK.hbars(el, { rows: sorted, series, icon: siteIcon, label: (r) => r.site_name, barH: 15,
      endLabel: (r, t) => fmt(t, endFmt || 'int'), isActive: SK.siteActive, onClick: SK.siteClick,
      tip: (r, ss) => ({ title: r.site_name, lines: lines(r, ss, endFmt || 'int') }) });
  });
  bySite('ch_open_sites', 'safety_sites');
  bySite('ch_days_sites', 'safety_sites');
  bySite('ch_lost_sites', 'health_sites');
  bySite('ch_occ_sites', 'health_sites', true);
  bySite('ch_carbon_sites', 'environment_sites');
  bySite('ch_wgriev_sites', 'worker_grievance_sites', true);
  bySite('ch_csites', 'community_sites', true);

  // Headcount by site, department or division, own staff and subcontractors.
  SK.chart('ch_headcount', ['workforce_by'], (el, [rows]) => {
    const view = SK.viewOf(el) || 'site';
    const mine = rows.filter((r) => r.dim === view).sort((a, b) => b.total - a.total).slice(0, 12);
    if (!mine.length) return false;
    const isSite = view === 'site';
    SK.hbars(el, { rows: mine, series: SK.shown(SK.legend(el)), barH: 15, label: (r) => r.label,
      icon: (r) => (isSite ? siteIcon(r) : SK.iconFor(view === 'department' ? 'dept' : 'sitetype', r.key)),
      endLabel: (r, t) => fmt(t, 'int'),
      isActive: isSite ? (r) => SK.siteActive({ site: r.key }) : null, onClick: isSite ? (r) => SK.siteClick({ site: r.key }) : null,
      tip: (r, ss) => ({ title: r.label, lines: lines(r, ss, 'int').concat([{ label: 'Total', value: fmt(r.total, 'int') }]) }) });
  });

  SK.chart('ch_moves', ['hr_moves_months'], (el, [rows]) => {
    if (!rows.length) return false;
    SK.bars(el, { rows, series: SK.shown(SK.legend(el)), stacked: true, xLabel: month, height: chartH(210), fmt: (v) => d3.format(',~f')(Math.abs(v)),
      tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, 'int') }) });
  });

  SK.chart('ch_cnature', ['community_nature'], (el, [rows]) => {
    if (!rows.length) return false;
    SK.hbars(el, { rows, series: [{ key: 'received', label: 'Grievances', color: 'var(--sk-ink)' }], rowColors: true, barH: 16,
      icon: (r) => SK.iconFor('nature', r.nature), label: (r) => r.nature, endLabel: (r) => fmt(r.received, 'int'),
      tip: (r, ss, i) => ({ title: r.nature, lines: [{ label: 'Received', value: fmt(r.received, 'int'), color: SK.palette[i % SK.palette.length] }, { label: 'Share', value: fmt(r.share_pct, 'pct1') }] }) });
  });

  SK.chart('ch_monitoring', ['monitoring'], (el, [rows]) => {
    if (!rows.length) return false;
    SK.bars(el, { rows, series: [{ key: 'exceedances', label: 'Readings outside limits', color: 'var(--sk-red)' }], stacked: true, height: chartH(180),
      xLabel: (r) => d3.utcFormat('%b %y')(SK.parseDay(r.campaign_date)),
      tip: (r, ss) => ({ title: 'Campaign of ' + fmt(r.campaign_date, 'date'), lines: lines(r, ss, 'int').concat([{ label: 'Readings', value: fmt(r.readings, 'int') }]) }) });
  });

  // Board briefing charts
  SK.chart('ch_rolling', ['safety_rolling'], (el, [rows]) => {
    if (!rows.length) return false;
    const view = SK.viewOf(el) || 'ltifr';
    const series = [{ key: view, label: viewLabel(el), color: view === 'ltifr' ? 'var(--sk-red)' : 'var(--sk-orange)' }];
    SK.lines(el, { rows, series, xLabel: month, valueFmt: (v) => fmt(v, 'd2'), fmt: (v) => d3.format('~f')(v), height: chartH(220),
      tip: (r, ss) => ({ title: '12 months to ' + monthLong(r), lines: lines(r, ss, 'd2').concat([
        { label: view === 'ltifr' ? 'Lost time injuries' : 'Recordable injuries', value: fmt(view === 'ltifr' ? r.lti : r.tri, 'int') },
        { label: 'Manhours', value: fmt(r.manhours, 'int') }]) }) });
  });

  SK.chart('ch_yoy', ['yoy'], (el, [rows]) => {
    if (!rows.length) return false;
    const order = { good: 0, neutral: 1, bad: 2 };
    const sorted = rows.slice().sort((a, b) => order[a.tone] - order[b.tone] || Math.abs(b.change_pct) - Math.abs(a.change_pct));
    SK.diverge(el, { rows: sorted, cap: 100,
      tip: (r) => ({ title: r.label, lines: [{ label: 'Now', value: fmt(r.value, Number.isInteger(r.value) ? 'int' : 'd2') }, { label: 'Before', value: fmt(r.previous, Number.isInteger(r.previous) ? 'int' : 'd2') }, { label: 'Change', value: (r.change_pct > 0 ? '+' : '') + r.change_pct + '%' }] }) });
  });

  /* ------------------------------------------------------------ workforce (monthly HR snapshot) */

  // A composition bar: one whole, split into its parts, with a key beneath.
  // The source is named on the element rather than baked into the drawing, so
  // the same bar serves divisions, employment type, gender and nationality.
  const COLOR_OF = (name) => `var(--sk-${name})`;
  // La jauge: chaque releve face a la borne qui s applique a lui, et face a
  // l etendue que l ESIA a mesuree avant travaux.
  //
  // Le dessin lui-meme existait depuis longtemps dans sk-section-charts.js,
  // mais il ne vivait QUE dans l export PDF Section: personne ne le voyait a
  // l ecran. SK.secChart est deja charge par index.html, donc l amener ici ne
  // telecharge rien -- c est la figure la moins chere du lot.
  dash.draw('gauge', (el) => {
    const id = el.dataset.src;
    const res = id ? dash.data(id) : { status: 'missing' };
    if (res.status === 'loading') return;
    const card = el.closest('.sk-card');
    const empty = card && card.querySelector('.sk-empty');
    const failed = card && card.querySelector('.sk-failed');
    el.classList.remove('dash-skeleton');
    const rows = res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    if (failed) failed.hidden = res.status === 'ok';
    if (empty) empty.hidden = !(res.status === 'ok' && !rows.length);
    if (!rows.length || !window.SK || !SK.secChart) { el.replaceChildren(); return; }

    // Un plafond de lignes, parce qu une campagne complete en compte des
    // centaines et qu une figure de trois metres de haut ne se lit pas. Les
    // depassements sont en tete du tri, donc ce sont eux qu on garde.
    const MAX = Math.max(4, +(el.dataset.max || 16));
    const montrees = rows.slice(0, MAX);

    const svg = SK.secChart.gauge({
      items: montrees,
      width: Math.max(320, Math.round(el.clientWidth || 640)),
    });
    if (!svg) { el.replaceChildren(); return; }
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = '100%';
    svg.style.height = 'auto';

    const parts = [svg];
    // Ne jamais laisser une troncature muette: 16 lignes sur 240 se lisent
    // comme la section entiere si personne ne dit le contraire.
    if (rows.length > montrees.length) {
      const p = document.createElement('p');
      p.className = 'sk-note';
      const hors = rows.length - montrees.length;
      p.textContent = 'Showing ' + montrees.length + ' of ' + rows.length
        + ' readings, exceedances first. ' + hors + ' more not drawn.';
      parts.push(p);
    }
    // La legende du crochet: sans elle, un lecteur prend le trait fin pour une
    // seconde borne reglementaire.
    const lg = document.createElement('p');
    lg.className = 'sk-note';
    lg.textContent = 'Pale band: the limits that apply. Thin bracket above the rail: '
      + 'the range the ESIA measured before works began — a reference, not a rule.';
    parts.push(lg);
    el.replaceChildren(...parts);
  });

  dash.draw('splitbar', (el) => {
    const id = el.dataset.src;
    const res = id ? dash.data(id) : { status: 'missing' };
    if (res.status === 'loading') return;
    const card = el.closest('.sk-card');
    const empty = card && card.querySelector('.sk-empty');
    const failed = card && card.querySelector('.sk-failed');
    el.classList.remove('dash-skeleton');
    const rows = res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    const total = d3.sum(rows, (r) => +r.headcount || 0);
    if (failed) failed.hidden = res.status === 'ok';
    if (empty) empty.hidden = !(res.status === 'ok' && !total);
    if (!total) { el.replaceChildren(); return; }

    const names = (el.dataset.colors || '').split(',').map((s) => s.trim()).filter(Boolean);
    const colorAt = (i) => (names.length ? COLOR_OF(names[i % names.length]) : SK.palette[i % SK.palette.length]);

    const track = document.createElement('div');
    track.className = 'sk-split-track';
    const keys = document.createElement('ul');
    keys.className = 'sk-split-keys';

    rows.forEach((r, i) => {
      const seg = document.createElement('span');
      seg.className = 'sk-split-seg';
      seg.style.width = (r.pct == null ? 0 : r.pct) + '%';
      seg.style.background = colorAt(i);
      // The whole row is in the title so a hover says what a 0.1% sliver is.
      seg.title = `${r.label} — ${SK.format(r.headcount, 'int')} (${SK.format(r.pct, 'pct1')})`;
      track.appendChild(seg);

      const li = document.createElement('li');
      const sw = document.createElement('i');
      sw.className = 'sk-sw';
      sw.style.background = colorAt(i);
      const name = document.createElement('span');
      name.className = 'sk-split-name';
      name.textContent = r.label;
      const val = document.createElement('b');
      val.textContent = SK.format(r.headcount, 'int');
      const pct = document.createElement('small');
      pct.textContent = SK.format(r.pct, 'pct1');
      li.append(sw, name, val, pct);
      keys.appendChild(li);
    });
    el.replaceChildren(track, keys);
  });

  /* A line of qualification under a chart, for a card whose bars are right but
     would be read wrong without it. Built here because index.html gives these
     cards a .sk-note only in their head, where scopesrc already writes the
     source and there is no room for a sentence.

     ONE NODE PER PLOT, REUSED. A drawing runs again on every filter change, so
     appending a fresh paragraph each time would stack copies under the chart.
     Taken out of the page rather than emptied when the caveat lifts, because
     .sk-note keeps its top margin when it holds nothing. */
  const CARD_NOTES = new WeakMap();
  const cardNote = (el, text) => {
    let note = CARD_NOTES.get(el);
    if (!text) { if (note) note.remove(); return; }
    if (!note) {
      note = document.createElement('p');
      note.className = 'sk-note';
      CARD_NOTES.set(el, note);
    }
    note.textContent = text;
    // After the plot, where .sk-empty and .sk-failed sit, so it reads as a
    // footnote to the bars rather than as part of the heading.
    if (!note.parentNode) el.after(note);
  };

  // The heading of the card a calc feeds, read off the page instead of
  // repeated here: every card already names its source in a scopesrc span, so
  // the markup stays the only place that pairs a calc with a title. Matched on
  // the dataset value rather than inside the selector, so an id this file did
  // not choose can never break the query.
  // Rend a une carte son etat neutre: ni note de bas de carte, ni legende
  // masquee. Appele par SK.chart quand le dessin n a pas eu lieu, parce
  // qu un dessin qui ne tourne pas ne peut pas se nettoyer lui-meme.
  SK.resetCardChrome = (el) => {
    cardNote(el, null);
    const box = el && el.closest ? el.closest('.sk-chart') : null;
    const legend = box && box.querySelector('.sk-legend');
    if (legend) legend.hidden = false;
  };

  const cardTitleFor = (id) => {
    const src = [...document.querySelectorAll('#dash-root [data-draw="scopesrc"][data-src]')]
      .find((n) => n.dataset.src === id);
    const box = src && src.closest('.sk-chart');
    const h = box && box.querySelector('.sk-h3');
    return h ? h.textContent.trim() : null;
  };

  /* scope_same_as names another card whose calc returns these very rows. The
     calc sets it when the filtered source has a single column to answer both
     questions -- the employee register records a trade and no separate job
     role -- so the two cards are one measurement under two headings. Left
     unsaid, a lender reads the second chart as a second source agreeing with
     the first. scope_dimension says what the bars actually count. */
  const sameAsNote = (r) => {
    if (!r || !r.scope_same_as) return null;
    const twin = cardTitleFor(r.scope_same_as);
    const col = r.scope_dimension ? 'one ' + r.scope_dimension + ' column' : 'a single column';
    return 'These are the same rows as '
      + (twin ? '\u201c' + twin + '\u201d on this tab' : 'another breakdown on this tab')
      + ': under a site or section filter the only per-yard source is the employee register, whose '
      + col + ' answers both cards. One breakdown shown twice, not a second measurement.';
  };

  // The three breakdowns the HR report truncates. The row holding everyone the
  // report does not itemise is drawn in a different colour and labelled, so it
  // cannot be mistaken for a department or a site of its own.
  const hrRanked = (name, id, iconMap) => SK.chart(name, [id], (el, [rows]) => {
    // Said before the early return, so the line clears with the card instead
    // of outliving the rows it describes.
    cardNote(el, rows.length ? sameAsNote(rows[0]) : null);
    if (!rows.length) return false;
    // On paper the 65-site list is a page of its own. Cap it, and say so in
    // the rolled-up row rather than quietly cutting the tail off.
    const printing = document.documentElement.classList.contains('sk-printing');
    if (printing && rows.length > 8) {
      const keep = rows.filter((r) => r.kind !== 'gap');
      const gap = rows.filter((r) => r.kind === 'gap');
      const head = keep.slice(0, 6);
      const tail = keep.slice(6);
      if (tail.length) {
        const sum = d3.sum(tail, (r) => r.headcount);
        const max = d3.max(head.concat(gap), (r) => r.headcount) || 1;
        head.push({ label: `${tail.length} further rows`, headcount: sum, kind: 'gap',
          share: Math.round((sum / max) * 100), pct: tail[0] && tail[0].pct !== null ? null : null });
      }
      rows = head.concat(gap);
    }
    const mapped = rows.map((r) => ({
      label: r.label, kind: r.kind, pct: r.pct, headcount: r.headcount, site: r.site,
      listed: r.kind === 'gap' ? 0 : r.headcount,
      rest: r.kind === 'gap' ? r.headcount : 0,
    }));
    // Only the rows that resolved to a site in the register take a click.
    const clickable = mapped.some((r) => r.site);
    SK.hbars(el, {
      rows: mapped, barH: 15,
      series: [
        { key: 'listed', label: 'Headcount', color: 'var(--sk-ink)' },
        { key: 'rest', label: 'Not itemised', color: 'var(--sk-ctrl)' },
      ],
      icon: iconMap ? (r) => SK.iconFor(iconMap, r.label) : null,
      label: (r) => r.label,
      endLabel: (r) => fmt(r.headcount, 'int'),
      isActive: clickable ? (r) => !r.site || SK.siteActive(r) : null,
      canClick: (r) => !!r.site,
      onClick: clickable ? (r) => SK.siteClick(r) : null,
      tip: (r) => ({
        title: r.label,
        lines: [
          { label: 'Headcount', value: fmt(r.headcount, 'int'), color: r.kind === 'gap' ? 'var(--sk-ctrl)' : 'var(--sk-ink)' },
          { label: 'Share of workforce', value: fmt(r.pct, 'pct1') },
        ].concat(r.kind === 'gap' ? [{ label: 'Note', value: 'Not attributed in the monthly report' }] : []),
      }),
    });
  });
  hrRanked('ch_hr_sites', 'hr_site_rows', 'sitetype');
  hrRanked('ch_hr_depts', 'hr_department_rows', 'dept');
  hrRanked('ch_hr_roles', 'hr_role_rows', null);

  /* Headcount by month. One bar today; it becomes a trend as snapshots are
     added, which is the whole point of taking one every month.

     TWO SHAPES, BECAUSE THE TWO SOURCES ANSWER DIFFERENTLY. The company-wide
     monthly report splits a month into direct employees and subcontractor
     workers. The per-yard table inside the same report does not, so under a
     filter hr_months returns own_staff and subcontractors null on every row,
     the figure under headcount, and split_known 'no' to say which it is.
     Stacking those two null series drew an empty card on top of numbers that
     were there -- a card a reader takes for "nobody on this yard". */
  const HR_TREND_SOLO = 'Total headcount only. The split between direct employees and subcontractor '
    + 'workers is reported company-wide and not by yard, so it cannot be shown under this filter.';
  // Un zero du releve mensuel est un VRAI zero: le releve a ete depose et
  // il ne compte personne sur ce chantier ce mois-la. SK.bars saute les
  // valeurs nulles, donc la carte ne dessine rien -- et la phrase
  // ci-dessus affirmerait alors qu un total est a l ecran. Quinze
  // chantiers sont dans ce cas. On dit ce que le releve dit, au lieu
  // d expliquer un blanc par la seule absence de partage.
  const HR_TREND_NOBODY = (when) => 'The monthly workforce report was filed for this '
    + 'selection' + (when ? ' (' + when + ')' : '') + ' and records nobody on it, so there '
    + 'is no bar to draw. That is a reported zero, not a missing report.';
  SK.chart('ch_hr_trend', ['hr_months'], (el, [rows]) => {
    const solo = !!rows.length && rows[0].split_known === 'no';
    // Les mois reellement renseignes, et si l un d eux compte quelqu un.
    const counted = rows.filter((r) => r.headcount !== null && r.headcount !== undefined);
    const anyone = counted.some((r) => (+r.headcount || 0) > 0);
    // The legend offers a split these bars do not have, and its first swatch
    // would label the single bar "Direct employees". Off the card while that
    // is untrue, back on the moment it is true again.
    const box = el.closest('.sk-chart');
    const legend = box && box.querySelector('.sk-legend');
    if (legend) legend.hidden = solo;
    cardNote(el, !solo ? null
      : (anyone ? HR_TREND_SOLO
        : HR_TREND_NOBODY(counted.map((r) => month(r)).join(', '))));
    if (!rows.length) return false;
    if (solo) {
      // No "Total" line here: active and headcount carry the same figure under
      // this source, and printing it twice invites a hunt for the difference.
      SK.bars(el, {
        rows, series: [{ key: 'headcount', label: 'Headcount', color: 'var(--sk-ink)' }],
        stacked: true, xLabel: month, height: chartH(200),
        tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, 'int') }),
      });
      return;
    }
    SK.bars(el, {
      rows, series: SK.shown(SK.legend(el)), stacked: true, xLabel: month, height: chartH(200),
      tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, 'int').concat([{ label: 'Total', value: fmt(r.active, 'int') }]) }),
    });
  });

  // What the HR system itself is flagging. These are data-quality items, and
  // they are listed first because they decide how much of the rest of the tab
  // can be relied on.
  dash.draw('hr_attn', (el) => {
    const res = dash.data('hr_attention');
    if (res.status === 'loading') return;
    const card = el.closest('.sk-card');
    const empty = card && card.querySelector('.sk-empty');
    const failed = card && card.querySelector('.sk-failed');
    el.classList.remove('dash-skeleton');
    const rows = res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    if (failed) failed.hidden = res.status === 'ok';
    if (empty) empty.hidden = !(res.status === 'ok' && !rows.length);
    el.replaceChildren();
    const SEV = { bad: 'sk-sev-critical', watch: 'sk-sev-medium', none: 'sk-sev-low' };
    const ICON = { reporting: 'file', division: 'useralert', site: 'pin', department: 'briefcase', punches: 'clock' };
    rows.forEach((r) => {
      const li = document.createElement('li');
      li.className = 'sk-alert ' + (SEV[r.tone] || 'sk-sev-low');
      const ic = document.createElement('span');
      ic.className = 'sk-alert-ic';
      ic.appendChild(SK.icon(ICON[r.key] || 'alert'));
      const body = document.createElement('span');
      body.className = 'sk-alert-body';
      const h = document.createElement('span');
      h.className = 'sk-alert-text';
      h.textContent = r.title;
      const d = document.createElement('span');
      d.className = 'sk-note';
      d.textContent = r.detail;
      body.append(h, d);
      const n = document.createElement('b');
      n.className = 'sk-alert-n';
      n.textContent = SK.format(r.count, 'int');
      li.append(ic, body, n);
      el.appendChild(li);
    });
  });


  /* ------------------------------------------------------------ filter scope */

  // Says, on a tab the current filter cannot answer, why it is blank. The
  // alternative is a tab reading "No data", which on this dashboard means the
  // source is not connected — a different thing, and one that would have a
  // lender asking the wrong question.
  const OPERATIONAL = 'Safety, Health, Environment and Workforce are reported against Hitech’s own sites';
  const COMMUNITY = 'grievances are recorded against the highway sections of the financed projects, not against Hitech’s sites';

  dash.draw('scopenote', (el) => {
    const res = dash.data('filter_scope');
    // Never sets `hidden` on itself: runDrawing skips anything under
    // [hidden], and closest() matches the element too, so a note that hid
    // itself could never come back. An empty note is hidden by CSS instead.
    if (res.status !== 'ok') { el.replaceChildren(); return; }
    const s = (res.data || [])[0] || {};
    const family = el.dataset.family || 'operational';
    const name = s.site_name || s.org;

    if (!s.site && !s.org) { el.replaceChildren(); return; }

    let text = '';
    // The workforce register can fail to answer in a second way: the yard is
    // Hitech's, but the month on screen has no row for it. Nothing on the tab
    // is then that yard's, so the tab is blank -- and without this it would be
    // blank with no explanation at all, since the yard IS operational.
    if (family === 'workforce' && s.site && s.covers_operational && s.site_headcount == null) {
      const when = s.hr_month ? SK.format(s.hr_month, 'month') : 'the latest month';
      text = `No workforce figures were filed for ${name} in ${when}. `
        + `The export for that month lists only the sites with someone on them, so this is not a headcount of zero — `
        + `it is a site the register did not report on.`;
    } else if ((family === 'operational' || family === 'workforce') && !s.covers_operational) {
      text = `Nothing on this tab is reported for ${name}. ${OPERATIONAL[0].toUpperCase()}${OPERATIONAL.slice(1)}, `
        + `and ${name} is in the grievance register, not that one.`;
    } else if (family === 'community' && !s.covers_community) {
      text = `No grievances are recorded against ${name}. Here ${COMMUNITY}.`;
    } else if (family === 'both' && s.site) {
      if (s.covers_operational && !s.covers_community) {
        text = `${name} is one of Hitech’s sites, so the grievance figures below are blank for it: ${COMMUNITY}.`;
      } else if (s.covers_community && !s.covers_operational) {
        text = `${name} is a highway section, so the safety, health, environment and workforce figures below are blank for it: ${OPERATIONAL}.`;
      }
    }

    el.replaceChildren();
    if (!text) return;
    const ic = SK.icon('info');
    ic.classList.add('sk-ic-xs');
    el.append(ic, document.createTextNode(text));
  });

})();
