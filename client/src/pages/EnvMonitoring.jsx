import { useState, useEffect, useCallback } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts';
import api from '../api';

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

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';
const labelCls = 'block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5';

export default function EnvMonitoring({ user }) {
  const isAdmin = user?.role === 'admin';

  const [domain, setDomain] = useState('air_quality');
  const [view, setView] = useState('trends'); // trends | table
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

  const extraCol = domain === 'noise' ? { key: 'zone_type', label: 'Zone' }
    : (domain === 'top_soil' || domain === 'bottom_soil') ? { key: 'texture', label: 'Texture' }
    : null;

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
    <div className="min-h-screen" style={{ background: '#fff9ec' }}>
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── HEADER ── */}
        <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-4 mb-5">
          <div className="flex flex-wrap items-center gap-4">
            <div className="mr-4">
              <h1 className="text-xl font-black text-[#1a3c5e]">Environmental Monitoring</h1>
              <p className="text-xs text-gray-400">Indicator readings per station — baseline, quarterly campaigns and limits</p>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2 flex-1">
              <select value={filters.project_id} onChange={e => setFilters(f => ({ ...f, project_id: e.target.value, sub_section_id: '' }))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[140px]">
                <option value="">Project — All</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select value={filters.sub_section_id} onChange={e => setFilters(f => ({ ...f, sub_section_id: e.target.value }))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[140px]">
                <option value="">Sub Section — All</option>
                {allSubSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={filters.period} onChange={e => setFilters(f => ({ ...f, period: e.target.value }))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[130px]">
                <option value="">Period — All</option>
                {periods.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <select value={filters.station} onChange={e => setFilters(f => ({ ...f, station: e.target.value }))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[140px]">
                <option value="">Station — All</option>
                {stations.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              {Object.values(filters).some(Boolean) && (
                <button onClick={() => setFilters({ project_id: '', sub_section_id: '', period: '', station: '' })}
                  className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors">
                  Clear Filters
                </button>
              )}
            </div>

            {/* Actions */}
            {isAdmin && (
              <div className="flex gap-2">
                <button onClick={() => setParamsModal(true)}
                  className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
                  Parameters
                </button>
                <button onClick={openAdd}
                  className="px-3 py-2 text-xs font-semibold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47] transition-colors">
                  + Add Reading
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── DOMAIN TABS + VIEW TOGGLE ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
            {DOMAINS.map(d => (
              <button key={d.key} onClick={() => setDomain(d.key)}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  domain === d.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'
                }`}>
                {d.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
            {[{ key: 'trends', label: 'Evolution' }, { key: 'table', label: 'Table' }].map(v => (
              <button key={v.key} onClick={() => setView(v.key)}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  view === v.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'
                }`}>
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── EXCEEDANCE BANNER ── */}
        {!loading && hasLimits && (
          <div className={`mb-4 px-4 py-2.5 rounded-xl text-sm font-semibold border ${
            exceedCount > 0 ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-700'
          }`}>
            {exceedCount > 0
              ? `${exceedCount} value${exceedCount !== 1 ? 's' : ''} above the limit in the current view`
              : 'All displayed values are within the limits'}
          </div>
        )}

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
            <div>
              {allPeriods.length <= 1 && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-800">
                  Only <b>{allPeriods[0] || 'the baseline'}</b> is recorded for this tab so far.
                  Each new quarterly campaign you enter adds a point to every curve — that is how the evolution builds up over time.
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {params.map(p => {
                  const data = trendFor(p);
                  const hasAny = data.some(d => d.value != null);
                  const latest = [...data].reverse().find(d => d.value != null);
                  const over = latest && isExceedance(latest.value, p.limit_value);
                  return (
                    <div key={p.id} className="bg-white rounded-2xl border border-amber-100 shadow-sm p-4">
                      <div className="flex items-center justify-between mb-0.5">
                        <p className="text-sm font-bold text-gray-800">{p.name}</p>
                        <div className="flex items-center gap-2">
                          {over && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">above limit</span>}
                          {p.limit_value != null && <span className="text-xs font-semibold text-amber-600">limit {p.limit_value}</span>}
                        </div>
                      </div>
                      <p className="text-[11px] text-gray-400 mb-2">
                        {filters.station || 'Average of all stations in view'}
                      </p>
                      {!hasAny ? (
                        <div className="h-[160px] flex items-center justify-center text-xs text-gray-300">No data yet</div>
                      ) : (
                        <ResponsiveContainer width="100%" height={160}>
                          <LineChart data={data} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                            <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                            <YAxis tick={{ fontSize: 10 }} width={44}
                              domain={[0, dataMax => {
                                const top = Math.max(dataMax || 0, p.limit_value ?? 0);
                                return top > 0 ? Math.ceil(top * 1.15 * 100) / 100 : 1;
                              }]} />
                            <Tooltip formatter={v => [v, p.unit || p.name]} />
                            {p.limit_value != null && (
                              <ReferenceLine y={p.limit_value} stroke="#dc2626" strokeDasharray="5 4" strokeWidth={1.5} />
                            )}
                            <Line type="monotone" dataKey="value" stroke="#1a3c5e" strokeWidth={2}
                              connectNulls dot={{ r: 3.5, fill: '#1a3c5e' }} />
                          </LineChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* ── READINGS TABLE ── */}
        {view === 'table' && (
        <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-700">
              {displayed.length} reading{displayed.length !== 1 ? 's' : ''}
            </span>
            <span className="text-xs text-gray-400">Values above the limit are shown in red</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                  <th className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap sticky left-0 bg-gray-50">Station</th>
                  <th className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">Period</th>
                  {extraCol && <th className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{extraCol.label}</th>}
                  {params.map(p => (
                    <th key={p.id} className="px-3 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{p.name}</th>
                  ))}
                  {isAdmin && <th className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">Actions</th>}
                </tr>
                {hasLimits && (
                  <tr className="bg-amber-50/70 border-b border-amber-100 text-left">
                    <th className="px-4 py-2 text-xs font-black text-amber-700 whitespace-nowrap sticky left-0 bg-amber-50">LIMIT</th>
                    <th className="px-4 py-2" />
                    {extraCol && <th className="px-4 py-2" />}
                    {params.map(p => (
                      <th key={p.id} className="px-3 py-2 text-xs font-bold text-amber-700 whitespace-nowrap">
                        {p.limit_value != null ? p.limit_value : '—'}
                      </th>
                    ))}
                    {isAdmin && <th className="px-4 py-2" />}
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-gray-50">
                {loading && <tr><td colSpan={99} className="px-4 py-10 text-center text-gray-400 text-sm">Loading...</td></tr>}
                {!loading && displayed.length === 0 && (
                  <tr><td colSpan={99} className="px-4 py-10 text-center text-gray-400 text-sm">
                    No readings yet for this tab.{isAdmin ? ' Use "+ Add Reading", or import the Excel template.' : ''}
                  </td></tr>
                )}
                {displayed.map(s => (
                  <tr key={s.id} className="hover:bg-amber-50/20 transition-colors">
                    <td className="px-4 py-2.5 text-xs font-bold text-[#1a3c5e] whitespace-nowrap sticky left-0 bg-white">
                      {s.station}
                      <p className="text-[10px] font-normal text-gray-400">{s.project_name}{s.sub_section_name ? ` — ${s.sub_section_name}` : ''}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-600 whitespace-nowrap font-semibold">
                      {/baseline/i.test(s.period)
                        ? <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">{s.period}</span>
                        : s.period}
                    </td>
                    {extraCol && <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">{s[extraCol.key] || '—'}</td>}
                    {params.map(p => {
                      const v = s.values[p.id];
                      const over = isExceedance(v, p.limit_value);
                      return (
                        <td key={p.id} className={`px-3 py-2.5 text-xs whitespace-nowrap ${
                          over ? 'bg-red-50 text-red-700 font-black' : v === undefined ? 'text-gray-300' : 'text-gray-700'
                        }`}>
                          {v === undefined ? '—' : String(v)}
                        </td>
                      );
                    })}
                    {isAdmin && (
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="flex gap-1.5">
                          <button onClick={() => openEdit(s)}
                            className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                            Edit
                          </button>
                          <button onClick={() => deleteSample(s.id)}
                            className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                            Del
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </div>

      {/* ── ADD / EDIT READING MODAL ── */}
      {sampleModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSampleModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">
                {sampleModal.id ? 'Edit Reading' : 'Add Reading'} — {DOMAINS.find(d => d.key === domain)?.label}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">One station, one period. Leave a value empty if it was not measured.</p>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Period <span className="text-red-500">*</span></label>
                  <input type="text" value={sampleModal.period} placeholder="e.g. Q1 2026 or ESIA Baseline" list="env-periods"
                    onChange={e => { setSampleModal(m => ({ ...m, period: e.target.value })); setSampleError(''); }} className={inputCls} />
                  <datalist id="env-periods">{periods.map(p => <option key={p} value={p} />)}</datalist>
                </div>
                <div>
                  <label className={labelCls}>Station <span className="text-red-500">*</span></label>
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
                  <p className="text-[10px] text-gray-400 mt-1">Pick an existing station to reuse its coordinates, or type a new name and set them below.</p>
                  <datalist id="env-stations">{stations.map(s => <option key={s} value={s} />)}</datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Project</label>
                  <select value={sampleModal.project_id}
                    onChange={e => setSampleModal(m => ({ ...m, project_id: e.target.value, sub_section_id: '' }))}
                    className={`${inputCls} bg-white`}>
                    <option value="">— None —</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Sub Section</label>
                  <select value={sampleModal.sub_section_id}
                    onChange={e => setSampleModal(m => ({ ...m, sub_section_id: e.target.value }))}
                    className={`${inputCls} bg-white`}>
                    <option value="">— None —</option>
                    {projects.flatMap(p => (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id })))
                      .filter(s => !sampleModal.project_id || s.projectId === parseInt(sampleModal.project_id))
                      .map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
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

              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 pt-1 border-t border-gray-100">Measured values</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {params.map(p => (
                    <div key={p.id}>
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                        {p.name}{p.limit_value != null && <span className="text-amber-600"> · limit {p.limit_value}</span>}
                      </label>
                      <input type="text" value={sampleModal.values[p.id] ?? ''}
                        onChange={e => setSampleModal(m => ({ ...m, values: { ...m.values, [p.id]: e.target.value } }))}
                        className="w-full px-2.5 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                    </div>
                  ))}
                </div>
              </div>
              {sampleError && <p className="text-xs text-red-600">{sampleError}</p>}
            </div>
            <div className="px-6 pb-5 flex gap-3 justify-end">
              <button onClick={() => setSampleModal(null)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={saveSample} disabled={saving}
                className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] transition-colors disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Reading'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MANAGE PARAMETERS MODAL ── */}
      {paramsModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setParamsModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">Parameters — {DOMAINS.find(d => d.key === domain)?.label}</p>
              <p className="text-xs text-gray-400 mt-0.5">The measured indicators of this tab and their compliance limit. Add new ones as the template evolves.</p>
            </div>
            <div className="px-6 py-4 space-y-2">
              {params.map(p => (
                <div key={p.id} className="flex items-center gap-2 py-1 border-b border-gray-50">
                  <span className="flex-1 text-sm text-gray-700">{p.name}</span>
                  <input type="number" step="any" defaultValue={p.limit_value ?? ''} placeholder="limit"
                    onBlur={e => { if (String(p.limit_value ?? '') !== e.target.value) updateParamLimit(p, e.target.value); }}
                    className="w-24 px-2 py-1 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                  <button onClick={() => deleteParam(p)}
                    className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                    Del
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2 pt-3">
                <input type="text" value={newParam.name} placeholder="New parameter, e.g. Pb (µg/m³)"
                  onChange={e => setNewParam(n => ({ ...n, name: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                <input type="number" step="any" value={newParam.limit_value} placeholder="limit"
                  onChange={e => setNewParam(n => ({ ...n, limit_value: e.target.value }))}
                  className="w-24 px-2 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                <button onClick={addParam}
                  className="px-3 py-2 text-xs font-semibold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47] transition-colors">
                  Add
                </button>
              </div>
            </div>
            <div className="px-6 pb-5 flex justify-end">
              <button onClick={() => setParamsModal(false)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
