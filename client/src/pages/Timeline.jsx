import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

const STATUS_META = {
  not_started: { label: 'Not Started',        bg: 'bg-gray-100',  text: 'text-gray-600'  },
  in_progress: { label: 'In Progress',        bg: 'bg-amber-100', text: 'text-amber-700' },
  submitted:   { label: 'Evidence Submitted', bg: 'bg-blue-100',  text: 'text-blue-700'  },
  complete:    { label: 'Complete / Closed',  bg: 'bg-green-100', text: 'text-green-700' },
  na:          { label: 'N/A',                bg: 'bg-slate-100', text: 'text-slate-400' },
};

const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const fmtDate = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const monthLabel = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
const isOpen = i => i.status !== 'complete' && i.status !== 'na';
const isLate = i => isOpen(i) && i.deadline && i.deadline < today();

// Done on the string, not via Date: toISOString() converts to UTC, which in any
// timezone ahead of it drops the 1st of the month back into the month before
// and the axis never advances.
function addMonths(m, n) {
  const [y, mo] = m.split('-').map(Number);
  const total = y * 12 + (mo - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

function Stat({ label, value, sub, tone, onClick, active }) {
  const tones = {
    red:   'text-red-600',    amber: 'text-amber-600',
    slate: 'text-[#1a3c5e]',  green: 'text-green-600',
  };
  const bars = { red: 'bg-red-500', amber: 'bg-amber-400', slate: 'bg-[#1a3c5e]', green: 'bg-green-500' };
  return (
    <button onClick={onClick} disabled={!onClick}
      className={`text-left bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${
        active ? 'border-[#1a3c5e] ring-2 ring-[#1a3c5e]/15' : 'border-gray-200/80'} ${onClick ? 'hover:shadow-md cursor-pointer' : ''}`}>
      <div className={`h-1 ${bars[tone]}`} />
      <div className="p-5">
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">{label}</p>
        <p className={`text-4xl font-black ${tones[tone]}`}>{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-1.5">{sub}</p>}
      </div>
    </button>
  );
}

export default function Timeline() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [groupBy, setGroupBy] = useState('document');
  const [scope, setScope] = useState('open');          // open | all
  const [projectId, setProjectId] = useState('');
  const [cell, setCell] = useState(null);              // { group, month }

  useEffect(() => {
    Promise.all([
      api.get('/esg-checklist/items').catch(() => ({ data: [] })),
      api.get('/projects').catch(() => ({ data: [] })),
    ]).then(([i, p]) => { setItems(i.data); setProjects(p.data); })
      .finally(() => setLoading(false));
  }, []);

  const rows = useMemo(() => items.filter(i =>
    (scope === 'all' || isOpen(i)) &&
    (!projectId || i.project_id === Number(projectId))), [items, scope, projectId]);

  const keyOf = i => {
    if (groupBy === 'person')  return i.assigned_to || 'Unassigned';
    if (groupBy === 'project') return [i.project_name, i.sub_section_name].filter(Boolean).join(' — ') || 'No project';
    return i.register_name || 'Unfiled';
  };

  // Month axis spans only the months that actually carry a deadline, so the
  // grid never stretches across empty years.
  const { months, groups } = useMemo(() => {
    const dated = rows.filter(i => i.deadline);
    const ms = [...new Set(dated.map(i => i.deadline.slice(0, 7)))].sort();
    let axis = [];
    if (ms.length) {
      let m = ms[0];
      const last = ms[ms.length - 1];
      while (m <= last && axis.length < 30) { axis.push(m); m = addMonths(m, 1); }
      // always keep the current month in view
      if (!axis.includes(thisMonth()) && thisMonth() > last) {
        let n = addMonths(last, 1);
        while (n <= thisMonth() && axis.length < 30) { axis.push(n); n = addMonths(n, 1); }
      }
    }
    const byGroup = new Map();
    for (const i of rows) {
      const k = keyOf(i);
      if (!byGroup.has(k)) byGroup.set(k, []);
      byGroup.get(k).push(i);
    }
    const list = [...byGroup.entries()]
      .map(([name, list]) => ({
        name, list,
        late: list.filter(isLate).length,
        undated: list.filter(i => isOpen(i) && !i.deadline).length,
      }))
      .sort((a, b) => b.late - a.late || b.list.length - a.list.length);
    return { months: axis, groups: list };
  }, [rows, groupBy]);

  const overdue   = rows.filter(isLate);
  const dueMonth  = rows.filter(i => isOpen(i) && i.deadline && i.deadline.slice(0, 7) === thisMonth() && !isLate(i));
  const next90    = rows.filter(i => {
    if (!isOpen(i) || !i.deadline || isLate(i)) return false;
    const d = new Date(i.deadline + 'T00:00:00');
    return (d - new Date(today() + 'T00:00:00')) / 86400000 <= 90;
  });
  const undated   = rows.filter(i => isOpen(i) && !i.deadline);

  // Which items sit behind the selected cell / stat
  const selection = useMemo(() => {
    if (!cell) return null;
    if (cell.stat === 'overdue') return { title: 'Overdue', list: overdue };
    if (cell.stat === 'month')   return { title: `Due in ${monthLabel(thisMonth())}`, list: dueMonth };
    if (cell.stat === 'next90')  return { title: 'Due in the next 90 days', list: next90 };
    if (cell.stat === 'undated') return { title: 'No deadline set', list: undated };
    const g = groups.find(x => x.name === cell.group);
    if (!g) return null;
    const list = cell.month === 'none'
      ? g.list.filter(i => !i.deadline)
      : g.list.filter(i => i.deadline && i.deadline.slice(0, 7) === cell.month);
    return { title: `${cell.group} — ${cell.month === 'none' ? 'no deadline' : monthLabel(cell.month)}`, list };
  }, [cell, groups, overdue, dueMonth, next90, undated]);

  function cellTone(list) {
    if (!list.length) return null;
    if (list.some(isLate)) return { cls: 'bg-red-500 text-white', ring: 'ring-red-200' };
    if (list.some(isOpen)) return { cls: 'bg-amber-400 text-white', ring: 'ring-amber-200' };
    return { cls: 'bg-green-500 text-white', ring: 'ring-green-200' };
  }

  const GROUPS = [
    { key: 'document', label: 'By document' },
    { key: 'person',   label: 'By person' },
    { key: 'project',  label: 'By project' },
  ];

  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1a3c5e] tracking-tight">Timeline</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              When every commitment falls due — and what has no date yet
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <select value={projectId} onChange={e => { setProjectId(e.target.value); setCell(null); }}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white">
              <option value="">All projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex bg-white border border-gray-200 rounded-lg overflow-hidden">
              {[['open', 'Open only'], ['all', 'Everything']].map(([k, l]) => (
                <button key={k} onClick={() => { setScope(k); setCell(null); }}
                  className={`px-3 py-2 text-sm font-semibold transition-colors ${
                    scope === k ? 'bg-[#1a3c5e] text-white' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>{l}</button>
              ))}
            </div>
          </div>
        </div>

        {loading && <div className="text-center py-20 text-gray-400">Loading…</div>}

        {!loading && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Overdue" value={overdue.length} sub="past their deadline" tone="red"
                onClick={() => setCell(cell?.stat === 'overdue' ? null : { stat: 'overdue' })}
                active={cell?.stat === 'overdue'} />
              <Stat label={`Due in ${monthLabel(thisMonth())}`} value={dueMonth.length} sub="this month" tone="amber"
                onClick={() => setCell(cell?.stat === 'month' ? null : { stat: 'month' })}
                active={cell?.stat === 'month'} />
              <Stat label="Next 90 days" value={next90.length} sub="coming up" tone="slate"
                onClick={() => setCell(cell?.stat === 'next90' ? null : { stat: 'next90' })}
                active={cell?.stat === 'next90'} />
              <Stat label="No deadline set" value={undated.length} sub="open, undated" tone="green"
                onClick={() => setCell(cell?.stat === 'undated' ? null : { stat: 'undated' })}
                active={cell?.stat === 'undated'} />
            </div>

            <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
              {GROUPS.map(g => (
                <button key={g.key} onClick={() => { setGroupBy(g.key); setCell(null); }}
                  className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    groupBy === g.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>
                  {g.label}
                </button>
              ))}
            </div>

            {groups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200/80 p-12 text-center">
                <p className="text-gray-500 font-semibold">Nothing to show.</p>
                <p className="text-sm text-gray-400 mt-1">Try "Everything", or widen the project filter.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse">
                    <thead>
                      <tr className="bg-gray-50/80 border-b border-gray-100">
                        <th className="sticky left-0 z-10 bg-gray-50/95 px-4 py-3 text-left text-[11px] font-bold text-gray-400 uppercase tracking-wider min-w-[260px]">
                          {GROUPS.find(g => g.key === groupBy).label.replace('By ', '')}
                        </th>
                        <th className="px-3 py-3 text-center text-[11px] font-bold text-gray-400 uppercase tracking-wider min-w-[80px]">
                          No date
                        </th>
                        {months.map(m => (
                          <th key={m}
                            className={`px-2 py-3 text-center text-[11px] font-bold uppercase tracking-wider min-w-[62px] ${
                              m === thisMonth() ? 'text-[#1a3c5e] bg-[#1a3c5e]/[0.06]' : 'text-gray-400'}`}>
                            {monthLabel(m)}
                            {m === thisMonth() && <div className="text-[9px] font-black text-[#1a3c5e]">now</div>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {groups.map(g => (
                        <tr key={g.name} className="hover:bg-amber-50/20">
                          <td className="sticky left-0 z-10 bg-white px-4 py-3 border-r border-gray-100">
                            <p className="text-sm font-semibold text-gray-800 truncate max-w-[280px]" title={g.name}>
                              {g.name.includes('@') ? g.name.split('@')[0] : g.name}
                            </p>
                            <p className="text-[11px] text-gray-400">
                              {g.list.length} item{g.list.length !== 1 ? 's' : ''}
                              {g.late > 0 && <span className="text-red-600 font-bold ml-1.5">{g.late} late</span>}
                            </p>
                          </td>
                          {[['none', g.list.filter(i => !i.deadline)],
                            ...months.map(m => [m, g.list.filter(i => i.deadline && i.deadline.slice(0, 7) === m)])
                          ].map(([m, list]) => {
                            const tone = cellTone(list);
                            const on = cell?.group === g.name && cell?.month === m;
                            return (
                              <td key={m} className={`px-2 py-3 text-center ${m === thisMonth() ? 'bg-[#1a3c5e]/[0.04]' : ''}`}>
                                {tone ? (
                                  <button onClick={() => setCell(on ? null : { group: g.name, month: m })}
                                    className={`min-w-[30px] h-7 px-2 rounded-lg text-xs font-black transition-all ${tone.cls} ${
                                      on ? `ring-2 ${tone.ring} scale-110` : 'hover:scale-110'}`}>
                                    {list.length}
                                  </button>
                                ) : <span className="text-gray-200 text-xs">·</span>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-3 border-t border-gray-100 flex flex-wrap gap-4 items-center text-[11px] text-gray-500">
                  <span className="font-bold text-gray-400 uppercase tracking-wider">Key</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500" /> overdue</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400" /> still open</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-green-500" /> all done</span>
                  <span className="ml-auto">Click any number to see the items.</span>
                </div>
              </div>
            )}

            {selection && (
              <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                  <p className="text-sm font-bold text-[#1a3c5e]">
                    {selection.title}
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {selection.list.length} item{selection.list.length !== 1 ? 's' : ''}
                    </span>
                  </p>
                  <button onClick={() => setCell(null)} className="text-gray-400 hover:text-gray-600 text-sm">Close</button>
                </div>
                <div className="divide-y divide-gray-50 max-h-[26rem] overflow-y-auto">
                  {selection.list.length === 0 && (
                    <p className="px-5 py-8 text-center text-sm text-gray-400">Nothing here.</p>
                  )}
                  {selection.list.map(i => (
                    <div key={i.id} className="px-5 py-3 hover:bg-amber-50/20 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">
                          {i.reference && <span className="font-mono text-xs text-[#1a3c5e] mr-2">{i.reference}</span>}
                          {i.title}
                        </p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {[i.register_name, i.ifc_ps, i.project_name, i.assigned_to?.split('@')[0] || 'unassigned']
                            .filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className={`text-xs whitespace-nowrap ${isLate(i) ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
                          {i.deadline ? fmtDate(i.deadline) : 'no date'}
                        </span>
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                          STATUS_META[i.status]?.bg} ${STATUS_META[i.status]?.text}`}>
                          {STATUS_META[i.status]?.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="px-5 py-3 border-t border-gray-100">
                  <button onClick={() => navigate('/')}
                    className="text-sm font-semibold text-[#1a3c5e] hover:underline">
                    Open the check-list to edit these →
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
