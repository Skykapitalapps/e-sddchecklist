// Account lockout after failed sign-ins, and the alerts that go with it.
//
// 5 wrong passwords within 15 minutes lock an account: 15 minutes the first
// time, 1 hour the second, 24 hours after that (the ladder starts again after a
// day without a new lock). While locked, even the right password is refused.
// The owner's own account stops at 15 minutes, so nobody can keep the one
// person who can unlock accounts out of the Admin panel.
//
// Counted in the database by register_login_failure
// (scripts/add-account-lockout.sql), so every server instance sees the same
// count. Until that script has been run, `available()` is false and the login
// route keeps its earlier per-username pause.
const supabase = require('./db');
const mailer = require('./mailer');
const { OWNER } = require('./workspace');

const THRESHOLD = 5;
const WINDOW_SECONDS = 15 * 60;
const LADDER = [15, 60, 1440];       // minutes, per lock level
const OWNER_LADDER = [15];
const MAIL_TIMEOUT_MS = 5000;

let state = 'unknown';               // 'unknown' | 'on' | 'off'
const missing = (error) =>
  /does not exist|could not find the (table|function)|PGRST20[25]|42P01|42883/i
    .test(`${error && error.code} ${error && error.message}`);
function off(error) {
  if (state !== 'off') {
    console.warn('lockout: account_locks missing; run scripts/add-account-lockout.sql. Using the per-username pause.');
  }
  state = 'off';
  return null;
}
const available = () => state !== 'off';

// When the account is locked until, or null. Unknown names have no row.
async function lockedUntil(username) {
  if (state === 'off') return null;
  const { data, error } = await supabase.from('account_locks')
    .select('locked_until').eq('username', username).maybeSingle();
  if (error) return missing(error) ? off(error) : null;
  state = 'on';
  const until = data && data.locked_until ? new Date(data.locked_until) : null;
  return until && until.getTime() > Date.now() ? until : null;
}

// One failed sign-in for an existing account. Returns
// { justLocked, lockedUntil, level, minutes, notify } or null when the
// lockout table is not there.
async function registerFailure(username, ip) {
  if (state === 'off') return null;
  const ladder = username === OWNER ? OWNER_LADDER : LADDER;
  const { data, error } = await supabase.rpc('register_login_failure', {
    p_username: username,
    p_ip: String(ip || '').slice(0, 64),
    p_threshold: THRESHOLD,
    p_window_seconds: WINDOW_SECONDS,
    p_lock_minutes: ladder,
  });
  if (error) {
    if (missing(error)) return off(error);
    console.error('lockout: register_login_failure failed:', error.message);
    return null;
  }
  state = 'on';
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  const level = row.lock_level || 0;
  return {
    justLocked: !!row.just_locked,
    lockedUntil: row.locked_until ? new Date(row.locked_until) : null,
    level,
    minutes: ladder[Math.min(Math.max(level, 1), ladder.length) - 1],
    notify: !!row.notify,
  };
}

// A successful sign-in ends the failure count (the lock level stays, and
// fades on its own after a day).
async function clearFailures(username) {
  if (state === 'off') return;
  const { error } = await supabase.from('account_locks')
    .update({ failures: 0, first_failed_at: null }).eq('username', username);
  if (error && missing(error)) off(error);
}

// The owner unlocks an account: lock, count and ladder all reset.
async function unlock(username) {
  const { data, error } = await supabase.from('account_locks')
    .update({ failures: 0, first_failed_at: null, lock_level: 0, locked_until: null })
    .eq('username', username).select('username');
  if (error) {
    if (missing(error)) { off(error); return { ok: false, reason: 'setup_required' }; }
    throw error;
  }
  return { ok: true, found: Array.isArray(data) ? data.length > 0 : !!data };
}

// Accounts locked now, or with failures in the last 24 hours, for the panel.
async function list() {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.from('account_locks')
    .select('username, failures, lock_level, locked_at, locked_until, last_failed_at, last_ip')
    .gte('last_failed_at', since)
    .order('last_failed_at', { ascending: false })
    .limit(200);
  if (error) {
    if (missing(error)) { off(error); return null; }
    throw error;
  }
  state = 'on';
  const now = Date.now();
  return (data || []).map(r => ({
    ...r,
    locked: !!(r.locked_until && new Date(r.locked_until).getTime() > now),
  }));
}

