// ---------------------------------------------------------------------------
// The daily warning run.
//
// Vercel Cron calls this once a day. It reads the reporting schedules, works
// out which warnings fall on today, and sends them.
//
// IT SENDS NOTHING UNTIL A KEY IS SET, AND SAYS SO. With no RESEND_API_KEY the
// run still happens, still reports exactly what it would have sent, and
// answers `sent: false`. That is not a stub: a quarterly schedule produces one
// warning every three months, so without a dry run the first time anyone finds
// out whether this works is the day a lender is waiting for the SMR.
//
// WHO MAY CALL IT
// A cron request carries no session. Vercel sends the job's own secret in an
// Authorization header; this route accepts that, or the same secret as ?key=,
// and otherwise refuses. The only person who may also run it by hand is the
// platform owner, signed in. It used to accept any 'admin' token -- a role every
// client's own administrator holds -- which let any client read every client's
// schedules and recipients and trigger the sends as often as they liked.
// ---------------------------------------------------------------------------
const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const supabase = require('../db');
const { alertsOn } = require('../reporting');
const { OWNER } = require('../workspace');
const { loadAccount, tokenRevoked, tokenFromRequest } = require('../session');

const router = express.Router();

const SCHEDULES = 'esg_reporting_schedules';
const PAGE = 1000;

// Every schedule, paged until a short page. There used to be a silent stop at
// 20,000 rows ordered by id, so one client creating 20,000 schedules pushed
// every newer schedule of every other client out of the run.
const HARD_STOP = 1_000_000;
async function allSchedules() {
  const out = [];
  for (let from = 0; from < HARD_STOP; from += PAGE) {
    const { data, error } = await supabase.from(SCHEDULES)
      .select('id, name, stream, frequency, first_due, until, alert_days, recipients, active, workspace_id, last_alert_on')
      .order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) {
      // last_alert_on is optional: the de-duplication column may not have been
      // added yet. Fall back rather than refuse to run.
      if (/last_alert_on/.test(error.message || '')) {
        const retry = await supabase.from(SCHEDULES)
          .select('id, name, stream, frequency, first_due, until, alert_days, recipients, active, workspace_id')
          .order('id', { ascending: true }).range(from, from + PAGE - 1);
        if (retry.error) return { rows: null, error: retry.error, dedupe: false };
        out.push(...(retry.data || []));
        if ((retry.data || []).length < PAGE) break;
        continue;
      }
      return { rows: null, error, dedupe: true };
    }
    out.push(...(data || []));
    if ((data || []).length < PAGE) break;
  }
  return { rows: out, error: null, dedupe: out.length === 0 || 'last_alert_on' in (out[0] || {}) };
}

