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
    SK.bars(el, { rows, series, stacked, xLabel: month, height: 210,
      tip: (r, ss) => ({ title: monthLong(r), lines: lines(r, ss, f || 'int', unit) }) });
  });
  monthly('ch_injuries', 'safety_months', false);
  monthly('ch_nm', 'safety_months', false);
  monthly('ch_carbon', 'environment_months', true, 'd1', ' tCO₂e');
  monthly('ch_ctrend', 'community_months', false);
  monthly('ch_hinjuries', 'health_months', false);
  monthly('ch_wgriev', 'worker_grievance_months', false);

  // Monthly single-series charts whose measure is picked with the view switch.
  const monthlyView = (name, id) => SK.chart(name, [id], (el, [rows]) => {
    if (!rows.length) return false;
    const series = single(el);
    const f = VIEW_FMT[series[0].key] || 'int';
    SK.bars(el, { rows, series, stacked: true, xLabel: month, height: 210, fmt: f === 'd2' ? (v) => d3.format('~f')(v) : undefined,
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
    const sorted = rows.slice().sort((a, b) => d3.sum(keys, (k) => +b[k] || 0) - d3.sum(keys, (k) => +a[k] || 0));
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
    SK.bars(el, { rows, series: SK.shown(SK.legend(el)), stacked: true, xLabel: month, height: 210, fmt: (v) => d3.format(',~f')(Math.abs(v)),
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
    SK.bars(el, { rows, series: [{ key: 'exceedances', label: 'Readings outside limits', color: 'var(--sk-red)' }], stacked: true, height: 180,
      xLabel: (r) => d3.utcFormat('%b %y')(SK.parseDay(r.campaign_date)),
      tip: (r, ss) => ({ title: 'Campaign of ' + fmt(r.campaign_date, 'date'), lines: lines(r, ss, 'int').concat([{ label: 'Readings', value: fmt(r.readings, 'int') }]) }) });
  });

  // Board briefing charts
  SK.chart('ch_rolling', ['safety_rolling'], (el, [rows]) => {
    if (!rows.length) return false;
    const view = SK.viewOf(el) || 'ltifr';
    const series = [{ key: view, label: viewLabel(el), color: view === 'ltifr' ? 'var(--sk-red)' : 'var(--sk-orange)' }];
    SK.lines(el, { rows, series, xLabel: month, valueFmt: (v) => fmt(v, 'd2'), fmt: (v) => d3.format('~f')(v), height: 220,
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
})();