// ── Alerts ──────────────────────────────────────────────────────────────────
// Plain text only: nothing in them is rendered as HTML. Header values have
// line breaks removed so nothing can be added to the message headers.
const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').slice(0, 200);
const EMAIL = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;
const span = (m) => (m >= 1440 ? `${m / 1440} day${m >= 2880 ? 's' : ''}` : m >= 60 ? `${m / 60} hour${m >= 120 ? 's' : ''}` : `${m} minutes`);

function adminLink() {
  const base = String(process.env.FRONTEND_URL || 'https://e-sddchecklist.vercel.app').split(',')[0].trim().replace(/\/+$/, '');
  return base + '/admin';
}

function ownerMessage(username, lock, ip, at) {
  return {
    to: OWNER,
    subject: oneLine(`Account locked after ${THRESHOLD} failed sign-ins: ${username}`),
    text: [
      `The account ${oneLine(username)} was locked after ${THRESHOLD} wrong passwords.`,
      '',
      `Locked for:   ${span(lock.minutes)} (lock number ${lock.level} in a row)`,
      `Locked until: ${lock.lockedUntil ? lock.lockedUntil.toUTCString() : '-'}`,
      `Last attempt: ${at.toUTCString()}`,
      `From address: ${oneLine(ip) || 'unknown'}`,
      '',
      'If this person simply forgot their password, you can unlock the account',
      'and set a new password in the Admin panel:',
      `  ${adminLink()}  (Locked accounts tab)`,
      '',
      'If nobody on the team was trying to sign in, someone may be guessing this',
      'password. The lock stops them; check the Security log for other accounts.',
      '',
      'At most one of these e-mails is sent per account per hour.',
    ].join('\n'),
  };
}

function userMessage(username, lock) {
  return {
    to: username,
    subject: 'Your account was locked after several failed sign-ins',
    text: [
      'Hello,',
      '',
      `Someone entered a wrong password ${THRESHOLD} times for your account`,
      `(${oneLine(username)}), so it has been locked for ${span(lock.minutes)}.`,
      'None of these attempts got in.',
      '',
      'If it was you: wait until the lock ends, or ask your administrator to',
      'unlock it and give you a new password.',
      '',
      'If it was not you: tell your administrator. Someone may be trying to',
      'guess your password.',
    ].join('\n'),
  };
}

// Send the alerts for a new lock, without ever failing the sign-in request.
// Returns what happened, for the security log.
async function sendAlerts(username, lock, ip) {
  if (!lock || !lock.justLocked || !lock.notify) return { skipped: lock && lock.justLocked ? 'sent_recently' : 'no_lock' };
  if (!mailer.configured()) return { owner: 'not_configured', user: 'not_configured' };
  const at = new Date();
  const jobs = { owner: mailer.send(ownerMessage(username, lock, ip, at)) };
  if (username !== OWNER && EMAIL.test(username)) jobs.user = mailer.send(userMessage(username, lock));
  const timeout = new Promise(r => { const t = setTimeout(() => r({ sent: false, reason: 'timeout' }), MAIL_TIMEOUT_MS); t.unref?.(); });
  const out = {};
  for (const [who, p] of Object.entries(jobs)) {
    const r = await Promise.race([p.catch(e => ({ sent: false, reason: 'threw', detail: e.message })), timeout]);
    out[who] = r.sent ? 'sent' : r.reason || 'failed';
    if (!r.sent) console.error(`lockout: alert to ${who} not sent:`, r.reason, r.detail || '');
  }
  return out;
}

// Run after the answer has gone out. On Vercel, waitUntil keeps the function
// alive until the promise settles; elsewhere the promise simply runs on.
// The sign-in answer must not wait for e-mail: a locked real account would
// answer seconds later than a made-up address, and so give itself away.
function inBackground(task) {
  const p = Promise.resolve().then(task).catch(e => console.error('lockout: background task failed:', e && e.message));
  try { require('@vercel/functions').waitUntil(p); } catch { /* not on Vercel */ }
  return p;
}

module.exports = {
  inBackground,
  THRESHOLD, WINDOW_SECONDS, LADDER, OWNER_LADDER,
  available, lockedUntil, registerFailure, clearFailures, unlock, list, sendAlerts,
  // exported for tests
  _ownerMessage: ownerMessage, _userMessage: userMessage,
  _reset: () => { state = 'unknown'; },
};
