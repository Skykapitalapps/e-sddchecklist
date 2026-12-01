import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api';
import { Btn, C, ICON, Pill } from '../components/ui';

// ---------------------------------------------------------------------------
// The Skykapital Calendar.
//
// Two things in one page, deliberately.
//
// What the platform ALREADY knows is merged in and cannot be edited here: every
// lender obligation with a deadline, every grievance deadline and follow-up,
// every register milestone, every data-room delivery date. Those belong to
// their own registers, and a calendar that let someone move a lender deadline
// without touching the obligation would put the two out of step.
//
// What it does NOT know is typed in: the reporting cycle to the banks. The ESDD
// report, the SMRs, the annual monitoring report, a lender review. Nothing in
// the platform generates those dates, and on the day this page was built the
// calendar held nothing at all in the future -- the newest dated commitment
// anywhere was already two months old. That is the gap this page exists to
// close, so the entry form is not an afterthought on it.
// ---------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// The reporting streams a lender calendar is made of. Offered rather than
// imposed: the field takes anything, these are just the ones worth one click.
const STREAMS = ['Lender reporting', 'ESDD', 'SMR', 'ESAP', 'RFI',
  'Annual monitoring report', 'Lender site visit', 'IESC review', 'General'];

// Day-cell chips. Light enough to sit several to a cell without the month
// turning into a colour chart, and the same families as the pills below.
const DOT = {
  reporting: { bg: '#c7d2fe', fg: '#1e3a8a' },
  entry: { bg: '#e0e7ff', fg: '#1e3a8a' },
  obligation: { bg: '#dbeafe', fg: '#1e40af' },
  register: { bg: '#dbeafe', fg: '#1e40af' },
  grievance: { bg: '#fef3c7', fg: '#92400e' },
  followup: { bg: '#fef3c7', fg: '#92400e' },
  deliverable: { bg: '#dcfce7', fg: '#166534' },
};

const FREQ = [
  ['quarterly', 'Quarterly'],
  ['monthly', 'Monthly'],
  ['semiannual', 'Twice a year'],
  ['annual', 'Once a year'],
  ['weekly', 'Weekly'],
  ['one_off', 'Once only'],
];
const FREQ_LABEL = Object.fromEntries(FREQ);

const KINDS = {
  reporting: { label: 'Reporting', tone: 'navy' },
  entry: { label: 'One-off date', tone: 'navy' },
  obligation: { label: 'Lender obligation', tone: 'blue' },
  register: { label: 'Register milestone', tone: 'blue' },
  grievance: { label: 'Grievance deadline', tone: 'amber' },
  followup: { label: 'Grievance follow-up', tone: 'amber' },
  deliverable: { label: 'Data room', tone: 'green' },
};

const iso = (d) => {
  const z = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return z.toISOString().slice(0, 10);
};
const pretty = (s) => {
  if (!s) return '—';
  const [y, m, d] = s.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1].slice(0, 3) + ' ' + y;
};

