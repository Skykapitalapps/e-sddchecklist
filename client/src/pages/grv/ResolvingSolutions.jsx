import { useState, useEffect, useCallback } from 'react';
import api from '../../api';
import { TONE } from '../../components/ui';

export default function ResolvingSolutions({ user }) {
  const [grievances, setGrievances] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [filterProject, setFilterProject] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, pRes] = await Promise.all([
        api.get('/grievances?status=closed'),
        api.get('/grv-projects'),
      ]);
      setGrievances(gRes.data);
      setProjects(pRes.data);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const displayed = grievances
    .filter(g => !filterProject || String(g.project_id) === filterProject)
    .filter(g => !search || [g.reference_no, g.community_name, g.nature_of_grievance, g.resolving_solution]
      .some(f => f?.toLowerCase().includes(search.toLowerCase())));

  const withSolution    = grievances.filter(g => g.resolving_solution).length;
  const withoutSolution = grievances.filter(g => !g.resolving_solution).length;

  // Every grievance on this page is already closed, so a missing resolving
  // solution is not work in progress -- it is a closed record with its
  // mandatory field empty, the same gap the tracker marks in red when a
  // closing form is absent. And with nothing closed yet there is nothing to
  // judge: both tiles fall back to neutral rather than showing a green zero.
  const documentedTone = withSolution    > 0 ? TONE.green : TONE.navy;
  const pendingTone    = withoutSolution > 0 ? TONE.red   : TONE.navy;

  return (
    <div className="min-h-screen" style={{ background: '#faf3e0' }}>
      <div className="px-4 sm:px-6 lg:px-8 py-6">

        {/* Header */}
        <div className="rounded-xl border border-[#ebdcc0] bg-white p-6 mb-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3 mr-4">
              <svg width="44" height="44" viewBox="0 0 56 56" className="flex-shrink-0 rounded-lg" xmlns="http://www.w3.org/2000/svg">
                <rect width="56" height="56" fill="#FFD700"/>
                <rect x="2" y="2" width="52" height="52" fill="none" stroke="#CC0000" strokeWidth="4"/>
                <text x="28" y="14" textAnchor="middle" fill="#CC0000" fontFamily="Arial Black, sans-serif" fontWeight="900" fontSize="9" letterSpacing="0.5">HITECH</text>
                <text x="28" y="46" textAnchor="middle" fill="#CC0000" fontFamily="Arial Black, sans-serif" fontWeight="900" fontSize="34">H</text>
              </svg>
              <div>
                <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#1E1C10]">Resolving Solutions</h1>
                <p className="text-[13px] text-[#74777C] mt-1">Closed grievances and their documented resolutions</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 flex-1">
              <input type="text" placeholder="Search reference, community, solution..." value={search}
                onChange={e => setSearch(e.target.value)}
                className="min-w-[220px] rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
              <select value={filterProject} onChange={e => setFilterProject(e.target.value)}
                className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                <option value="">All Projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {(search || filterProject) && (
                <button onClick={() => { setSearch(''); setFilterProject(''); }}
                  className="rounded-lg border border-[#fecaca] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#dc2626] shadow-sm transition hover:bg-[#fee2e2]">Clear</button>
              )}
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-3 divide-x divide-[#ebdcc0] rounded-lg border border-[#ebdcc0] bg-[#efe8d5] overflow-hidden mb-5">
          <div className="overflow-hidden">
            <div className="h-1 bg-[#152238]" />
            <div className="px-4 py-3.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Total Closed</p>
              <p className="text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#1E1C10]">{grievances.length}</p>
            </div>
          </div>
          <div className="overflow-hidden">
            <div className="h-1" style={{ background: documentedTone.accent }} />
            <div className="px-4 py-3.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">With Solution Documented</p>
              <p className="text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums" style={{ color: documentedTone.value }}>{withSolution}</p>
            </div>
          </div>
          <div className="overflow-hidden">
            <div className="h-1" style={{ background: pendingTone.accent }} />
            <div className="px-4 py-3.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Solution Pending</p>
              <p className="text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums" style={{ color: pendingTone.value }}>{withoutSolution}</p>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-xl border border-[#ebdcc0] bg-white overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
          <div className="px-6 py-4 border-b border-[#e5dcbf] flex items-center justify-between">
            <span className="text-[13px] font-medium tabular-nums text-[#1E1C10]">{displayed.length} record{displayed.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                  {['Ref', 'Date Closed', 'Project', 'Community', 'Nature', 'Resolving Solution', ''].map(h => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5dcbf]">
                {loading && <tr><td colSpan={7} className="px-4 py-10 text-center text-[13px] text-[#74777C]">Loading...</td></tr>}
                {!loading && displayed.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-[13px] text-[#74777C]">No closed grievances found.</td></tr>
                )}
                {displayed.map(g => (
                  <tr key={g.id} className="transition hover:bg-[#efe8d5]">
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold tabular-nums text-[#1E1C10] whitespace-nowrap">{g.reference_no}</td>
                    <td className="px-4 py-3 text-[13px] tabular-nums text-[#74777C] whitespace-nowrap">
                      {g.closed_at ? new Date(g.closed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : g.updated_at ? new Date(g.updated_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10] whitespace-nowrap">{g.project_name || '—'}</td>
                    <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap">{g.community_name || '—'}</td>
                    <td className="px-4 py-3 text-[13px] text-[#74777C] max-w-[140px] truncate">{g.nature_of_grievance?.replace(/_/g,' ') || '—'}</td>
                    <td className="px-4 py-3 text-[13px] text-[#1E1C10] max-w-[420px] min-w-[280px]">
                      {g.resolving_solution
                        ? <span className="whitespace-pre-wrap leading-relaxed">{g.resolving_solution}</span>
                        : <span className="italic text-[#dc2626]">Not documented</span>
                      }
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => setSelected(g)}
                        className="rounded-lg border border-[#d9ccb2] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Detail panel */}
      {selected && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-end sm:items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white px-6 pt-5 pb-4 border-b border-[#e5dcbf] flex items-center justify-between">
              <div>
                <p className="font-mono text-[13px] font-semibold tabular-nums text-[#1E1C10]">{selected.reference_no}</p>
                <p className="text-[12px] text-[#74777C] mt-0.5">{selected.project_name}{selected.sub_section_name ? ` — ${selected.sub_section_name}` : ''}</p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1 text-[#8c826e] transition hover:text-[#1E1C10]">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Resolving Solution highlight */}
            <div className="px-6 pt-5">
              <div className={`rounded-xl p-4 mb-4 ${selected.resolving_solution ? 'bg-[#ecfdf5] border border-[#a7f3d0]' : 'bg-[#fee2e2] border border-[#fecaca]'}`}>
                <p className={`text-[11px] font-semibold uppercase tracking-[0.08em] mb-2 ${selected.resolving_solution ? 'text-[#10b981]' : 'text-[#dc2626]'}`}>
                  {selected.resolving_solution ? 'Resolving Solution' : 'Resolving Solution — Not Documented'}
                </p>
                <p className="text-[13px] text-[#1E1C10] leading-relaxed whitespace-pre-wrap">
                  {selected.resolving_solution || <em className="text-[#dc2626]">No resolving solution was recorded for this grievance.</em>}
                </p>
              </div>
            </div>

            <div className="px-6 pb-6 space-y-2">
              {[
                ['Date of Receipt',    selected.date_of_receipt],
                ['Closed At',         selected.closed_at ? new Date(selected.closed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null],
                ['Community',         selected.community_name],
                ['Nature Type',       selected.nature_type],
                ['Nature of Grievance', selected.nature_of_grievance?.replace(/_/g,' ')],
                ['Issue Description', selected.issue_description],
                ['Proposed Resolution', selected.proposed_resolution],
                ['PDCA',              selected.pdca?.toUpperCase()],
                ['Lesson Learned',    selected.lesson_learned],
                ['Submitted by',      selected.submitted_by],
              ].filter(([,v]) => v).map(([label, value]) => (
                <div key={label} className="grid grid-cols-5 gap-2 py-2 border-b border-[#e5dcbf] last:border-0">
                  <span className="col-span-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] pt-1">{label}</span>
                  <span className="col-span-3 text-[13px] text-[#1E1C10]">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
