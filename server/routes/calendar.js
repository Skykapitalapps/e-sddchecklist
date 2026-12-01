// ---------------------------------------------------------------------------
// The Skykapital Calendar: every dated commitment the platform already holds,
// in one place.
//
// The workspace has declared a "calendar" module since workspaces were added,
// and nothing ever served it -- the module was switched on and led nowhere.
// There is also an esg_calendar table, created and never written to.
//
// This route does NOT only read that empty table. A calendar whose first screen
// is blank teaches a reader that there is nothing due, which on this platform is
// never true: the obligations, the grievance deadlines and the register
// milestones are all dated already, they are just scattered across four
// registers. So the feed merges them, and esg_calendar carries the entries
// somebody types in by hand on top.
//
// THE RULE THIS FILE IS BUILT AROUND
// A source that fails is NAMED, never dropped. Quietly returning the events of
// three registers out of five produces a calendar that looks complete and has
// holes in it, and a reader cannot tell. Every response carries `sources`, with
// one entry per register saying whether it answered and how many events it
// gave; the page says so out loud when one did not.
// ---------------------------------------------------------------------------
const express = require('express');
const { requireAuth, requireAdmin, requireModule } = require('../auth');
const router = express.Router();

router.use(requireAuth);
router.use(requireModule('calendar'));

const PAGE = 1000;

// Page past PostgREST's silent 1000-row cap. A calendar that stopped at the
// thousandth grievance would simply be missing deadlines, with nothing to show
// that it was.
async function selectAll(db, table, cols) {
  const out = [];
  for (let from = 0; from < 100000; from += PAGE) {
    const { data, error } = await db.from(table).select(cols)
      .order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) return { rows: null, error };
    out.push(...(data || []));
    if ((data || []).length < PAGE) break;
  }
  return { rows: out, error: null };
}

const clean = (v) => (typeof v === 'string' ? v.trim() : v) || null;

// A date column gives ISO. One column here does not: deliverables.delivery_date
// is free text, and every filled row in it holds the string "22/05/26". Sliced
// to ten characters that sorts as "22/05/26" and groups under a month named
// "22/05/2", so the whole data room landed at the end of the calendar under a
// heading that is not a date.
//
// ISO is taken as given. A d/m/y string is READ, but only where the first
// number cannot be a month: 22/05/26 can only be the 22nd of May, while
// 05/06/26 could be either and is not guessed at. Anything else is refused and
// counted, so a value the calendar cannot read is reported rather than dropped
// quietly. A date read this way is flagged: it was typed as text by a person,
// which is not the same kind of fact as a date column.
const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;

function parseDate(v) {
  if (!v) return { date: null, inferred: false };
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { date: s.slice(0, 10), inferred: false };
  const m = DMY.exec(s);
  if (!m) return { date: null, inferred: false };
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a <= 12 || a > 31 || b < 1 || b > 12) return { date: null, inferred: false };
  const yy = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return {
    date: String(yy) + '-' + String(b).padStart(2, '0') + '-' + String(a).padStart(2, '0'),
    inferred: true,
  };
}

const day = (v) => parseDate(v).date;

const SCHEDULES = 'esg_reporting_schedules';

// How far ahead a recurring schedule is drawn. Two years is enough for a
// lender cycle to be planned around and short enough that the calendar does
// not fill with dates nobody has thought about yet.
const HORIZON_MONTHS = 24;

const shift = (isoDate, days) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
};

const STEP = {
  weekly: { days: 7 },
  monthly: { months: 1 },
  quarterly: { months: 3 },
  semiannual: { months: 6 },
  annual: { months: 12 },
};

