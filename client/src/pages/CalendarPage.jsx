import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api';
import { Btn, C, ICON } from '../components/ui';

// ---------------------------------------------------------------------------
// The Skykapital Calendar: the reporting cycle to the banks.
//
// It starts empty on purpose. The platform holds hundreds of dated rows --
// grievance deadlines, lender obligations, data-room deliveries -- but those
// belong to their own registers and the calendar only borrows them. Drawn by
// default they buried the thing this page is for, so they are off, behind one
// switch. Nothing was deleted to achieve that: the rows are where they always
// were, and the switch decides whether they are shown.
//
// What the calendar owns is the reporting schedule: what is due, how often, and
// how many days before each date someone should be warned.
// ---------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// A stream is the facility agreement a report belongs to, because that is what
// sets the dates: each agreement has its own signature date and its own cycle
// counted from it. The report type goes in the name.
const STREAMS = ['LCCH 1', 'LCCH 2', 'LCCH 3', 'LCCH 4', 'SBS 2', 'Sokode-Benin', 'General'];

const FREQ = [
  ['quarterly', 'Quarterly'],
  ['monthly', 'Monthly'],
  ['semiannual', 'Twice a year'],
  ['annual', 'Once a year'],
  ['weekly', 'Weekly'],
  ['one_off', 'Once only'],
];
const FREQ_LABEL = Object.fromEntries(FREQ);

// One accent per kind, light enough to sit several to a day without the month
// turning into a colour chart.
const KIND = {
  reporting: { label: 'Reporting', bg: '#eff6ff', fg: '#1d4ed8', dot: '#2563eb' },
  entry: { label: 'One-off', bg: '#e5dcbf', fg: '#1E1C10', dot: '#74777C' },
  obligation: { label: 'Obligation', bg: '#eff6ff', fg: '#1d4ed8', dot: '#2563eb' },
  register: { label: 'Register', bg: '#eff6ff', fg: '#1d4ed8', dot: '#2563eb' },
  grievance: { label: 'Grievance', bg: '#fffbeb', fg: '#d97706', dot: '#f59e0b' },
  followup: { label: 'Follow-up', bg: '#fffbeb', fg: '#d97706', dot: '#f59e0b' },
  deliverable: { label: 'Data room', bg: '#ecfdf5', fg: '#10b981', dot: '#10b981' },
};
const kindOf = (e) => KIND[e.source] || KIND.entry;

// One colour per stream, so a month reads by facility at a glance. Assigned by
// the sorted order of the streams actually present, not by a hash: a hash gives
// two sections the same colour as soon as it collides, which is exactly the
// case the colour exists to tell apart.
const PALETTE = [
  { bg: '#eff6ff', fg: '#1d4ed8', dot: '#2563eb' },
  { bg: '#ecfdf5', fg: '#10b981', dot: '#10b981' },
  { bg: '#fffbeb', fg: '#d97706', dot: '#f59e0b' },
  { bg: '#fee2e2', fg: '#dc2626', dot: '#ef4444' },
  { bg: '#bfdbfe', fg: '#1d4ed8', dot: '#1d4ed8' },
  { bg: '#a7f3d0', fg: '#10b981', dot: '#10b981' },
  { bg: '#fde68a', fg: '#d97706', dot: '#d97706' },
  { bg: '#e5dcbf', fg: '#1E1C10', dot: '#152238' },
];

const isoOf = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  .toISOString().slice(0, 10);

const pretty = (s) => {
  if (!s) return '—';
  const [y, m, d] = s.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1].slice(0, 3) + ' ' + y;
};

