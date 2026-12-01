// ---------------------------------------------------------------------------
// The reporting cycle: when each schedule falls due, and when to warn.
//
// This lives in one module because two things read it -- the calendar, which
// draws the dates, and the notifier, which sends the warnings. Date arithmetic
// copied into two places drifts, and the day it drifts is the day the calendar
// shows one date and the email says another.
// ---------------------------------------------------------------------------

const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;

// ISO is taken as given. A d/m/y string is READ, but only where the first
// number cannot be a month: 22/05/26 can only be the 22nd of May, while
// 05/06/26 could be either and is not guessed at.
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

const shift = (isoDate, days) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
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

const alertDaysOf = (s) => (Number.isFinite(+s.alert_days) ? Math.max(0, +s.alert_days) : 0);

/**
 * Which warnings fall on one given day.
 *
 * Returns one entry per schedule occurrence whose alert date is exactly `on`.
 * A schedule with no recipients still appears: a warning nobody receives is a
 * gap worth seeing, not a row to drop.
 */
function alertsOn(rows, on) {
  const out = [];
  // Far enough ahead that a yearly schedule warned a year in advance is found.
  const horizon = shift(on, 800);
  (rows || []).forEach((s) => {
    if (s.active === false) return;
    const ahead = alertDaysOf(s);
    occurrences(s, horizon).forEach((due) => {
      if (shift(due, -ahead) !== on) return;
      out.push({
        schedule_id: s.id,
        name: s.name,
        stream: s.stream,
        frequency: s.frequency,
        due_on: due,
        days_ahead: ahead,
        recipients: s.recipients || null,
      });
    });
  });
  // Deterministic to the last field: two reports of the same section on the
  // same day must always list in the same order, or an email's contents shuffle
  // between runs for no reason anyone can explain.
  out.sort((x, y) => (x.due_on < y.due_on ? -1 : x.due_on > y.due_on ? 1
    : String(x.stream).localeCompare(String(y.stream))
      || String(x.name).localeCompare(String(y.name))));
  return out;
}

module.exports = { parseDate, day, shift, STEP, occurrences, alertsOn, alertDaysOf };
