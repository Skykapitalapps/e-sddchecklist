import { useState, useEffect, useCallback } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, CartesianGrid,
} from 'recharts';
import api from '../api';
import EnvCampaignGrid from '../components/EnvCampaignGrid';
import {
  Page, PageHeader, Card, CardHead, Stat, Toolbar, Tabs, Segmented,
  selectCls, Note, Btn, Pill, Th, C, TONE, ICON,
} from '../components/ui';

const DOMAINS = [
  { key: 'air_quality', label: 'Air Quality' },
  { key: 'noise',       label: 'Noise' },
  { key: 'groundwater', label: 'Groundwater' },
  { key: 'top_soil',    label: 'Top Soil' },
  { key: 'bottom_soil', label: 'Bottom Soil' },
];

// "ESIA Baseline" first, then quarters in time order, anything else last
function periodRank(p) {
  if (!p) return 999999;
  if (/baseline/i.test(p)) return 0;
  const m = p.match(/Q([1-4])\s*(\d{4})/i);
  if (m) return parseInt(m[2]) * 10 + parseInt(m[1]);
  return 999998;
}

function isExceedance(value, limit) {
  return typeof value === 'number' && limit != null && value > limit;
}

// Form controls inside the modals: white fields on a grey control border, so a
// field reads as a field without tinting the panel it sits on.
const inputCls = 'w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';
const labelCls = 'block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]';