// Every occurrence of one schedule, from its first date up to the horizon.
//
// The day of the month comes from first_due and is clamped to the length of
// each month, so a report due on the 31st falls on the 30th in a 30-day month
// instead of sliding into the next one.
function occurrences(s, horizon) {
  const first = day(s.first_due);
  if (!first) return [];
  if (s.frequency === 'one_off') return first <= horizon ? [first] : [];
  const step = STEP[s.frequency];
  if (!step) return [];

  const [y0, m0, d0] = first.split('-').map(Number);
  const stop = s.until ? day(s.until) : null;
  const out = [];
  // Bounded: weekly over two years is about 105, and the cap stops a bad
  // first_due from spinning.
  for (let i = 0; i < 600; i += 1) {
    let iso;
    if (step.days) {
      iso = shift(first, step.days * i);
    } else {
      const total = (m0 - 1) + step.months * i;
      const y = y0 + Math.floor(total / 12);
      const m = (total % 12) + 1;
      const lastOfMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const d = Math.min(d0, lastOfMonth);
      iso = String(y) + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
    if (iso > horizon) break;
    if (stop && iso > stop) break;
    out.push(iso);
  }
  return out;
}

router.get('/', async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);

    // The calendar owns its reporting schedules and its one-off entries. Every
    // other dated thing it can show belongs to another register -- the grievance
    // deadlines, the lender obligations, the data room -- and it only borrows
    // them. They are OFF by default: this is the reporting calendar, and a page
    // that opens with 554 borrowed rows is not one.
    //
    // Nothing is deleted to achieve that. The rows stay where they live and the
    // switch below decides whether they are drawn.
    const withRegisters = String(req.query.include || '').indexOf('registers') >= 0;

    // Not read at all when they are not wanted: the page is faster and the
    // other registers are not touched.
    const skipped = { rows: [], error: null, skipped: true };
    const [items, regs, grvs, dels, manual, projects] = await Promise.all([
      withRegisters ? selectAll(req.db, 'esg_checklist_items',
        'id, deadline, status, reference, topic, register_id, project_id, sub_section_id') : skipped,
      withRegisters ? selectAll(req.db, 'esg_registers',
        'id, name, type, reference, due_date, fc_target_date, period_end, archived, status, project_id, sub_section_id') : skipped,
      withRegisters ? selectAll(req.db, 'grievances',
        'id, reference_no, community_name, deadline, next_follow_up_date, status, project_id, sub_section_id') : skipped,
      withRegisters ? selectAll(req.db, 'deliverables',
        'id, title, number, delivery_date, status, section_id') : skipped,
      selectAll(req.db, 'esg_calendar',
        'id, project, sub_section, deliverable, deadline, status, notes, created_by'),
      withRegisters
        ? req.db.from('grv_projects').select('id, name, grv_sub_sections(id, name)')
        : Promise.resolve({ data: [] }),
    ]);

    // The reporting schedules are read separately: the table may not exist yet,
    // and the rest of the calendar must not fail with it.
    const sched = await selectAll(req.db, SCHEDULES,
      'id, name, stream, frequency, first_due, until, alert_days, recipients, active, notes');

    const pName = new Map();
    const sName = new Map();
    (projects.data || []).forEach((p) => {
      pName.set(p.id, p.name);
      (p.grv_sub_sections || []).forEach((s) => sName.set(s.id, s.name));
    });

    const events = [];
    const sources = [];
    const note = (key, label, result, count) => sources.push({
      key,
      label,
      ok: !result.error,
      // Skipped is not the same answer as none. A source nobody asked for must
      // not read as a source that had nothing.
      skipped: !!result.skipped,
      events: result.error || result.skipped ? null : count,
      // The message is for the server log and for an administrator reading the
      // response; the page shows the label and the fact that it failed.
      error: result.error ? result.error.message : null,
    });

    // --- lender obligations ------------------------------------------------
    let n = 0;
    (items.rows || []).forEach((r) => {
      const d = day(r.deadline);
      if (!d) return;
      const done = String(r.status || '').toLowerCase() === 'complete';
      events.push({
        id: 'item-' + r.id,
        source: 'obligation',
        source_label: 'Lender obligation',
        title: clean(r.reference) ? r.reference + ' — ' + (clean(r.topic) || 'Action') : (clean(r.topic) || 'Action'),
        date: d,
        done,
        overdue: !done && d < today,
        project: pName.get(r.project_id) || null,
        section: sName.get(r.sub_section_id) || null,
        status: clean(r.status),
        href: '/esg-checklist',
      });
      n += 1;
    });
    note('obligations', 'Lender obligations', items, n);

    // --- register milestones ----------------------------------------------
    n = 0;
    (regs.rows || []).forEach((r) => {
      if (r.archived) return;
      const label = clean(r.name) || clean(r.reference) || ('Register ' + r.id);
      const add = (d, what) => {
        const dd = day(d);
        if (!dd) return;
        events.push({
          id: 'reg-' + r.id + '-' + what.replace(/\s+/g, '-').toLowerCase(),
          source: 'register',
          source_label: 'Register milestone',
          title: label + ' — ' + what,
          date: dd,
          done: false,
          overdue: dd < today,
          project: pName.get(r.project_id) || null,
          section: sName.get(r.sub_section_id) || null,
          status: clean(r.type),
          href: '/esg-checklist',
        });
        n += 1;
      };
      add(r.due_date, 'due');
      add(r.fc_target_date, 'financial close target');
      add(r.period_end, 'reporting period ends');
    });
    note('registers', 'ESAP / RFI registers', regs, n);

    // --- grievance deadlines and follow-ups --------------------------------
    n = 0;
    (grvs.rows || []).forEach((r) => {
      const closed = String(r.status || '').toLowerCase() === 'closed';
      const who = clean(r.community_name);
      const dd = day(r.deadline);
      if (dd) {
        events.push({
          id: 'grv-' + r.id + '-deadline',
          source: 'grievance',
          source_label: 'Grievance deadline',
          title: (clean(r.reference_no) || 'Grievance') + (who ? ' — ' + who : ''),
          date: dd,
          done: closed,
          overdue: !closed && dd < today,
          project: pName.get(r.project_id) || null,
          section: sName.get(r.sub_section_id) || null,
          status: clean(r.status),
          href: '/grv/grievances',
        });
        n += 1;
      }
      const fu = day(r.next_follow_up_date);
      if (fu) {
        events.push({
          id: 'grv-' + r.id + '-followup',
          source: 'followup',
          source_label: 'Grievance follow-up',
          title: (clean(r.reference_no) || 'Grievance') + ' — follow-up' + (who ? ' (' + who + ')' : ''),
          date: fu,
          done: closed,
          overdue: !closed && fu < today,
          project: pName.get(r.project_id) || null,
          section: sName.get(r.sub_section_id) || null,
          status: clean(r.status),
          href: '/grv/grievances',
        });
        n += 1;
      }
    });
    note('grievances', 'Grievance register', grvs, n);

    // --- data-room deliverables -------------------------------------------
    n = 0;
    let unreadableDates = 0;
    (dels.rows || []).forEach((r) => {
      if (!r.delivery_date) return;
      const parsed = parseDate(r.delivery_date);
      if (!parsed.date) { unreadableDates += 1; return; }
      const d = parsed.date;
      const done = String(r.status || '').toLowerCase() === 'received';
      events.push({
        id: 'del-' + r.id,
        source: 'deliverable',
        source_label: 'Data-room deliverable',
        title: (clean(r.number) ? r.number + ' — ' : '') + (clean(r.title) || 'Deliverable'),
        date: d,
        // Read from a free-text value rather than taken from a date column.
        date_inferred: parsed.inferred,
        date_as_written: parsed.inferred ? String(r.delivery_date).trim() : null,
        done,
        overdue: !done && d < today,
        project: null,
        section: null,
        status: clean(r.status),
        href: '/',
      });
      n += 1;
    });
    note('deliverables', 'Data room', dels, n);
    // Said on the response rather than letting the count quietly be short.
    const delSource = sources[sources.length - 1];
    if (unreadableDates) delSource.unreadable_dates = unreadableDates;
    if ((dels.rows || []).some((r) => r.delivery_date)) {
      delSource.note = 'delivery_date is a free-text column, not a date column; a value '
        + 'is read only where the day cannot be a month.';
    }

    // --- entries typed in by hand -----------------------------------------
    n = 0;
    (manual.rows || []).forEach((r) => {
      const d = day(r.deadline);
      if (!d) return;
      const done = String(r.status || '').toLowerCase() === 'done';
      events.push({
        id: 'cal-' + r.id,
        entry_id: r.id,
        source: 'entry',
        source_label: 'Calendar entry',
        title: clean(r.deliverable) || 'Entry',
        date: d,
        done,
        overdue: !done && d < today,
        project: clean(r.project),
        section: clean(r.sub_section),
        status: clean(r.status),
        notes: clean(r.notes),
        created_by: clean(r.created_by),
        href: null,
      });
      n += 1;
    });
    note('entries', 'Calendar entries', manual, n);

    // --- recurring lender reporting ----------------------------------------
    //
    // These are generated, not stored one date at a time. Whether a past
    // occurrence was actually delivered is NOT known to the platform -- nothing
    // records it -- so a date already gone is marked unknown rather than
    // counted as overdue. Reporting a missed deadline the system cannot see is
    // the same error as reporting a clean one.
    n = 0;
    const horizon = (() => {
      const t = new Date(today + 'T00:00:00Z');
      return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + HORIZON_MONTHS, t.getUTCDate()))
        .toISOString().slice(0, 10);
    })();
    (sched.rows || []).forEach((s) => {
      if (s.active === false) return;
      const alertDays = Number.isFinite(+s.alert_days) ? Math.max(0, +s.alert_days) : 0;
      occurrences(s, horizon).forEach((d) => {
        const past = d < today;
        events.push({
          id: 'sch-' + s.id + '-' + d,
          schedule_id: s.id,
          source: 'reporting',
          source_label: 'Reporting',
          title: clean(s.name) || 'Reporting',
          date: d,
          // What a notifier would act on. Recorded, never sent from here.
          alert_date: shift(d, -alertDays),
          alert_days: alertDays,
          recipients: clean(s.recipients),
          frequency: s.frequency,
          done: false,
          // Deliberately not overdue: see above.
          overdue: false,
          unknown: past,
          project: clean(s.stream) || 'Lender reporting',
          section: null,
          status: null,
          notes: clean(s.notes),
          href: null,
        });
        n += 1;
      });
    });
    note('reporting', 'Reporting schedule', sched, n);
    if (sched.error) {
      const last = sources[sources.length - 1];
      last.setup_required = true;
      last.note = 'Run scripts/sql/reporting_schedules.sql in the Supabase SQL editor to switch this on.';
    }

    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title)));

    res.json({
      today,
      events,
      sources,
      // What the page asked for, echoed back, so the switch and the figures
      // cannot drift apart.
      includes_registers: withRegisters,
      // A count the page can print without recounting, and without having to
      // decide what "open" means.
      totals: {
        events: events.length,
        overdue: events.filter((e) => e.overdue).length,
        done: events.filter((e) => e.done).length,
      },
    });
  } catch (err) {
    console.error('GET /calendar error:', err.message);
    res.status(500).json({ error: 'Could not read the calendar.' });
  }
});