export default function CalendarPage({ user }) {
  const [feed, setFeed] = useState(null);
  const [state, setState] = useState('loading');
  const [cursor, setCursor] = useState(() => new Date());
  const [kind, setKind] = useState('');
  const [picked, setPicked] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ project: 'Lender reporting', deliverable: '', deadline: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [schedules, setSchedules] = useState([]);
  const [schedState, setSchedState] = useState('loading');
  const [showSched, setShowSched] = useState(false);
  const [sForm, setSForm] = useState({
    name: '', stream: 'SMR', frequency: 'quarterly', first_due: '', alert_days: 14, recipients: '',
  });
  const [sError, setSError] = useState('');
  const [sSaving, setSSaving] = useState(false);

  const isAdmin = user?.role === 'admin';

  const load = useCallback(() => {
    setState('loading');
    api.get('/calendar')
      .then((r) => { setFeed(r.data); setState('ok'); })
      .catch(() => setState('error'));
  }, []);
  useEffect(load, [load]);

  const loadSchedules = useCallback(() => {
    setSchedState('loading');
    api.get('/calendar/schedules')
      .then((r) => { setSchedules(r.data || []); setSchedState('ok'); })
      // 503 here means the table has not been created yet, which is a different
      // thing from a failure and gets its own message.
      .catch((e) => setSchedState(e.response?.data?.setup_required ? 'setup' : 'error'));
  }, []);
  useEffect(loadSchedules, [loadSchedules]);

  async function saveSchedule(e) {
    e.preventDefault();
    if (!sForm.name.trim()) { setSError('Give the reporting a name.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sForm.first_due)) { setSError('Choose the first date it is due.'); return; }
    setSSaving(true); setSError('');
    try {
      await api.post('/calendar/schedules', sForm);
      setSForm({ ...sForm, name: '', first_due: '' });
      loadSchedules();
      load();
    } catch (err) {
      setSError(err.response?.data?.detail || err.response?.data?.error || 'Could not save that schedule.');
    } finally {
      setSSaving(false);
    }
  }

  async function removeSchedule(id) {
    if (!window.confirm('Remove this reporting schedule? Its dates leave the calendar.')) return;
    try { await api.delete('/calendar/schedules/' + id); loadSchedules(); load(); }
    catch { window.alert('Could not remove that schedule.'); }
  }

  const events = useMemo(() => {
    const all = feed?.events || [];
    return kind ? all.filter((e) => e.source === kind) : all;
  }, [feed, kind]);

  const today = feed?.today || iso(new Date());

  // The grid: whole weeks, Monday first, for the month in view.
  const grid = useMemo(() => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7;          // Monday = 0
    const start = new Date(y, m, 1 - lead);
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      cells.push({ date: iso(d), inMonth: d.getMonth() === m });
    }
    // Drop a trailing week that belongs entirely to the next month.
    while (cells.length > 35 && cells.slice(35).every((c) => !c.inMonth)) cells.length = 35;
    return cells;
  }, [cursor]);

  const byDate = useMemo(() => {
    const m = new Map();
    events.forEach((e) => {
      if (!m.has(e.date)) m.set(e.date, []);
      m.get(e.date).push(e);
    });
    return m;
  }, [events]);

  const upcoming = useMemo(
    () => events.filter((e) => !e.done && e.date >= today).slice(0, 40),
    [events, today],
  );

  const monthLabel = MONTHS[cursor.getMonth()] + ' ' + cursor.getFullYear();
  const step = (n) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));

  async function save(e) {
    e.preventDefault();
    if (!form.deliverable.trim()) { setFormError('Give the date a name — what is due.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.deadline)) { setFormError('Choose a date.'); return; }
    setSaving(true); setFormError('');
    try {
      await api.post('/calendar', form);
      setForm({ project: form.project, deliverable: '', deadline: '', notes: '' });
      setAdding(false);
      load();
    } catch (err) {
      setFormError(err.response?.data?.error || 'Could not save that date.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(entryId) {
    if (!window.confirm('Remove this date from the calendar?')) return;
    try { await api.delete(`/calendar/${entryId}`); load(); }
    catch { window.alert('Could not remove that date.'); }
  }

  async function toggleDone(ev) {
    try {
      await api.patch(`/calendar/${ev.entry_id}`, { status: ev.done ? 'pending' : 'done' });
      load();
    } catch { window.alert('Could not change that date.'); }
  }

  const GUTTER = 'px-4 sm:px-6 lg:px-8';
  const failed = (feed?.sources || []).filter((s) => !s.ok);
  const dataRoomNote = (feed?.sources || []).find((s) => s.key === 'deliverables' && s.note);

  const card = { background: C.white, border: `1px solid ${C.line}`, borderRadius: 10 };

  return (
    <div className="min-h-screen" style={{ background: C.page }}>
      <div className={`${GUTTER} pt-5 pb-3 flex flex-wrap items-end justify-between gap-3`}>
        <div className="min-w-0">
          <h1 className="font-bold text-[22px] leading-tight" style={{ color: C.navy }}>Skykapital Calendar</h1>
          <p className="text-[12px] font-medium mt-0.5" style={{ color: C.muted }}>
            Reporting dates to the banks, and every dated commitment the platform already holds
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn icon={ICON.chart} onClick={load}>Refresh</Btn>
          {isAdmin && (
            <Btn icon={ICON.plus} onClick={() => { setAdding(!adding); setFormError(''); }}>
              {adding ? 'Cancel' : 'Add a one-off date'}
            </Btn>
          )}
          {isAdmin && (
            <Btn tone="primary" icon={ICON.clock} onClick={() => setShowSched(!showSched)}>
              {showSched ? 'Hide the reporting schedule' : 'Reporting schedule'}
            </Btn>
          )}
        </div>
      </div>

      {state === 'error' && (
        <div className={`${GUTTER} pb-4`}>
          <div className="p-3 rounded-lg text-[13px]" style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}>
            The calendar could not be read. Nothing is shown rather than part of it.
          </div>
        </div>
      )}

      {failed.length > 0 && (
        <div className={`${GUTTER} pb-3`}>
          <div className="p-3 rounded-lg text-[13px]" style={{ background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>
            <b>{failed.length === 1 ? 'One register did not answer' : `${failed.length} registers did not answer`}:</b>{' '}
            {failed.map((s) => s.label).join(', ')}. The dates below are everything else — they are not the whole calendar.
          </div>
        </div>
      )}

      {isAdmin && adding && (
        <div className={`${GUTTER} pb-4`}>
          <form onSubmit={save} className="p-4" style={card}>
            <p className="text-[13px] font-bold mb-1" style={{ color: C.navy }}>Add a reporting date</p>
            <p className="text-[12px] mb-3" style={{ color: C.muted }}>
              For the dates nothing else in the platform generates: the ESDD report, an SMR, the annual
              monitoring report, a lender review.
            </p>
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.faint }}>Stream</span>
                <select id="cal-stream" value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }}>
                  {STREAMS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.faint }}>What is due</span>
                <input id="cal-what" value={form.deliverable} onChange={(e) => setForm({ ...form, deliverable: e.target.value })}
                  placeholder="SMR No. 4 to lenders"
                  className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }} />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.faint }}>Date</span>
                <input id="cal-date" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }} />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.faint }}>Note (optional)</span>
                <input id="cal-note" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Covers Jul–Dec 2026"
                  className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }} />
              </label>
            </div>
            {formError && <p className="text-[12px] mt-2" style={{ color: '#dc2626' }}>{formError}</p>}
            <div className="mt-3 flex gap-2">
              <Btn type="submit" tone="primary" disabled={saving}>{saving ? 'Saving…' : 'Add it'}</Btn>
              <Btn onClick={() => setAdding(false)}>Cancel</Btn>
            </div>
          </form>
        </div>
      )}

      {isAdmin && showSched && (
        <div className={`${GUTTER} pb-4`}>
          <div className="p-4" style={card}>
            <h2 className="text-[15px] font-bold" style={{ color: C.navy }}>Reporting schedule</h2>
            <p className="text-[12px] mt-0.5 mb-3" style={{ color: C.muted }}>
              What is reported to the banks, how often, and how long before each date someone should be
              warned. One line here puts every occurrence in the calendar. Nothing sends mail yet &mdash;
              the alert dates are recorded so a notifier can read them.
            </p>

            {schedState === 'setup' && (
              <div className="p-3 rounded-lg text-[12.5px] mb-3"
                style={{ background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>
                <b>This needs one step first.</b> Run <code>scripts/sql/reporting_schedules.sql</code> in the
                Supabase SQL editor. Until then the rest of the calendar works as it does now.
              </div>
            )}
            {schedState === 'error' && (
              <p className="text-[12.5px] mb-3" style={{ color: '#b91c1c' }}>The reporting schedule could not be read.</p>
            )}

            {schedState === 'ok' && schedules.length === 0 && (
              <p className="text-[12.5px] mb-3" style={{ color: C.muted }}>
                Nothing is scheduled yet. The first one might be the next SMR.
              </p>
            )}

            {schedState === 'ok' && schedules.length > 0 && (
              <div className="mb-3 overflow-x-auto">
                <table className="w-full text-[12.5px]" style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['Reporting', 'Stream', 'How often', 'First due', 'Warn before', 'Who', ''].map((h) => (
                        <th key={h} className="text-left font-bold py-1.5 pr-3"
                          style={{ color: C.faint, borderBottom: `1px solid ${C.line}`, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {schedules.map((s) => (
                      <tr key={s.id}>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.ink }}>{s.name}</td>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.muted }}>{s.stream}</td>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.muted }}>
                          {FREQ_LABEL[s.frequency] || s.frequency}
                        </td>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.muted, whiteSpace: 'nowrap' }}>
                          {pretty(String(s.first_due).slice(0, 10))}
                        </td>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.muted, whiteSpace: 'nowrap' }}>
                          {s.alert_days === 0 ? 'on the day' : s.alert_days + ' days'}
                        </td>
                        <td className="py-1.5 pr-3" style={{ borderBottom: `1px solid ${C.line2}`, color: C.muted }}>
                          {s.recipients || <span style={{ color: C.faint }}>nobody yet</span>}
                        </td>
                        <td className="py-1.5" style={{ borderBottom: `1px solid ${C.line2}` }}>
                          <button type="button" onClick={() => removeSchedule(s.id)}
                            className="text-[11px] px-2 py-1 rounded border"
                            style={{ borderColor: '#fecaca', color: '#dc2626', background: '#fff' }}>Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {schedState !== 'setup' && (
              <form onSubmit={saveSchedule} className="pt-3" style={{ borderTop: `1px solid ${C.line2}` }}>
                <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                  <Field label="Reporting">
                    <input id="sch-name" value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })}
                      placeholder="SMR to lenders" className="w-full px-3 py-2 text-[13px] rounded-md border"
                      style={{ borderColor: C.ctrl, background: '#fff' }} />
                  </Field>
                  <Field label="Stream">
                    <select id="sch-stream" value={sForm.stream} onChange={(e) => setSForm({ ...sForm, stream: e.target.value })}
                      className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }}>
                      {STREAMS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </Field>
                  <Field label="How often">
                    <select id="sch-freq" value={sForm.frequency} onChange={(e) => setSForm({ ...sForm, frequency: e.target.value })}
                      className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }}>
                      {FREQ.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </Field>
                  <Field label="First due">
                    <input id="sch-first" type="date" value={sForm.first_due}
                      onChange={(e) => setSForm({ ...sForm, first_due: e.target.value })}
                      className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }} />
                  </Field>
                  <Field label="Warn how many days before">
                    <input id="sch-alert" type="number" min="0" max="365" value={sForm.alert_days}
                      onChange={(e) => setSForm({ ...sForm, alert_days: e.target.value })}
                      className="w-full px-3 py-2 text-[13px] rounded-md border" style={{ borderColor: C.ctrl, background: '#fff' }} />
                  </Field>
                  <Field label="Warn who (optional)">
                    <input id="sch-who" value={sForm.recipients}
                      onChange={(e) => setSForm({ ...sForm, recipients: e.target.value })}
                      placeholder="name@skykapital.com" className="w-full px-3 py-2 text-[13px] rounded-md border"
                      style={{ borderColor: C.ctrl, background: '#fff' }} />
                  </Field>
                </div>
                {sError && <p className="text-[12px] mt-2" style={{ color: '#dc2626' }}>{sError}</p>}
                <div className="mt-3">
                  <Btn type="submit" tone="primary" disabled={sSaving}>{sSaving ? 'Saving…' : 'Add to the schedule'}</Btn>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <div className={`${GUTTER} pb-4 flex flex-wrap items-center gap-2`}>
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: C.faint }}>Showing</span>
        {feed && feed.totals.overdue > 0 && (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full"
            style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}
            title="Dates already passed that are not marked done. They are still in the month, and in each register.">
            {feed.totals.overdue} past their date
          </span>
        )}
        <button type="button" onClick={() => setKind('')}
          className="px-2.5 py-1 rounded-full text-[11px] font-bold border"
          style={kind === '' ? { background: C.navy, color: '#fff', borderColor: C.navy } : { background: '#fff', color: C.navy, borderColor: C.ctrl }}>
          Everything
        </button>
        {Object.entries(KINDS).map(([k, v]) => {
          const n = (feed?.events || []).filter((e) => e.source === k).length;
          if (!n) return null;
          return (
            <button key={k} type="button" onClick={() => setKind(kind === k ? '' : k)}
              className="px-2.5 py-1 rounded-full text-[11px] font-bold border"
              style={kind === k ? { background: C.navy, color: '#fff', borderColor: C.navy } : { background: '#fff', color: C.navy, borderColor: C.ctrl }}>
              {v.label} · {n}
            </button>
          );
        })}
      </div>

      <div className={`${GUTTER} pb-6 grid gap-4`} style={{ gridTemplateColumns: 'minmax(0, 2.6fr) minmax(0, 1fr)' }}>
        <div style={card} className="p-4 min-w-0">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <h2 className="text-[17px] font-bold" style={{ color: C.navy }}>{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <NavBtn onClick={() => step(-1)} label="Previous month">{'\u2039'}</NavBtn>
              <button type="button" onClick={() => setCursor(new Date())}
                className="px-3 h-8 text-[12px] font-medium rounded-md border"
                style={{ borderColor: C.ctrl, color: C.navy, background: '#fff' }}>Today</button>
              <NavBtn onClick={() => step(1)} label="Next month">{'\u203a'}</NavBtn>
            </div>
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
            {DOW.map((d) => (
              <div key={d} className="text-[10px] font-bold uppercase tracking-wider pb-1 text-center" style={{ color: C.faint }}>{d}</div>
            ))}
            {grid.map((cell) => {
              const list = byDate.get(cell.date) || [];
              const isToday = cell.date === today;
              const isPicked = cell.date === picked;
              const weekend = (new Date(cell.date + 'T00:00:00Z').getUTCDay() + 6) % 7 >= 5;
              return (
                <button key={cell.date} type="button"
                  onClick={() => setPicked(isPicked ? '' : cell.date)}
                  className="text-left rounded-lg border p-1.5 min-h-[92px] flex flex-col gap-1 transition-colors"
                  style={{
                    background: isPicked ? '#eef2ff' : !cell.inMonth ? C.sand : weekend ? '#fcfaf4' : '#fff',
                    borderColor: isPicked ? C.navy : isToday ? C.navy : C.line,
                    borderWidth: isPicked || isToday ? 2 : 1,
                    opacity: cell.inMonth ? 1 : 0.5,
                  }}>
                  <span className="flex items-center justify-between">
                    <span className="text-[11.5px] font-bold" style={{ color: isToday ? C.navy : C.muted }}>
                      {Number(cell.date.slice(8, 10))}
                    </span>
                    {isToday && <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: C.navy }}>today</span>}
                  </span>
                  {list.slice(0, 3).map((e) => (
                    <span key={e.id} className="block truncate rounded px-1 py-0.5 text-[10px] font-medium"
                      style={{
                        background: DOT[e.source] ? DOT[e.source].bg : '#eef2ff',
                        color: DOT[e.source] ? DOT[e.source].fg : C.navy,
                        textDecoration: e.done ? 'line-through' : 'none',
                      }}
                      title={e.title}>
                      {e.title}
                    </span>
                  ))}
                  {list.length > 3 && (
                    <span className="text-[10px] font-bold" style={{ color: C.faint }}>
                      +{list.length - 3} more
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 flex flex-col gap-4">
          <div style={card} className="p-4">
            <h2 className="text-[15px] font-bold mb-1" style={{ color: C.navy }}>
              {picked ? pretty(picked) : 'Coming up'}
            </h2>
            {picked && (
              <button type="button" onClick={() => setPicked('')}
                className="text-[11px] mb-1" style={{ color: C.muted, textDecoration: 'underline' }}>
                back to what is coming up
              </button>
            )}
            {state === 'loading' && <p className="text-[12px]" style={{ color: C.muted }}>Reading the registers…</p>}
            {picked
              ? ((byDate.get(picked) || []).length === 0
                ? <p className="text-[12px]" style={{ color: C.muted }}>Nothing is due on this day.</p>
                : (byDate.get(picked) || []).map((e) => (
                  <Row key={e.id} e={e} isAdmin={isAdmin} onRemove={remove} onToggle={toggleDone} />
                )))
              : (
                <>
                  {state === 'ok' && upcoming.length === 0 && (
                    <p className="text-[12px]" style={{ color: C.muted }}>
                      Nothing is due from today onwards. Every dated commitment the platform holds is already
                      in the past, so the reporting dates to the banks have to be entered here.
                    </p>
                  )}
                  {upcoming.map((e) => <Row key={e.id} e={e} isAdmin={isAdmin} onRemove={remove} onToggle={toggleDone} showDate />)}
                </>
              )}
          </div>
        </div>
      </div>

      {dataRoomNote && (
        <div className={`${GUTTER} pb-8`}>
          <p className="text-[11px]" style={{ color: C.faint }}>
            Data-room dates: {dataRoomNote.note}
            {dataRoomNote.unreadable_dates ? ` ${dataRoomNote.unreadable_dates} could not be read and are not shown.` : ''}
          </p>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.faint }}>{label}</span>
      {children}
    </label>
  );
}

function NavBtn({ onClick, children, label }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="w-8 h-8 text-[15px] leading-none rounded-md border flex items-center justify-center"
      style={{ borderColor: C.ctrl, color: C.navy, background: '#fff' }}>
      {children}
    </button>
  );
}

function Row({ e, isAdmin, onRemove, onToggle, showDate }) {
  // Named 'meta', not 'kind': the component above has a filter state called
  // kind, and two different things with one name is how a scan for the bug that
  // blanked this app once stops being trusted.
  const meta = KINDS[e.source] || { label: e.source_label, tone: 'navy' };
  return (
    <div className="py-2 flex items-start gap-2" style={{ borderTop: `1px solid ${C.line2}` }}>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium leading-snug" style={{ color: C.ink, textDecoration: e.done ? 'line-through' : 'none' }}>
          {e.title}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          {showDate && <span className="text-[11px] font-bold" style={{ color: e.overdue ? '#b91c1c' : C.muted }}>{pretty(e.date)}</span>}
          <Pill tone={meta.tone}>{meta.label}</Pill>
          {e.overdue && <Pill tone="red">Past due</Pill>}
          {e.done && <Pill tone="green">Done</Pill>}
          {e.date_inferred && (
            <span className="text-[10px]" style={{ color: C.faint }} title={`Written as "${e.date_as_written}" in a free-text field`}>
              date read from text
            </span>
          )}
          {e.project && <span className="text-[10.5px]" style={{ color: C.faint }}>{e.project}</span>}
        </div>
        {e.alert_date && (
          <p className="text-[11px] mt-1" style={{ color: C.faint }}>
            {e.alert_days === 0 ? 'Alert on the day' : `Alert ${e.alert_days} days before, on ${pretty(e.alert_date)}`}
            {e.recipients ? ` · ${e.recipients}` : ' · nobody set to receive it yet'}
          </p>
        )}
        {e.unknown && (
          <p className="text-[11px] mt-1" style={{ color: C.faint }}>
            Already past. Whether it was delivered is not recorded anywhere, so it is not counted as late.
          </p>
        )}
        {e.notes && <p className="text-[11px] mt-1" style={{ color: C.muted }}>{e.notes}</p>}
      </div>
      {isAdmin && e.entry_id && (
        <div className="flex gap-1 flex-shrink-0">
          <button type="button" onClick={() => onToggle(e)} className="text-[11px] px-2 py-1 rounded border"
            style={{ borderColor: C.ctrl, color: C.navy, background: '#fff' }}>
            {e.done ? 'Reopen' : 'Done'}
          </button>
          <button type="button" onClick={() => onRemove(e.entry_id)} className="text-[11px] px-2 py-1 rounded border"
            style={{ borderColor: '#fecaca', color: '#dc2626', background: '#fff' }}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