export default function EnvMonitoring({ user }) {
  const isAdmin = user?.role === 'admin';

  const [domain, setDomain] = useState('air_quality');
  const [view, setView] = useState('trends'); // trends | table | entry
  const [params, setParams] = useState([]);
  const [samples, setSamples] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  // Project/sub-section filter server-side; period/station filter client-side
  // so their dropdowns always show every choice.
  const [filters, setFilters] = useState({ project_id: '', sub_section_id: '', period: '', station: '' });

  // Add/Edit reading modal
  const emptySample = {
    period: '', project_id: '', sub_section_id: '', station: '',
    latitude: '', longitude: '', zone_type: '', texture: '', machines: '', values: {},
  };
  const [sampleModal, setSampleModal] = useState(null); // { id? , ...form }
  const [sampleError, setSampleError] = useState('');
  const [saving, setSaving] = useState(false);

  // Manage parameters modal
  const [paramsModal, setParamsModal] = useState(false);
  const [newParam, setNewParam] = useState({ name: '', unit: '', limit_value: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ domain });
      if (filters.project_id)     sp.set('project_id', filters.project_id);
      if (filters.sub_section_id) sp.set('sub_section_id', filters.sub_section_id);
      const [pRes, sRes, prRes] = await Promise.all([
        api.get(`/env-monitoring/parameters?domain=${domain}`),
        api.get(`/env-monitoring/samples?${sp}`),
        api.get('/grv-projects'),
      ]);
      setParams(pRes.data);
      setSamples(sRes.data);
      setProjects(prRes.data);
    } catch {}
    setLoading(false);
  }, [domain, filters.project_id, filters.sub_section_id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const allSubSections = projects.flatMap(p =>
    (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id }))
  ).filter(s => !filters.project_id || s.projectId === parseInt(filters.project_id));

  const periods  = [...new Set(samples.map(s => s.period))].sort((a, b) => periodRank(a) - periodRank(b));
  const stations = [...new Set(samples.map(s => s.station))].sort();

  const displayed = samples
    .filter(s => !filters.period || s.period === filters.period)
    .filter(s => !filters.station || s.station === filters.station)
    .sort((a, b) => a.station.localeCompare(b.station) || periodRank(a.period) - periodRank(b.period));

  const hasLimits = params.some(p => p.limit_value != null);
  const exceedCount = displayed.reduce((acc, s) =>
    acc + params.filter(p => isExceedance(s.values[p.id], p.limit_value)).length, 0);
  const stationCount = new Set(displayed.map(s => s.station)).size;
  // "Within the limits" is only a judgement when a limit exists AND something
  // was measured against it. No limit on the tab, or nothing in view, is not
  // reassurance: the figure is then a dash in neutral navy, never a green zero.
  // A limit somewhere on the tab and some rows in view is not enough either --
  // a station visited for the parameters that carry no limit was never judged,
  // and a zero out of nothing checked is silence, not an all-clear. So the
  // green needs at least one reading actually compared against a limit.
  const comparedCount = displayed.reduce((acc, s) =>
    acc + params.filter(p => p.limit_value != null && typeof s.values[p.id] === 'number').length, 0);
  const limitChecked = comparedCount > 0;

  const extraCol = domain === 'noise' ? { key: 'zone_type', label: 'Zone' }
    : (domain === 'top_soil' || domain === 'bottom_soil') ? { key: 'texture', label: 'Texture' }
    : null;

  const filtersOn = Object.values(filters).some(Boolean);
  const domainLabel = DOMAINS.find(d => d.key === domain)?.label;

  function openAdd() {
    setSampleModal({ ...emptySample, period: periods[periods.length - 1] || '' });
    setSampleError('');
  }
  function openEdit(s) {
    setSampleModal({
      id: s.id, period: s.period, project_id: s.project_id || '', sub_section_id: s.sub_section_id || '',
      station: s.station, latitude: s.latitude ?? '', longitude: s.longitude ?? '',
      zone_type: s.zone_type || '', texture: s.texture || '', machines: s.machines || '',
      values: Object.fromEntries(params.map(p => [p.id, s.values[p.id] ?? ''])),
    });
    setSampleError('');
  }

  async function saveSample() {
    if (!sampleModal.period.trim())  { setSampleError('Please give the period (e.g. Q1 2026).'); return; }
    if (!sampleModal.station.trim()) { setSampleError('Please give the station name.'); return; }
    setSaving(true);
    try {
      if (sampleModal.id) {
        const { id, ...body } = sampleModal;
        await api.patch(`/env-monitoring/samples/${id}`, body);
      } else {
        await api.post('/env-monitoring/samples', { ...sampleModal, domain });
      }
      setSampleModal(null);
      loadAll();
    } catch {
      setSampleError('Could not save the reading. Please try again.');
    }
    setSaving(false);
  }

  async function deleteSample(id) {
    if (!window.confirm('Delete this reading?')) return;
    await api.delete(`/env-monitoring/samples/${id}`).catch(() => {});
    loadAll();
  }

  async function addParam() {
    if (!newParam.name.trim()) return;
    await api.post('/env-monitoring/parameters', {
      domain, ...newParam, sort_order: params.length,
    }).catch(() => {});
    setNewParam({ name: '', unit: '', limit_value: '' });
    loadAll();
  }

  async function updateParamLimit(p, limit) {
    await api.patch(`/env-monitoring/parameters/${p.id}`, { limit_value: limit === '' ? null : limit }).catch(() => {});
    loadAll();
  }

  async function deleteParam(p) {
    if (!window.confirm(`Delete parameter "${p.name}" and all its recorded values?`)) return;
    await api.delete(`/env-monitoring/parameters/${p.id}`).catch(() => {});
    loadAll();
  }

  return (
    <Page wide>
      <PageHeader title="Environmental Monitoring"
        subtitle="Indicator readings per station — baseline, quarterly campaigns and the compliance limit">
        {isAdmin && (
          <>
            <Btn onClick={() => setParamsModal(true)} icon={ICON.doc}>Parameters</Btn>
            <Btn tone="primary" onClick={openAdd} icon={ICON.plus}>Add Reading</Btn>
          </>
        )}
      </PageHeader>

      {/* ── DOMAIN TABS + VIEW TOGGLE ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={DOMAINS.map(d => ({ key: d.key, label: d.label }))} active={domain} onChange={setDomain} />
        <Segmented options={[['trends', 'Evolution'], ['table', 'Table'], ['entry', 'Saisie']]} value={view} onChange={setView} />
      </div>

      {/* ── FILTERS ── */}
      <Toolbar right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>
        {displayed.length} reading{displayed.length !== 1 ? 's' : ''} in view
      </span>}>
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] mr-1" style={{ color: C.faint }}>Filters</span>
        <select value={filters.project_id} className={selectCls}
          onChange={e => setFilters(f => ({ ...f, project_id: e.target.value, sub_section_id: '' }))}>
          <option value="">All Projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={filters.sub_section_id} className={selectCls}
          onChange={e => setFilters(f => ({ ...f, sub_section_id: e.target.value }))}>
          <option value="">All Sub-sections</option>
          {allSubSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filters.period} className={selectCls}
          onChange={e => setFilters(f => ({ ...f, period: e.target.value }))}>
          <option value="">All Campaigns</option>
          {periods.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={filters.station} className={selectCls}
          onChange={e => setFilters(f => ({ ...f, station: e.target.value }))}>
          <option value="">All Stations</option>
          {stations.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {filtersOn && (
          <Btn tone="danger" onClick={() => setFilters({ project_id: '', sub_section_id: '', period: '', station: '' })}>
            Clear
          </Btn>
        )}
      </Toolbar>

      {/* ── FIGURES ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <Stat label="Stations" value={stationCount} tone="navy" icon={ICON.map}
          sub={`${domainLabel} monitoring points`} />
        <Stat label="Campaigns" value={periods.length} tone="navy" icon={ICON.clock}
          sub={periods.length ? `Latest ${periods[periods.length - 1]}` : 'Nothing recorded yet'} />
        <Stat label="Readings" value={displayed.length} tone="navy" icon={ICON.beaker}
          sub={filtersOn ? 'Matching the filters above' : 'All readings on this tab'} />
        <Stat label="Above Limit" value={limitChecked ? exceedCount : null} icon={ICON.shield}
          tone={!limitChecked ? 'navy' : exceedCount > 0 ? 'red' : 'green'}
          sub={!hasLimits ? 'No limit set on this tab'
            : !limitChecked ? 'No readings to check yet'
              : exceedCount > 0 ? 'Values over the compliance limit' : 'Everything within the limits'} />
      </div>

      {/* ── EVOLUTION (TRENDS) ── */}
      {view === 'trends' && !loading && (() => {
        // Charts ignore the period filter (the whole point is seeing all periods)
        // but respect the station filter: one station's curve, or the average.
        const trendSamples = samples.filter(s => !filters.station || s.station === filters.station);
        const allPeriods = [...new Set(trendSamples.map(s => s.period))].sort((a, b) => periodRank(a) - periodRank(b));
        const trendFor = p => allPeriods.map(per => {
          const vals = trendSamples.filter(s => s.period === per)
            .map(s => s.values[p.id]).filter(v => typeof v === 'number');
          return {
            period: per.replace(/ESIA\s*/i, ''),
            value: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null,
          };
        });
        return (
          <div className="space-y-5">
            {allPeriods.length <= 1 && (
              <Note tone="blue" title={`Only ${allPeriods[0] || 'the baseline'} is recorded on this tab so far`}>
                Each new quarterly campaign you enter adds a point to every curve — that is how the evolution builds up over time.
              </Note>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {params.map(p => {
                const data = trendFor(p);
                const hasAny = data.some(d => d.value != null);
                const latest = [...data].reverse().find(d => d.value != null);
                const over = latest && isExceedance(latest.value, p.limit_value);
                return (
                  <Card key={p.id}>
                    <CardHead plain title={p.name} right={
                      <div className="flex items-center gap-2">
                        {over && <Pill tone="red">above limit</Pill>}
                        {/* The limit is a reference, not a verdict: amber read
                            as if every parameter carrying one were in trouble. */}
                        {p.limit_value != null && <Pill tone="blue">limit {p.limit_value}</Pill>}
                      </div>
                    } />
                    <div className="px-6 pt-4 pb-5">
                      <p className="text-[12px] mb-3 tabular-nums" style={{ color: C.muted }}>
                        {filters.station || 'Average of all stations in view'}
                        {latest ? ` · latest ${latest.value}${p.unit ? ` ${p.unit}` : ''}` : ''}
                      </p>
                      {!hasAny ? (
                        <div className="h-[160px] flex items-center justify-center text-[13px]" style={{ color: C.faint }}>
                          No data yet
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height={160}>
                          <LineChart data={data} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                            <CartesianGrid vertical={false} stroke={C.line2} />
                            <XAxis dataKey="period" tick={{ fontSize: 11, fill: C.muted }}
                              axisLine={{ stroke: C.line }} tickLine={false} />
                            <YAxis tick={{ fontSize: 11, fill: C.muted }} width={44}
                              axisLine={false} tickLine={false}
                              domain={[0, dataMax => {
                                const top = Math.max(dataMax || 0, p.limit_value ?? 0);
                                return top > 0 ? Math.ceil(top * 1.15 * 100) / 100 : 1;
                              }]} />
                            <Tooltip formatter={v => [v, p.unit || p.name]}
                              contentStyle={{
                                borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 12,
                                color: C.ink, boxShadow: '0 4px 12px rgba(16,24,40,0.08)',
                              }} />
                            {p.limit_value != null && (
                              <ReferenceLine y={p.limit_value} stroke="#ef4444" strokeDasharray="5 4" strokeWidth={1.5} />
                            )}
                            <Line type="monotone" dataKey="value" stroke={C.navy} strokeWidth={2}
                              connectNulls dot={{ r: 3.5, fill: C.navy }} />
                          </LineChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ── READINGS TABLE ── */}
      {view === 'entry' && <EnvCampaignGrid domain={domain} projects={projects} />}

      {view === 'table' && (
        <Card>
          <CardHead title={`${displayed.length} reading${displayed.length !== 1 ? 's' : ''} · ${domainLabel}`}
            right={<span className="text-[12px]" style={{ color: C.muted }}>Values above the limit are shown in red</span>} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr>
                  <Th className="sticky left-0 z-10 whitespace-nowrap">Station</Th>
                  <Th className="whitespace-nowrap">Campaign</Th>
                  {extraCol && <Th className="whitespace-nowrap">{extraCol.label}</Th>}
                  {params.map(p => <Th key={p.id} className="whitespace-nowrap">{p.name}</Th>)}
                  {isAdmin && <Th className="whitespace-nowrap">Actions</Th>}
                </tr>
                {/* The limit row states the threshold the values are read
                    against. It is a reference, so it is blue: in amber the
                    whole row read as a standing warning. */}
                {hasLimits && (
                  <tr>
                    <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap sticky left-0 z-10"
                      style={{ background: TONE.blue.bg, color: TONE.blue.value }}>LIMIT</th>
                    <th className="px-4 py-2" style={{ background: TONE.blue.bg }} />
                    {extraCol && <th className="px-4 py-2" style={{ background: TONE.blue.bg }} />}
                    {params.map(p => (
                      <th key={p.id} className="px-3 py-2 text-left text-[11px] font-semibold whitespace-nowrap tabular-nums"
                        style={{ background: TONE.blue.bg, color: TONE.blue.value }}>
                        {p.limit_value != null ? p.limit_value : '—'}
                      </th>
                    ))}
                    {isAdmin && <th className="px-4 py-2" style={{ background: TONE.blue.bg }} />}
                  </tr>
                )}
              </thead>
              <tbody className="divide-y" style={{ borderColor: C.line2 }}>
                {loading && (
                  <tr><td colSpan={99} className="px-4 py-12 text-center text-[13px]" style={{ color: C.muted }}>Loading…</td></tr>
                )}
                {!loading && displayed.length === 0 && (
                  <tr><td colSpan={99} className="px-4 py-12 text-center text-[13px]" style={{ color: C.muted }}>
                    No readings yet for this tab.{isAdmin ? ' Use "Add Reading", or import the Excel template.' : ''}
                  </td></tr>
                )}
                {displayed.map(s => (
                  <tr key={s.id} className="bg-white transition-colors hover:bg-[#efe8d5]">
                    <td className="px-4 py-3 text-[13px] font-semibold whitespace-nowrap sticky left-0 z-10 bg-inherit"
                      style={{ color: C.navy }}>
                      {s.station}
                      <p className="text-[11px] font-normal mt-0.5" style={{ color: C.muted }}>
                        {s.project_name}{s.sub_section_name ? ` — ${s.sub_section_name}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[13px] whitespace-nowrap font-medium tabular-nums" style={{ color: C.ink }}>
                      {/baseline/i.test(s.period) ? <Pill tone="blue">{s.period}</Pill> : s.period}
                    </td>
                    {extraCol && (
                      <td className="px-4 py-3 text-[13px] whitespace-nowrap" style={{ color: C.muted }}>
                        {s[extraCol.key] || '—'}
                      </td>
                    )}
                    {params.map(p => {
                      const v = s.values[p.id];
                      const over = isExceedance(v, p.limit_value);
                      return (
                        <td key={p.id} className="px-3 py-3 text-[13px] whitespace-nowrap tabular-nums"
                          style={over ? { background: '#fee2e2', color: '#dc2626', fontWeight: 700 }
                            : { color: v === undefined ? C.faint : C.ink }}>
                          {v === undefined ? '—' : String(v)}
                        </td>
                      );
                    })}
                    {isAdmin && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex gap-1.5">
                          <Btn tone="sand" onClick={() => openEdit(s)}>Edit</Btn>
                          <Btn tone="danger" onClick={() => deleteSample(s.id)}>Del</Btn>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ── ADD / EDIT READING MODAL ── */}
      {sampleModal && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4" onClick={() => setSampleModal(null)}>
          <div className="bg-white rounded-xl shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-2xl max-h-[90vh] overflow-y-auto border"
            style={{ borderColor: C.line }} onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b" style={{ borderColor: C.line }}>
              <p className="text-[16px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>
                {sampleModal.id ? 'Edit Reading' : 'Add Reading'} — {domainLabel}
              </p>
              <p className="text-[12px] mt-1" style={{ color: C.muted }}>
                One station, one campaign. Leave a value empty if it was not measured.
              </p>
            </div>
            <div className="px-6 py-5 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Campaign <span className="text-[#ef4444]">*</span></label>
                  <input type="text" value={sampleModal.period} placeholder="e.g. Q1 2026 or ESIA Baseline" list="env-periods"
                    onChange={e => { setSampleModal(m => ({ ...m, period: e.target.value })); setSampleError(''); }} className={inputCls} />
                  <datalist id="env-periods">{periods.map(p => <option key={p} value={p} />)}</datalist>
                </div>
                <div>
                  <label className={labelCls}>Station <span className="text-[#ef4444]">*</span></label>
                  <input type="text" value={sampleModal.station} placeholder="e.g. AQ/M/N1 - Ch 0+000" list="env-stations"
                    onChange={e => {
                      const v = e.target.value;
                      setSampleModal(m => {
                        // Known station picked: reuse its coordinates and context
                        const known = samples.find(s => s.station === v);
                        return known ? {
                          ...m, station: v,
                          latitude:       m.latitude  !== '' ? m.latitude  : (known.latitude  ?? ''),
                          longitude:      m.longitude !== '' ? m.longitude : (known.longitude ?? ''),
                          project_id:     m.project_id     || known.project_id     || '',
                          sub_section_id: m.sub_section_id || known.sub_section_id || '',
                          zone_type:      m.zone_type || known.zone_type || '',
                          texture:        m.texture   || known.texture   || '',
                        } : { ...m, station: v };
                      });
                      setSampleError('');
                    }} className={inputCls} />
                  <p className="text-[11px] mt-1.5" style={{ color: C.faint }}>
                    Pick an existing station to reuse its coordinates, or type a new name and set them below.
                  </p>
                  <datalist id="env-stations">{stations.map(s => <option key={s} value={s} />)}</datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Project</label>
                  <select value={sampleModal.project_id}
                    onChange={e => setSampleModal(m => ({ ...m, project_id: e.target.value, sub_section_id: '' }))}
                    className={inputCls}>
                    <option value="">— None —</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Sub Section</label>
                  <select value={sampleModal.sub_section_id}
                    onChange={e => setSampleModal(m => ({ ...m, sub_section_id: e.target.value }))}
                    className={inputCls}>
                    <option value="">— None —</option>
                    {projects.flatMap(p => (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id })))
                      .filter(s => !sampleModal.project_id || s.projectId === parseInt(sampleModal.project_id))
                      .map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Latitude</label>
                  <input type="number" step="any" value={sampleModal.latitude} placeholder="e.g. 13.7306"
                    onChange={e => setSampleModal(m => ({ ...m, latitude: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Longitude</label>
                  <input type="number" step="any" value={sampleModal.longitude} placeholder="e.g. 5.2978"
                    onChange={e => setSampleModal(m => ({ ...m, longitude: e.target.value }))} className={inputCls} />
                </div>
                {domain === 'noise' && (
                  <div>
                    <label className={labelCls}>Zone Type</label>
                    <input type="text" value={sampleModal.zone_type} placeholder="e.g. Residential"
                      onChange={e => setSampleModal(m => ({ ...m, zone_type: e.target.value }))} className={inputCls} />
                  </div>
                )}
                {(domain === 'top_soil' || domain === 'bottom_soil') && (
                  <div>
                    <label className={labelCls}>Texture</label>
                    <input type="text" value={sampleModal.texture} placeholder="e.g. Fine Sand"
                      onChange={e => setSampleModal(m => ({ ...m, texture: e.target.value }))} className={inputCls} />
                  </div>
                )}
                {domain === 'air_quality' && (
                  <div>
                    <label className={labelCls}>Machines</label>
                    <input type="text" value={sampleModal.machines} placeholder="Measuring device used"
                      onChange={e => setSampleModal(m => ({ ...m, machines: e.target.value }))} className={inputCls} />
                  </div>
                )}
              </div>

              <div className="pt-1 border-t" style={{ borderColor: C.line2 }}>
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] mb-3 mt-4" style={{ color: C.faint }}>
                  Measured values
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {params.map(p => (
                    <div key={p.id}>
                      <label className="block text-[11px] font-medium mb-1.5" style={{ color: C.muted }}>
                        {p.name}{p.limit_value != null && <span className="tabular-nums" style={{ color: TONE.blue.value }}> · limit {p.limit_value}</span>}
                      </label>
                      <input type="text" value={sampleModal.values[p.id] ?? ''}
                        onChange={e => setSampleModal(m => ({ ...m, values: { ...m.values, [p.id]: e.target.value } }))}
                        className={inputCls} />
                    </div>
                  ))}
                </div>
              </div>
              {sampleError && <p className="text-[13px] font-medium text-[#dc2626]">{sampleError}</p>}
            </div>
            <div className="px-6 py-4 border-t border-[#e5dcbf] flex gap-2.5 justify-end">
              <Btn onClick={() => setSampleModal(null)}>Cancel</Btn>
              <Btn tone="primary" onClick={saveSample} disabled={saving}>
                {saving ? 'Saving…' : 'Save Reading'}
              </Btn>
            </div>
          </div>
        </div>
      )}

      {/* ── MANAGE PARAMETERS MODAL ── */}
      {paramsModal && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4" onClick={() => setParamsModal(false)}>
          <div className="bg-white rounded-xl shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-lg max-h-[85vh] overflow-y-auto border"
            style={{ borderColor: C.line }} onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b" style={{ borderColor: C.line }}>
              <p className="text-[16px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>Parameters — {domainLabel}</p>
              <p className="text-[12px] mt-1" style={{ color: C.muted }}>
                The measured indicators of this tab and their compliance limit. Add new ones as the template evolves.
              </p>
            </div>
            <div className="px-6 py-5 space-y-1">
              {params.map(p => (
                <div key={p.id} className="flex items-center gap-2.5 py-2 border-b" style={{ borderColor: C.line2 }}>
                  <span className="flex-1 text-[13px] font-medium" style={{ color: C.ink }}>{p.name}</span>
                  <input type="number" step="any" defaultValue={p.limit_value ?? ''} placeholder="limit"
                    onBlur={e => { if (String(p.limit_value ?? '') !== e.target.value) updateParamLimit(p, e.target.value); }}
                    className={`${inputCls} w-24 text-right tabular-nums`} />
                  <Btn tone="danger" onClick={() => deleteParam(p)}>Del</Btn>
                </div>
              ))}
              <div className="flex items-center gap-2.5 pt-4">
                <input type="text" value={newParam.name} placeholder="New parameter, e.g. Pb (ug/m3)"
                  onChange={e => setNewParam(n => ({ ...n, name: e.target.value }))}
                  className={`${inputCls} flex-1`} />
                <input type="number" step="any" value={newParam.limit_value} placeholder="limit"
                  onChange={e => setNewParam(n => ({ ...n, limit_value: e.target.value }))}
                  className={`${inputCls} w-24 text-right tabular-nums`} />
                <Btn tone="primary" onClick={addParam}>Add</Btn>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#e5dcbf] flex justify-end">
              <Btn onClick={() => setParamsModal(false)}>Close</Btn>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