// ------------------------------------------------- recurring reporting -----
// One row per reporting stream. The calendar turns it into dates; a notifier,
// when there is one, reads alert_days and recipients from here.

const FREQ = ['one_off', 'weekly', 'monthly', 'quarterly', 'semiannual', 'annual'];

const scheduleUnavailable = (res, error) => res.status(503).json({
  error: 'The reporting schedule is not set up yet.',
  setup_required: true,
  detail: 'Run scripts/sql/reporting_schedules.sql in the Supabase SQL editor, then try again.',
  reason: error ? error.message : null,
});

router.get('/schedules', async (req, res) => {
  const { data, error } = await req.db.from(SCHEDULES)
    .select('*').order('first_due', { ascending: true });
  if (error) return scheduleUnavailable(res, error);
  res.json(data || []);
});

const scheduleBody = (body) => {
  const name = clean(body.name);
  const first = day(body.first_due);
  const freq = FREQ.indexOf(body.frequency) >= 0 ? body.frequency : null;
  const alert = body.alert_days === undefined || body.alert_days === null || body.alert_days === ''
    ? 14 : Number(body.alert_days);
  if (!name) return { error: 'Give the reporting a name.' };
  if (!first) return { error: 'Give it a first date, as YYYY-MM-DD.' };
  if (!freq) return { error: 'Choose how often it repeats.' };
  if (!Number.isFinite(alert) || alert < 0 || alert > 365) {
    return { error: 'The alert must be between 0 and 365 days before the date.' };
  }
  return {
    row: {
      name,
      stream: clean(body.stream) || 'Lender reporting',
      frequency: freq,
      first_due: first,
      until: day(body.until),
      alert_days: Math.round(alert),
      recipients: clean(body.recipients),
      notes: clean(body.notes),
      active: body.active === false ? false : true,
    },
  };
};