// Constant-time comparison, so the response time says nothing about how much
// of a guessed secret was right.
function sameSecret(given, secret) {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(secret));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Who may run it: the cron job, by its secret, or the platform owner.
async function authorise(req) {
  const secret = process.env.CRON_SECRET || '';
  const header = String(req.headers.authorization || '');
  // The secret is accepted in the Authorization header only -- the way
  // Vercel Cron sends it. A ?key= in the address used to work too, and an
  // address is written to access logs, browser history and Referer headers.
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (secret && given && sameSecret(given, secret)) return { ok: true, as: 'cron' };

  // The platform owner may run it by hand, to see a day's warnings: with a
  // bearer token, or from the browser with the session cookie. Checked
  // against the live account, like every other session.
  // No token makes verify throw, like a forged or expired one.
  try {
    const { token } = tokenFromRequest(req);
    const payload = jwt.verify(String(token || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (payload?.username === OWNER) {
      const account = await loadAccount(payload.username);
      if (account && !tokenRevoked(payload, account)) return { ok: true, as: 'owner:' + payload.username };
    }
  } catch { /* not a valid session token */ }
  return { ok: false, as: null };
}

// Fairness and bounds for one run. A schedule's recipients are free text a
// client admin types, and the run sends one awaited message per address: one
// client listing thousands of addresses, with alerts that sort first, used to
// use up the whole run before any other client's recipient was reached.
const MAX_RECIPIENTS_PER_SCHEDULE = 25;
const MAX_MESSAGES_PER_WORKSPACE = 200;
const TIME_BUDGET_MS = 45_000;
const EMAIL = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[^\s@<>(),;:"\[\]]+$/;

// Only well-formed addresses, at most MAX_RECIPIENTS_PER_SCHEDULE per schedule.
function cleanRecipients(raw) {
  const all = String(raw || '').split(/[;,]/).map(x => x.trim()).filter(Boolean);
  return all.filter(a => a.length <= 254 && EMAIL.test(a)).slice(0, MAX_RECIPIENTS_PER_SCHEDULE);
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One message per recipient, listing everything that recipient is warned about
// today -- not one message per date, which would arrive as four separate mails
// on a day when four sections fall together.
//
// Grouped per workspace as well, so one client's message never carries another
// client's report names, even when the same person receives both.
function group(alerts) {
  const byTo = new Map();
  alerts.forEach((a) => {
    const to = cleanRecipients(a.recipients);
    if (!to.length) return;
    to.forEach((addr) => {
      const key = `${a.workspace_id ?? ''}|${addr}`;
      if (!byTo.has(key)) byTo.set(key, { addr, workspace_id: a.workspace_id ?? null, items: [] });
      byTo.get(key).items.push(a);
    });
  });
  return byTo;
}

// Messages in round-robin order across workspaces, each capped, so every
// client gets its turn early in the run.
function fairOrder(byTo) {
  const perWs = new Map();
  for (const m of byTo.values()) {
    const k = String(m.workspace_id ?? '');
    if (!perWs.has(k)) perWs.set(k, []);
    perWs.get(k).push(m);
  }
  const queues = [...perWs.values()].map(q => q.slice(0, MAX_MESSAGES_PER_WORKSPACE));
  const capped = [...perWs.values()].reduce((n, q) => n + Math.max(0, q.length - MAX_MESSAGES_PER_WORKSPACE), 0);
  const out = [];
  for (let i = 0; queues.some(q => i < q.length); i++) {
    for (const q of queues) if (i < q.length) out.push(q[i]);
  }
  return { ordered: out, capped };
}

function compose(addr, items) {
  const one = items.length === 1;
  const subject = one
    ? `${items[0].stream} — ${items[0].name} due ${items[0].due_on}`
    : `${items.length} reports due — ${items[0].stream === items[items.length - 1].stream ? items[0].stream : 'several sections'}`;

  const rows = items.map((a) => `
    <tr>
      <td style="padding:8px 14px 8px 0;border-bottom:1px solid #e5e7eb;font-weight:600;color:#152238">${esc(a.stream)}</td>
      <td style="padding:8px 14px 8px 0;border-bottom:1px solid #e5e7eb;color:#334155">${esc(a.name)}</td>
      <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#334155;white-space:nowrap">${esc(a.due_on)}</td>
    </tr>`).join('');

  const html = `<div style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;color:#1e2330;max-width:560px">
    <p style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6b7280;margin:0 0 6px">
      Skykapital — E&amp;S Due Diligence Tracker</p>
    <h1 style="font-size:18px;margin:0 0 14px;color:#152238">
      ${one ? 'A report is due' : 'Reports are due'} in ${items[0].days_ahead} days</h1>
    <table style="border-collapse:collapse;width:100%;font-size:13px">${rows}</table>
    <p style="font-size:12px;color:#6b7280;margin:16px 0 0">
      Sent because this reporting schedule asks for a warning
      ${items[0].days_ahead} days ahead. The dates are in the Skykapital Calendar.</p>
  </div>`;

  const text = [
    `${one ? 'A report is' : 'Reports are'} due in ${items[0].days_ahead} days:`,
    '',
    ...items.map((a) => `  ${a.due_on}  ${a.stream} — ${a.name}`),
    '',
    'From the Skykapital Calendar.',
  ].join('\n');

  return { to: addr, subject, html, text };
}

// Which way out, decided by what is configured. SMTP first: it is the path that
// needs no new account and no DNS change, because the domain already sends.
function transport() {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  if (process.env.RESEND_API_KEY) return 'resend';
  return null;
}

// Nothing can be sent without a sender either, whichever way out is chosen.
const senderSet = () => !!process.env.ALERT_FROM;

let mailer = null;
function smtp() {
  if (mailer) return mailer;
  const nodemailer = require('nodemailer');
  mailer = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    // 465 is implicit TLS; 587 upgrades with STARTTLS.
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return mailer;
}

async function send(message) {
  const via = transport();
  const from = process.env.ALERT_FROM;
  if (!via || !from) return { sent: false, reason: 'not_configured' };

  if (via === 'smtp') {
    try {
      const info = await smtp().sendMail({
        from, to: message.to, subject: message.subject, html: message.html, text: message.text,
      });
      return { sent: true, via: 'smtp', id: info.messageId || null };
    } catch (e) {
      // Named, not swallowed. An app password dies silently when the account's
      // password changes or its 2FA is reset, and alerts would simply stop.
      return { sent: false, via: 'smtp', reason: 'smtp_failed', detail: String(e.message).slice(0, 300) };
    }
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { sent: false, via: 'resend', reason: 'rejected', status: res.status, detail: body.slice(0, 300) };
    }
    const body = await res.json().catch(() => ({}));
    return { sent: true, via: 'resend', id: body.id || null };
  } catch (e) {
    return { sent: false, via: 'resend', reason: 'threw', detail: e.message };
  }
}

router.get('/run', async (req, res) => {
  try {
  const who = await authorise(req);
  if (!who.ok) return res.status(401).json({ error: 'Unauthorized' });

  // A string, not just something whose String() looks like a date: ?on[]=...
  // passed the check as an array and crashed the run further down.
  const rawOn = typeof req.query.on === 'string' ? req.query.on : '';
  const on = /^\d{4}-\d{2}-\d{2}$/.test(rawOn) ? rawOn : new Date().toISOString().slice(0, 10);
  // A caller may ask to see a day without sending, whatever the key says.
  const dryRun = String(req.query.dry || '') === '1' || !transport() || !senderSet();

  const { rows, error, dedupe } = await allSchedules();
  if (error) {
    return res.status(503).json({
      error: 'The reporting schedule could not be read.',
      detail: error.message,
      ran_as: who.as,
    });
  }

  // A schedule already warned for this day is skipped: last_alert_on used to be
  // written and never read, so every repeated run sent everything again.
  const pending = (rows || []).filter(r => !(dedupe && r.last_alert_on === on));
  const wsOf = new Map(pending.map(r => [r.id, r.workspace_id ?? null]));
  const alerts = alertsOn(pending, on).map(a => ({ ...a, workspace_id: wsOf.get(a.schedule_id) ?? null }));
  const withNobody = alerts.filter((a) => !cleanRecipients(a.recipients).length);
  const { ordered, capped } = fairOrder(group(alerts));

  const started = Date.now();
  const results = [];
  const unsent = [];
  for (const { addr, items } of ordered) {
    // A time budget: whatever does not fit is reported, not silently dropped.
    if (!dryRun && Date.now() - started > TIME_BUDGET_MS) { unsent.push(addr); continue; }
    const message = compose(addr, items);
    const outcome = dryRun ? { sent: false, reason: 'dry_run' } : await send(message);
    results.push({
      to: addr,
      subject: message.subject,
      covers: items.map((a) => a.stream + ' / ' + a.name + ' due ' + a.due_on),
      schedule_ids: [...new Set(items.map(a => a.schedule_id))],
      ...outcome,
    });
  }

  // Remember the day for the schedules whose warnings went out, so a second run
  // does not send them twice -- and a schedule cut off by the budget is tried
  // again on the next run. Only when the column exists.
  if (!dryRun && dedupe) {
    const ids = [...new Set(results.filter(r => r.sent).flatMap(r => r.schedule_ids))];
    if (ids.length) {
      await supabase.from(SCHEDULES).update({ last_alert_on: on }).in('id', ids)
        .then(() => {}, () => {});
    }
  }

  res.json({
    on,
    ran_as: who.as,
    // The honest headline: did anything leave the building.
    sent: results.some((r) => r.sent),
    dry_run: dryRun,
    // Which of the two is missing, named: a run that says only "not configured"
    // sends whoever reads it hunting through both.
    via: transport(),
    reason: dryRun
      ? (!transport() ? 'no way out is configured: set SMTP_USER and SMTP_PASS, or RESEND_API_KEY'
        : !senderSet() ? 'ALERT_FROM is not set' : 'asked for with dry=1')
      : null,
    alerts: alerts.length,
    messages: results,
    // Named, not dropped: a warning with no recipient is a gap in the setup.
    no_recipient: withNobody.map((a) => a.stream + ' / ' + a.name + ' due ' + a.due_on),
    dedupe_available: dedupe,
    // Named, not dropped: messages held back by the per-client cap or the
    // time budget.
    capped_messages: capped,
    unsent_over_time_budget: unsent.length,
  });
  } catch (err) {
    // An async handler with no catch left the request hanging and the
    // rejection unhandled.
    console.error('GET /notify/run error:', err && err.message);
    res.status(500).json({ error: 'The warning run failed.' });
  }
});

// compose is exported so the message can be inspected without sending it: the
// only way to review an alert that fires once a quarter is to build the real
// one on demand.
module.exports = router;
module.exports.compose = compose;
module.exports.group = group;
