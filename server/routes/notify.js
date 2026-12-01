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
// and otherwise refuses. With CRON_SECRET unset it refuses everything except a
// signed-in administrator, so an unprotected deployment cannot be made to send
// mail by anyone who guesses the path.
// ---------------------------------------------------------------------------
const express = require('express');
const jwt = require('jsonwebtoken');
const supabase = require('../db');
const { alertsOn } = require('../reporting');

const router = express.Router();

const SCHEDULES = 'esg_reporting_schedules';
const PAGE = 1000;

async function allSchedules() {
  const out = [];
  for (let from = 0; from < 20000; from += PAGE) {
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

// Who may run it.
function authorise(req) {
  const secret = process.env.CRON_SECRET || '';
  const header = String(req.headers.authorization || '');
  const given = header.startsWith('Bearer ') ? header.slice(7) : (req.query.key || '');

  if (secret && given && given === secret) return { ok: true, as: 'cron' };

  // An administrator may run it by hand, to see a day's warnings.
  if (header.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
      if (payload && payload.role === 'admin') return { ok: true, as: 'admin:' + payload.username };
    } catch { /* not a session token */ }
  }
  return { ok: false, as: null };
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One message per recipient, listing everything that recipient is warned about
// today -- not one message per date, which would arrive as four separate mails
// on a day when four sections fall together.
function group(alerts) {
  const byTo = new Map();
  alerts.forEach((a) => {
    const to = (a.recipients || '').split(/[;,]/).map((x) => x.trim()).filter(Boolean);
    if (!to.length) return;
    to.forEach((addr) => {
      if (!byTo.has(addr)) byTo.set(addr, []);
      byTo.get(addr).push(a);
    });
  });
  return byTo;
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
  const who = authorise(req);
  if (!who.ok) return res.status(401).json({ error: 'Unauthorized' });

  const on = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.on || ''))
    ? req.query.on
    : new Date().toISOString().slice(0, 10);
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

  const alerts = alertsOn(rows, on);
  const withNobody = alerts.filter((a) => !a.recipients);
  const byTo = group(alerts);

  const results = [];
  for (const [addr, items] of byTo) {
    const message = compose(addr, items);
    const outcome = dryRun ? { sent: false, reason: 'dry_run' } : await send(message);
    results.push({
      to: addr,
      subject: message.subject,
      covers: items.map((a) => a.stream + ' / ' + a.name + ' due ' + a.due_on),
      ...outcome,
    });
  }

  // Remember the day, so a second run does not send the same warning twice.
  // Only when the column exists and something was actually sent.
  if (!dryRun && dedupe && results.some((r) => r.sent)) {
    const ids = [...new Set(alerts.map((a) => a.schedule_id))];
    await supabase.from(SCHEDULES).update({ last_alert_on: on }).in('id', ids)
      .then(() => {}, () => {});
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
  });
});

// compose is exported so the message can be inspected without sending it: the
// only way to review an alert that fires once a quarter is to build the real
// one on demand.
module.exports = router;
module.exports.compose = compose;
module.exports.group = group;
