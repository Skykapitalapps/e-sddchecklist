// Outgoing e-mail, shared by the daily alerts (routes/notify.js) and the
// account-lock alerts (lockout.js). Sends through SMTP when SMTP_USER and
// SMTP_PASS are set, else through Resend when RESEND_API_KEY is, always from
// ALERT_FROM. With none of these set, nothing is sent and callers are told so.

// Which way out, decided by what is configured. SMTP first: it is the path that
// needs no new account and no DNS change, because the domain already sends.
function transport() {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  if (process.env.RESEND_API_KEY) return 'resend';
  return null;
}

// Nothing can be sent without a sender either, whichever way out is chosen.
const senderSet = () => !!process.env.ALERT_FROM;
const configured = () => !!transport() && senderSet();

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

// message: { to, subject, text, html? }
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

// A link into the app for an e-mail. Always built from FRONTEND_URL, never
// from the request's Host header: a forged Host must not be able to send a
// reset link that points somewhere else.
function appUrl(path) {
  const base = String(process.env.FRONTEND_URL || 'https://e-sddchecklist.vercel.app').split(',')[0].trim().replace(/\/+$/, '');
  return base + path;
}

// Called through the module object (mailer.send), so tests can replace it.
module.exports = { transport, senderSet, configured, send, appUrl };