export default function CalendarPage({ user }) {
  const [feed, setFeed] = useState(null);
  const [state, setState] = useState('loading');
  const [withRegisters, setWithRegisters] = useState(false);
  const [view, setView] = useState('year');
  const [cursor, setCursor] = useState(() => new Date());
  const [picked, setPicked] = useState('');

  const [schedules, setSchedules] = useState([]);
  const [schedState, setSchedState] = useState('loading');
  const [panel, setPanel] = useState('');            // '' | 'schedule' | 'oneoff'
  const [sForm, setSForm] = useState({
    name: '', stream: 'SMR', frequency: 'quarterly', first_due: '', alert_days: 21, recipients: '',
  });
  const [oForm, setOForm] = useState({ project: 'Lender reporting', deliverable: '', deadline: '', notes: '' });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const isAdmin = user?.role === 'admin';

  const load = useCallback((regs) => {
    setState('loading');
    api.get('/calendar' + (regs ? '?include=registers' : ''))
      .then((r) => { setFeed(r.data); setState('ok'); })
      .catch(() => setState('error'));
  }, []);
  useEffect(() => { load(withRegisters); }, [load, withRegisters]);

  const loadSchedules = useCallback(() => {
    setSchedState('loading');
    api.get('/calendar/schedules')
      .then((r) => { setSchedules(r.data || []); setSchedState('ok'); })
      .catch((e) => setSchedState(e.response?.data?.setup_required ? 'setup' : 'error'));
  }, []);
  useEffect(loadSchedules, [loadSchedules]);

  const events = feed?.events || [];
  const today = feed?.today || isoOf(new Date());

  // Streams in sorted order, each given the next colour. Stable for a given
  // set of streams, and recomputed when one is added.
  const streamColour = useMemo(() => {
    const names = [...new Set(events.map((e) => e.project).filter(Boolean))].sort();
    const m = new Map();
    names.forEach((n, i) => m.set(n, PALETTE[i % PALETTE.length]));
    return m;
  }, [events]);
  const colourOf = useCallback(
    (e) => (e.project && streamColour.get(e.project)) || kindOf(e),
    [streamColour],
  );

  const byDate = useMemo(() => {
    const m = new Map();
    events.forEach((e) => {
      if (!m.has(e.date)) m.set(e.date, []);
      m.get(e.date).push(e);
    });
    return m;
  }, [events]);

  const upcoming = useMemo(
    () => events.filter((e) => !e.done && e.date >= today).slice(0, 30),
    [events, today],
  );

  const grid = useMemo(() => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(y, m, 1 - lead + i);
      cells.push({ date: isoOf(d), day: d.getDate(), inMonth: d.getMonth() === m });
    }
    while (cells.length > 35 && cells.slice(35).every((c) => !c.inMonth)) cells.length = 35;
    return cells;
  }, [cursor]);

  const monthLabel = MONTHS[cursor.getMonth()] + ' ' + cursor.getFullYear();
  const step = (n) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));

  async function saveSchedule(e) {
    e.preventDefault();
    if (!sForm.name.trim()) { setErr('Give the reporting a name.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sForm.first_due)) { setErr('Choose the first date it is due.'); return; }
    setSaving(true); setErr('');
    try {
      await api.post('/calendar/schedules', sForm);
      setSForm({ ...sForm, name: '', first_due: '' });
      loadSchedules(); load(withRegisters);
    } catch (e2) {
      setErr(e2.response?.data?.detail || e2.response?.data?.error || 'Could not save that schedule.');
    } finally { setSaving(false); }
  }

  async function saveOneOff(e) {
    e.preventDefault();
    if (!oForm.deliverable.trim()) { setErr('Give the date a name.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(oForm.deadline)) { setErr('Choose a date.'); return; }
    setSaving(true); setErr('');
    try {
      await api.post('/calendar', oForm);
      setOForm({ ...oForm, deliverable: '', deadline: '' });
      setPanel(''); load(withRegisters);
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Could not save that date.');
    } finally { setSaving(false); }
  }

  async function removeSchedule(id) {
    if (!window.confirm('Remove this reporting schedule? Its dates leave the calendar.')) return;
    try { await api.delete('/calendar/schedules/' + id); loadSchedules(); load(withRegisters); }
    catch { window.alert('Could not remove that schedule.'); }
  }

  async function removeEntry(id) {
    if (!window.confirm('Remove this date?')) return;
    try { await api.delete('/calendar/' + id); load(withRegisters); }
    catch { window.alert('Could not remove that date.'); }
  }

  const G = 'px-4 sm:px-6 lg:px-8';
  const card = {
    background: C.white,
    border: `1px solid ${C.line}`,
    borderRadius: 12,
    boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.06)',
  };
  const nothingAtAll = state === 'ok' && events.length === 0;
  const dayList = picked ? (byDate.get(picked) || []) : [];

  return (
    <div className="min-h-screen pb-10" style={{ background: C.page }}>

      {/* ---- header ---- */}
      <div className={`${G} pt-7 pb-5 flex flex-wrap items-end justify-between gap-4`}>
        <div className="min-w-0">
          <h1 className="font-semibold text-[22px] leading-tight tracking-[-0.02em]" style={{ color: C.ink }}>
            Skykapital Calendar
          </h1>
          <p className="text-[13px] mt-1.5" style={{ color: C.muted }}>
            What is reported to the banks, and when
          </p>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2.5">
            <Btn icon={ICON.plus}
              onClick={() => { setPanel(panel === 'oneoff' ? '' : 'oneoff'); setErr(''); }}>
              One-off date
            </Btn>
            <Btn tone="primary" icon={ICON.clock}
              onClick={() => { setPanel(panel === 'schedule' ? '' : 'schedule'); setErr(''); }}>
              Reporting schedule
            </Btn>
          </div>
        )}
      </div>

      {state === 'error' && (
        <div className={`${G} pb-5`}>
          <Banner tone="bad">The calendar could not be read. Nothing is shown rather than part of it.</Banner>
        </div>
      )}

      {/* ---- the forms ---- */}
      {isAdmin && panel === 'schedule' && (
        <div className={`${G} pb-5`}>
          <div className="p-6" style={card}>
            <h2 className="text-[19px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>Reporting schedule</h2>
            <p className="text-[12.5px] mt-1.5 mb-5 max-w-[62ch]" style={{ color: C.muted }}>
              One line puts every occurrence in the calendar. Nothing sends mail yet — the alert dates are
              recorded so a notifier can read them.
            </p>

            {schedState === 'setup' && (
              <Banner tone="warn" className="mb-5">
                <b>One step first.</b> Run <code className="px-1.5 py-0.5 rounded-md ring-1 ring-inset ring-[#fde68a]" style={{ background: '#fffbeb' }}>
                scripts/sql/reporting_schedules.sql</code> in the Supabase SQL editor. The calendar works
                as it does now until then.
              </Banner>
            )}
            {schedState === 'error' && <Banner tone="bad" className="mb-5">The schedule could not be read.</Banner>}

            {schedState === 'ok' && schedules.length > 0 && (
              <div className="mb-5 overflow-x-auto rounded-lg border border-[#ebdcc0]">
                <table className="w-full text-[13px]" style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['Reporting', 'Stream', 'How often', 'First due', 'Warn before', 'Who', ''].map((h) => (
                        <th key={h} className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em]"
                          style={{ color: C.muted, background: C.head, borderBottom: '1px solid #ebdcc0', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {schedules.map((s) => (
                      <tr key={s.id} className="transition hover:bg-[#efe8d5]">
                        <Td bold>{s.name}</Td>
                        <Td>{s.stream}</Td>
                        <Td>{FREQ_LABEL[s.frequency] || s.frequency}</Td>
                        <Td nowrap>{pretty(String(s.first_due).slice(0, 10))}</Td>
                        <Td nowrap>{s.alert_days === 0 ? 'on the day' : s.alert_days + ' days'}</Td>
                        <Td>{s.recipients || <span style={{ color: C.faint }}>nobody yet</span>}</Td>
                        <Td>
                          <button type="button" onClick={() => removeSchedule(s.id)}
                            className="rounded-md border border-[#fecaca] bg-white px-2 py-1 text-[11px] font-semibold text-[#dc2626] shadow-sm transition hover:bg-[#fee2e2]">Remove</button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {schedState !== 'setup' && (
              <form onSubmit={saveSchedule}
                className={schedules.length ? 'pt-5' : ''}
                style={schedules.length ? { borderTop: `1px solid ${C.line2}` } : undefined}>
                <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))' }}>
                  <Field label="Reporting">
                    <In id="s-name" value={sForm.name} onChange={(v) => setSForm({ ...sForm, name: v })}
                      placeholder="SMR to lenders" />
                  </Field>
                  <Field label="Stream">
                    <Sel id="s-stream" value={sForm.stream} onChange={(v) => setSForm({ ...sForm, stream: v })}
                      options={STREAMS.map((s) => [s, s])} />
                  </Field>
                  <Field label="How often">
                    <Sel id="s-freq" value={sForm.frequency} onChange={(v) => setSForm({ ...sForm, frequency: v })}
                      options={FREQ} />
                  </Field>
                  <Field label="First due">
                    <In id="s-first" type="date" value={sForm.first_due} onChange={(v) => setSForm({ ...sForm, first_due: v })} />
                  </Field>
                  <Field label="Warn how many days before">
                    <In id="s-alert" type="number" value={sForm.alert_days} onChange={(v) => setSForm({ ...sForm, alert_days: v })} />
                  </Field>
                  <Field label="Warn who (optional)">
                    <In id="s-who" value={sForm.recipients} onChange={(v) => setSForm({ ...sForm, recipients: v })}
                      placeholder="name@skykapital.com" />
                  </Field>
                </div>
                {err && <p className="text-[12px] mt-3 font-medium" style={{ color: '#dc2626' }}>{err}</p>}
                <div className="mt-5">
                  <Btn type="submit" tone="primary" disabled={saving}>{saving ? 'Saving…' : 'Add to the schedule'}</Btn>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {isAdmin && panel === 'oneoff' && (
        <div className={`${G} pb-5`}>
          <form onSubmit={saveOneOff} className="p-6" style={card}>
            <h2 className="text-[19px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>A one-off date</h2>
            <p className="text-[12.5px] mt-1.5 mb-5" style={{ color: C.muted }}>
              Something due once, that no schedule produces.
            </p>
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
              <Field label="Stream">
                <Sel id="o-stream" value={oForm.project} onChange={(v) => setOForm({ ...oForm, project: v })}
                  options={STREAMS.map((s) => [s, s])} />
              </Field>
              <Field label="What is due">
                <In id="o-what" value={oForm.deliverable} onChange={(v) => setOForm({ ...oForm, deliverable: v })}
                  placeholder="Lender site visit" />
              </Field>
              <Field label="Date">
                <In id="o-date" type="date" value={oForm.deadline} onChange={(v) => setOForm({ ...oForm, deadline: v })} />
              </Field>
              <Field label="Note (optional)">
                <In id="o-note" value={oForm.notes} onChange={(v) => setOForm({ ...oForm, notes: v })} />
              </Field>
            </div>
            {err && <p className="text-[12px] mt-3 font-medium" style={{ color: '#dc2626' }}>{err}</p>}
            <div className="mt-5 flex gap-2.5">
              <Btn type="submit" tone="primary" disabled={saving}>{saving ? 'Saving…' : 'Add it'}</Btn>
              <Btn onClick={() => setPanel('')}>Cancel</Btn>
            </div>
          </form>
        </div>
      )}

      {/* ---- month + side ---- */}
      <div className={`${G} grid gap-5`} style={{ gridTemplateColumns: 'minmax(0, 2.7fr) minmax(0, 1fr)' }}>
        <section className="p-6 min-w-0" style={card}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
            <h2 className="text-[19px] font-semibold tracking-[-0.01em] tabular-nums" style={{ color: C.ink }}>
              {view === 'year' ? cursor.getFullYear() : monthLabel}
            </h2>
            <div className="flex items-center gap-3">
              <div className="flex rounded-lg border overflow-hidden shadow-sm" style={{ borderColor: C.ctrl }}>
                {[['year', 'Year'], ['month', 'Month']].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => { setView(v); setPicked(''); }}
                    className="px-3.5 h-8 text-[12px] font-semibold transition"
                    style={v === view
                      ? { background: C.navy, color: '#fff' }
                      : { background: '#fff', color: C.muted }}>{l}</button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <Step onClick={() => step(view === 'year' ? -12 : -1)}
                  label={view === 'year' ? 'Previous year' : 'Previous month'}>‹</Step>
                <button type="button" onClick={() => { setCursor(new Date()); setPicked(''); }}
                  className="px-3.5 h-8 text-[12px] font-semibold rounded-lg border border-[#d9ccb2] bg-white text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Today</button>
                <Step onClick={() => step(view === 'year' ? 12 : 1)}
                  label={view === 'year' ? 'Next year' : 'Next month'}>›</Step>
              </div>
            </div>
          </div>

          {view === 'year' && (
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              {MONTHS.map((label, mi) => {
                const ym = cursor.getFullYear() + '-' + String(mi + 1).padStart(2, '0');
                const inMonth = events.filter((e) => e.date.slice(0, 7) === ym);
                return (
                  <button key={label} type="button"
                    onClick={() => { setCursor(new Date(cursor.getFullYear(), mi, 1)); setView('month'); setPicked(''); }}
                    className="text-left rounded-xl border bg-white p-3.5 transition hover:bg-[#efe8d5]"
                    style={{
                      borderColor: inMonth.length ? C.ctrl : C.line,
                      opacity: inMonth.length ? 1 : 0.72,
                    }}>
                    <span className="flex items-baseline justify-between mb-2.5">
                      <span className="text-[13px] font-semibold" style={{ color: C.ink }}>{label}</span>
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: inMonth.length ? C.navy : C.faint }}>
                        {inMonth.length || ''}
                      </span>
                    </span>
                    <MiniMonth year={cursor.getFullYear()} month={mi} events={inMonth}
                      today={today} colourOf={colourOf} />
                  </button>
                );
              })}
            </div>
          )}

          {view === 'month' && (<>

          <div className="grid mb-2" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
            {DOW.map((d) => (
              <div key={d} className="text-[11px] font-medium uppercase tracking-[0.08em] text-center pb-2"
                style={{ color: C.faint }}>{d}</div>
            ))}
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
            {grid.map((cell) => {
              const list = byDate.get(cell.date) || [];
              const isToday = cell.date === today;
              const isPicked = cell.date === picked;
              return (
                <button key={cell.date} type="button"
                  onClick={() => setPicked(isPicked ? '' : cell.date)}
                  className="text-left rounded-xl border bg-white p-2 min-h-[96px] flex flex-col gap-1.5 transition hover:bg-[#efe8d5]"
                  style={{
                    background: isPicked ? C.sand : undefined,
                    borderColor: isPicked || isToday ? C.navy : C.line2,
                    borderWidth: isPicked ? 2 : 1,
                    boxShadow: isToday && !isPicked ? `0 0 0 1px ${C.navy}` : undefined,
                    opacity: cell.inMonth ? 1 : 0.38,
                  }}>
                  <span className="flex items-center justify-between">
                    {isToday ? (
                      <span className="w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px] font-semibold tabular-nums"
                        style={{ background: C.navy, color: '#fff' }}>{cell.day}</span>
                    ) : (
                      <span className="text-[12px] font-medium tabular-nums" style={{ color: C.muted }}>{cell.day}</span>
                    )}
                  </span>
                  {list.slice(0, 3).map((e) => {
                    const k = colourOf(e);
                    return (
                      <span key={e.id} title={e.title}
                        className="block truncate rounded-md px-2 py-[3px] text-[10.5px] font-medium"
                        style={{ background: k.bg, color: k.fg, textDecoration: e.done ? 'line-through' : 'none' }}>
                        {e.title}
                      </span>
                    );
                  })}
                  {list.length > 3 && (
                    <span className="text-[10.5px] font-semibold pl-1 tabular-nums" style={{ color: C.muted }}>
                      +{list.length - 3} more
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          </>)}

          {/* the switch for the borrowed registers */}
          <label className="flex items-start gap-2.5 mt-5 pt-5 cursor-pointer"
            style={{ borderTop: `1px solid ${C.line2}` }}>
            <input id="cal-regs" type="checkbox" checked={withRegisters} className="mt-0.5 accent-[#152238]"
              onChange={(e) => { setWithRegisters(e.target.checked); setPicked(''); }} />
            <span className="text-[12px] leading-relaxed" style={{ color: C.muted }}>
              Also show the deadlines that live in the other registers — grievances, lender obligations,
              the data room. They are off so this stays the reporting calendar; nothing was deleted to
              make it so.
            </span>
          </label>
        </section>

        <aside className="min-w-0 flex flex-col gap-5">
          <div className="p-6" style={card}>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] tabular-nums" style={{ color: C.ink }}>
                {picked ? pretty(picked) : 'Coming up'}
              </h2>
              {picked && (
                <button type="button" onClick={() => setPicked('')}
                  className="text-[11px] font-medium underline underline-offset-2 text-[#74777C] transition hover:text-[#1E1C10]">clear</button>
              )}
            </div>

            {state === 'loading' && <p className="text-[12.5px]" style={{ color: C.muted }}>Reading…</p>}

            {picked && dayList.length === 0 && (
              <p className="text-[12.5px]" style={{ color: C.muted }}>Nothing on this day.</p>
            )}
            {picked && dayList.map((e) => (
              <Item key={e.id} e={e} isAdmin={isAdmin} onRemove={removeEntry} colour={colourOf(e)} />
            ))}

            {!picked && nothingAtAll && (
              <div>
                <p className="text-[12.5px] leading-relaxed" style={{ color: C.muted }}>
                  The calendar is empty. It fills from the reporting schedule — what is due, how often,
                  and how long before each date someone should be warned.
                </p>
                {isAdmin && (
                  <div className="mt-4">
                    <Btn tone="primary" icon={ICON.clock} onClick={() => setPanel('schedule')}>
                      Set the first one
                    </Btn>
                  </div>
                )}
              </div>
            )}

            {!picked && !nothingAtAll && upcoming.length === 0 && state === 'ok' && (
              <p className="text-[12.5px]" style={{ color: C.muted }}>Nothing from today onwards.</p>
            )}
            {!picked && upcoming.map((e) => (
              <Item key={e.id} e={e} isAdmin={isAdmin} onRemove={removeEntry} showDate colour={colourOf(e)} />
            ))}
          </div>

          {events.length > 0 && (
            <div className="p-4" style={card}>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2.5" style={{ color: C.muted }}>In the calendar</h2>
              {[...streamColour.keys()].map((name) => {
                const n = events.filter((e) => e.project === name).length;
                return (
                  <div key={name} className="flex items-center justify-between py-1.5 text-[12.5px]">
                    <span className="flex items-center gap-2 min-w-0" style={{ color: C.muted }}>
                      <span className="w-2 h-2 rounded-full flex-none"
                        style={{ background: streamColour.get(name).dot }} />
                      <span className="truncate">{name}</span>
                    </span>
                    <span className="font-semibold flex-none tabular-nums" style={{ color: C.ink }}>{n}</span>
                  </div>
                );
              })}
              {events.some((e) => !e.project) && (
                <div className="flex items-center justify-between py-1.5 text-[12.5px]">
                  <span className="flex items-center gap-2" style={{ color: C.muted }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: KIND.entry.dot }} />
                    Other
                  </span>
                  <span className="font-semibold tabular-nums" style={{ color: C.ink }}>
                    {events.filter((e) => !e.project).length}
                  </span>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- pieces -- */

function Banner({ tone, children, className = '' }) {
  const t = tone === 'bad'
    ? { background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca' }
    : { background: '#fffbeb', color: '#d97706', border: '1px solid #fde68a' };
  return <div className={`px-4 py-3.5 rounded-xl text-[12.5px] ${className}`} style={t}>{children}</div>;
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5" style={{ color: C.faint }}>
        {label}
      </span>
      {children}
    </label>
  );
}

function In({ id, value, onChange, placeholder, type = 'text' }) {
  return (
    <input id={id} type={type} value={value} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] tabular-nums shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
  );
}

function Sel({ id, value, onChange, options }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function Td({ children, bold, nowrap }) {
  return (
    <td className="px-4 py-3 text-[13px] tabular-nums" style={{
      borderTop: `1px solid ${C.line2}`,
      color: bold ? C.ink : C.muted,
      fontWeight: bold ? 500 : 400,
      whiteSpace: nowrap ? 'nowrap' : 'normal',
    }}>{children}</td>
  );
}

// A month at a glance: the days that carry something, in their stream colour.
// Days with nothing are left blank rather than drawn as empty boxes, so the
// shape of the year is the reporting, not the grid.
function MiniMonth({ year, month, events, today, colourOf }) {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const byDay = new Map();
  events.forEach((e) => {
    const d = Number(e.date.slice(8, 10));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  });
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let d = 1; d <= days; d += 1) cells.push(d);

  return (
    <span className="grid" style={{ gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
      {cells.map((d, i) => {
        if (d === null) return <span key={'x' + i} />;
        const list = byDay.get(d) || [];
        const iso = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const isToday = iso === today;
        const c = list.length ? colourOf(list[0]) : null;
        return (
          <span key={d} title={list.length ? list.map((e) => e.title).join(', ') : undefined}
            className="h-[15px] rounded-[4px] flex items-center justify-center text-[8.5px] font-semibold tabular-nums"
            style={{
              background: c ? c.bg : 'transparent',
              color: c ? c.fg : (isToday ? '#fff' : C.faint),
              boxShadow: isToday && c ? `0 0 0 1px ${C.navy}` : undefined,
              outline: isToday && !c ? 'none' : undefined,
              ...(isToday && !c ? { background: '#152238', borderRadius: 999 } : {}),
            }}>
            {d}
          </span>
        );
      })}
    </span>
  );
}

function Step({ onClick, children, label }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="w-8 h-8 text-[16px] leading-none rounded-lg border border-[#d9ccb2] bg-white text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] flex items-center justify-center">{children}</button>
  );
}

function Item({ e, isAdmin, onRemove, showDate, colour }) {
  const k = colour || kindOf(e);
  return (
    <div className="py-3 flex items-start gap-2.5" style={{ borderTop: `1px solid ${C.line2}` }}>
      <span className="w-1.5 h-1.5 rounded-full mt-[7px] flex-none" style={{ background: k.dot }} />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium leading-snug" style={{ color: C.ink }}>{e.title}</p>
        <p className="text-[11px] mt-1 tabular-nums" style={{ color: C.muted }}>
          {showDate ? pretty(e.date) + ' · ' : ''}{k.label}
          {e.project ? ' · ' + e.project : ''}
        </p>
        {e.alert_date && (
          <p className="text-[11px] mt-1 tabular-nums" style={{ color: C.faint }}>
            {e.alert_days === 0 ? 'Alert on the day' : `Alert ${e.alert_days} days before, ${pretty(e.alert_date)}`}
            {e.recipients ? ' · ' + e.recipients : ' · nobody set to receive it yet'}
          </p>
        )}
        {e.unknown && (
          <p className="text-[11px] mt-1" style={{ color: C.faint }}>
            Already past. Whether it was delivered is not recorded, so it is not counted as late.
          </p>
        )}
        {e.notes && <p className="text-[11px] mt-1" style={{ color: C.muted }}>{e.notes}</p>}
      </div>
      {isAdmin && e.entry_id && (
        <button type="button" onClick={() => onRemove(e.entry_id)}
          className="flex-none rounded-md border border-[#fecaca] bg-white px-2 py-1 text-[11px] font-semibold text-[#dc2626] shadow-sm transition hover:bg-[#fee2e2]">Remove</button>
      )}
    </div>
  );
}