router.post('/schedules', requireAdmin, async (req, res) => {
  const parsed = scheduleBody(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const { data, error } = await req.db.from(SCHEDULES)
    .insert({ ...parsed.row, created_by: req.user?.username || null }).select().single();
  if (error) return scheduleUnavailable(res, error);
  res.status(201).json(data);
});

router.patch('/schedules/:id', requireAdmin, async (req, res) => {
  const body = req.body || {};
  // A patch may be partial, so only the fields present are validated.
  const payload = {};
  if (body.name !== undefined) {
    if (!clean(body.name)) return res.status(400).json({ error: 'Give the reporting a name.' });
    payload.name = clean(body.name);
  }
  if (body.stream !== undefined) payload.stream = clean(body.stream) || 'Lender reporting';
  if (body.frequency !== undefined) {
    if (FREQ.indexOf(body.frequency) < 0) return res.status(400).json({ error: 'Choose how often it repeats.' });
    payload.frequency = body.frequency;
  }
  if (body.first_due !== undefined) {
    const d = day(body.first_due);
    if (!d) return res.status(400).json({ error: 'Give it a first date, as YYYY-MM-DD.' });
    payload.first_due = d;
  }
  if (body.until !== undefined) payload.until = day(body.until);
  if (body.alert_days !== undefined) {
    const a = Number(body.alert_days);
    if (!Number.isFinite(a) || a < 0 || a > 365) {
      return res.status(400).json({ error: 'The alert must be between 0 and 365 days before the date.' });
    }
    payload.alert_days = Math.round(a);
  }
  if (body.recipients !== undefined) payload.recipients = clean(body.recipients);
  if (body.notes !== undefined) payload.notes = clean(body.notes);
  if (body.active !== undefined) payload.active = !!body.active;
  if (!Object.keys(payload).length) return res.status(400).json({ error: 'Nothing to change.' });
  payload.updated_at = new Date().toISOString();
  const { data, error } = await req.db.from(SCHEDULES)
    .update(payload).eq('id', req.params.id).select().single();
  if (error) return scheduleUnavailable(res, error);
  if (!data) return res.status(404).json({ error: 'No such reporting schedule.' });
  res.json(data);
});

router.delete('/schedules/:id', requireAdmin, async (req, res) => {
  const { error } = await req.db.from(SCHEDULES).delete().eq('id', req.params.id);
  if (error) return scheduleUnavailable(res, error);
  res.json({ success: true });
});

// What a notifier would send on a given day. Nothing is sent from here: this is
// the read a scheduled job would make, and it exists now so the alert dates can
// be checked before anything is wired to them.
router.get('/alerts', async (req, res) => {
  const on = day(req.query.on) || new Date().toISOString().slice(0, 10);
  const { rows, error } = await selectAll(req.db, SCHEDULES,
    'id, name, stream, frequency, first_due, until, alert_days, recipients, active');
  if (error) return scheduleUnavailable(res, error);
  const horizon = shift(on, 400);
  const due = [];
  (rows || []).forEach((s) => {
    if (s.active === false) return;
    const alertDays = Number.isFinite(+s.alert_days) ? Math.max(0, +s.alert_days) : 0;
    occurrences(s, horizon).forEach((d) => {
      if (shift(d, -alertDays) !== on) return;
      due.push({
        schedule_id: s.id,
        name: s.name,
        stream: s.stream,
        due_on: d,
        days_ahead: alertDays,
        recipients: s.recipients || null,
      });
    });
  });
  res.json({ on, alerts: due, sent: false });
});

// --------------------------------------------------- entries typed by hand --
// Only the manual table is writable. The merged events belong to their own
// registers and are edited there; a calendar that let someone move a lender
// deadline without touching the obligation would put the two out of step.

router.post('/', requireAdmin, async (req, res) => {
  try {
    const deliverable = clean(req.body.deliverable);
    const deadline = day(req.body.deadline);
    if (!deliverable) return res.status(400).json({ error: 'Give the entry a name.' });
    if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({ error: 'Give the entry a date, as YYYY-MM-DD.' });
    }
    const { data, error } = await req.db.from('esg_calendar').insert({
      project: clean(req.body.project) || 'General',
      sub_section: clean(req.body.sub_section),
      deliverable,
      deadline,
      status: req.body.status === 'done' ? 'done' : 'pending',
      notes: clean(req.body.notes),
      created_by: req.user?.username || null,
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('POST /calendar error:', err.message);
    res.status(500).json({ error: 'Could not save that entry.' });
  }
});

router.patch('/:id', requireAdmin, async (req, res) => {
  try {
    const payload = {};
    if (req.body.deliverable !== undefined) payload.deliverable = clean(req.body.deliverable);
    if (req.body.project !== undefined) payload.project = clean(req.body.project) || 'General';
    if (req.body.sub_section !== undefined) payload.sub_section = clean(req.body.sub_section);
    if (req.body.notes !== undefined) payload.notes = clean(req.body.notes);
    if (req.body.status !== undefined) payload.status = req.body.status === 'done' ? 'done' : 'pending';
    if (req.body.deadline !== undefined) {
      const d = day(req.body.deadline);
      if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return res.status(400).json({ error: 'Give the entry a date, as YYYY-MM-DD.' });
      payload.deadline = d;
    }
    if (!Object.keys(payload).length) return res.status(400).json({ error: 'Nothing to change.' });
    payload.updated_at = new Date().toISOString();
    const { data, error } = await req.db.from('esg_calendar')
      .update(payload).eq('id', req.params.id).select().single();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'No such entry.' });
    res.json(data);
  } catch (err) {
    console.error('PATCH /calendar error:', err.message);
    res.status(500).json({ error: 'Could not change that entry.' });
  }
});

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await req.db.from('esg_calendar').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /calendar error:', err.message);
    res.status(500).json({ error: 'Could not remove that entry.' });
  }
});

module.exports = router;
