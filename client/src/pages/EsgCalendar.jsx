import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

// The calendar shows the check-list's own deadlines. There is no separate
// calendar to keep in step — a date set on an item appears here immediately.

const STATUS_META = {
  not_started: { label: 'Not Started',        dot: 'bg-gray-400',  bg: 'bg-gray-100',  text: 'text-gray-600'  },
  in_progress: { label: 'In Progress',        dot: 'bg-amber-400', bg: 'bg-amber-100', text: 'text-amber-700' },
  submitted:   { label: 'Evidence Submitted', dot: 'bg-blue-400',  bg: 'bg-blue-100',  text: 'text-blue-700'  },
  complete:    { label: 'Complete / Closed',  dot: 'bg-green-500', bg: 'bg-green-100', text: 'text-green-700' },
  na:          { label: 'N/A',                dot: 'bg-slate-300', bg: 'bg-slate-100', text: 'text-slate-400' },
};

const pad = n => String(n).padStart(2, '0');
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const fmtDate = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const isOpen = i => i.status !== 'complete' && i.status !== 'na';
const isLate = i => isOpen(i) && i.deadline && i.deadline < todayKey();

export default function EsgCalendar({ user }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [projectId, setProjectId] = useState('');
  const [person, setPerson] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [day, setDay] = useState(null);

  useEffect(() => {
    Promise.all([
      api.get('/esg-checklist/items').catch(() => ({ data: [] })),
      api.get('/projects').catch(() => ({ data: [] })),
    ]).then(([i, p]) => { setItems(i.data); setProjects(p.data); })
      .finally(() => setLoading(false));
  }, []);

  const people = useMemo(
    () => [...new Set(items.map(i => i.assigned_to).filter(Boolean))].sort(), [items]);

  const dated = useMemo(() => items.filter(i =>
    i.deadline &&
    (!openOnly || isOpen(i)) &&
    (!projectId || i.project_id === Number(projectId)) &&
    (!person || i.assigned_to === person)), [items, openOnly, projectId, person]);

  const byDay = useMemo(() => {
    const m = new Map();
    for (const i of dated) {
      if (!m.has(i.deadline)) m.set(i.deadline, []);
      m.get(i.deadline).push(i);
    }
    return m;
  }, [dated]);

  // Month grid, Monday-first, padded to whole weeks
  const grid = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7));
    const cells = [];
    for (let n = 0; n < 42; n++) {
      const d = new Date(start);
      d.setDate(start.getDate() + n);
      cells.push({
        key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        day: d.getDate(),
        inMonth: d.getMonth() === cursor.m,
      });
      if (n >= 34 && d.getMonth() !== cursor.m && (d.getDay() + 6) % 7 === 6) break;
    }
    return cells;
  }, [cursor]);

  const monthName = new Date(cursor.y, cursor.m, 1)
    .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const step = n => setCursor(c => {
    const d = new Date(c.y, c.m + n, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const overdue  = dated.filter(isLate).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const upcoming = dated.filter(i => isOpen(i) && i.deadline >= todayKey())
    .sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 12);
  const undated  = items.filter(i => isOpen(i) && !i.deadline).length;

  function Row({ i }) {
    return (
      <div className="px-5 py-3 hover:bg-amber-50/20 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">
            {i.reference && <span className="font-mono text-xs text-[#1a3c5e] mr-2">{i.reference}</span>}
            {i.title}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">
            {[i.register_name, i.ifc_ps, i.assigned_to?.split('@')[0] || 'unassigned'].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className={`text-xs whitespace-nowrap ${isLate(i) ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
            {fmtDate(i.deadline)}
          </span>
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${STATUS_META[i.status]?.bg} ${STATUS_META[i.status]?.text}`}>
            {STATUS_META[i.status]?.label}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1a3c5e] tracking-tight">ESG Calendar</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Every check-list deadline, on the day it falls due
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <select value={projectId} onChange={e => { setProjectId(e.target.value); setDay(null); }}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white">
              <option value="">All projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={person} onChange={e => { setPerson(e.target.value); setDay(null); }}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white max-w-[200px]">
              <option value="">Everyone</option>
              {people.map(p => <option key={p} value={p}>{p.split('@')[0]}</option>)}
            </select>
            <div className="flex bg-white border border-gray-200 rounded-lg overflow-hidden">
              {[[true, 'Open only'], [false, 'Everything']].map(([v, l]) => (
                <button key={String(v)} onClick={() => { setOpenOnly(v); setDay(null); }}
                  className={`px-3 py-2 text-sm font-semibold transition-colors ${
                    openOnly === v ? 'bg-[#1a3c5e] text-white' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>{l}</button>
              ))}
            </div>
          </div>
        </div>

        {loading && <div className="text-center py-20 text-gray-400">Loading…</div>}

        {!loading && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* ── the month ── */}
            <div className="xl:col-span-2 bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between border-b border-gray-100">
                <p className="text-lg font-black text-[#1a3c5e]">{monthName}</p>
                <div className="flex items-center gap-1">
                  <button onClick={() => step(-1)} className="px-3 py-1.5 text-sm font-bold text-gray-500 hover:text-[#1a3c5e] hover:bg-gray-50 rounded-lg">‹</button>
                  <button onClick={() => { const d = new Date(); setCursor({ y: d.getFullYear(), m: d.getMonth() }); }}
                    className="px-3 py-1.5 text-xs font-bold text-[#1a3c5e] border border-[#1a3c5e]/25 rounded-lg hover:bg-[#1a3c5e]/5">Today</button>
                  <button onClick={() => step(1)} className="px-3 py-1.5 text-sm font-bold text-gray-500 hover:text-[#1a3c5e] hover:bg-gray-50 rounded-lg">›</button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50/60">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
                  <div key={d} className="px-2 py-2 text-center text-[11px] font-bold text-gray-400 uppercase tracking-wider">{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {grid.map(c => {
                  const list = byDay.get(c.key) || [];
                  const isToday = c.key === todayKey();
                  const anyLate = list.some(isLate);
                  return (
                    <button key={c.key} onClick={() => list.length && setDay(day === c.key ? null : c.key)}
                      className={`min-h-[92px] p-2 text-left border-b border-r border-gray-100 align-top transition-colors ${
                        c.inMonth ? 'bg-white' : 'bg-gray-50/50'} ${list.length ? 'hover:bg-amber-50/40 cursor-pointer' : 'cursor-default'} ${
                        day === c.key ? 'ring-2 ring-inset ring-[#1a3c5e]' : ''}`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-xs font-bold ${
                          isToday ? 'bg-[#1a3c5e] text-white rounded-full w-5 h-5 flex items-center justify-center'
                                  : c.inMonth ? 'text-gray-600' : 'text-gray-300'}`}>{c.day}</span>
                        {anyLate && <span className="text-[9px] font-black text-red-600">LATE</span>}
                      </div>
                      <div className="space-y-1">
                        {list.slice(0, 3).map(i => (
                          <div key={i.id} className={`px-1.5 py-0.5 rounded text-[10px] font-semibold truncate ${
                            isLate(i) ? 'bg-red-100 text-red-700' : STATUS_META[i.status]?.bg + ' ' + STATUS_META[i.status]?.text}`}
                            title={i.title}>
                            {i.reference ? `${i.reference} ` : ''}{i.title}
                          </div>
                        ))}
                        {list.length > 3 && <p className="text-[10px] text-gray-400 pl-1">+{list.length - 3} more</p>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── what needs attention ── */}
            <div className="space-y-5">
              {undated > 0 && (
                <button onClick={() => navigate('/timeline')}
                  className="w-full text-left bg-white rounded-2xl border border-amber-300 shadow-sm p-5 hover:shadow-md transition-all">
                  <p className="text-[11px] font-bold text-amber-700 uppercase tracking-wider mb-1">Not on the calendar</p>
                  <p className="text-3xl font-black text-amber-600">{undated}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    open items with no deadline set — they cannot appear here until they have one.
                  </p>
                  <p className="text-xs font-semibold text-[#1a3c5e] mt-2">See them on the timeline →</p>
                </button>
              )}

              <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                  <p className="text-[11px] font-bold text-red-500 uppercase tracking-wider">Overdue</p>
                  <span className="text-xs text-gray-400">{overdue.length}</span>
                </div>
                <div className="divide-y divide-gray-50 max-h-64 overflow-y-auto">
                  {overdue.length === 0 && <p className="px-5 py-6 text-center text-sm text-gray-400">Nothing overdue.</p>}
                  {overdue.map(i => <Row key={i.id} i={i} />)}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Coming up</p>
                  <span className="text-xs text-gray-400">{upcoming.length}</span>
                </div>
                <div className="divide-y divide-gray-50 max-h-64 overflow-y-auto">
                  {upcoming.length === 0 && <p className="px-5 py-6 text-center text-sm text-gray-400">Nothing scheduled ahead.</p>}
                  {upcoming.map(i => <Row key={i.id} i={i} />)}
                </div>
              </div>
            </div>
          </div>
        )}

        {day && (
          <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
              <p className="text-sm font-bold text-[#1a3c5e]">
                {fmtDate(day)}
                <span className="ml-2 text-xs font-normal text-gray-400">
                  {(byDay.get(day) || []).length} item{(byDay.get(day) || []).length !== 1 ? 's' : ''}
                </span>
              </p>
              <button onClick={() => setDay(null)} className="text-gray-400 hover:text-gray-600 text-sm">Close</button>
            </div>
            <div className="divide-y divide-gray-50">
              {(byDay.get(day) || []).map(i => <Row key={i.id} i={i} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
