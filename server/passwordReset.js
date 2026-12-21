// "Forgot password": a one-time link by e-mail.
//
//  - The link carries 256 random bits. Only their SHA-256 is stored, so a copy
//    of the database does not hold a working link.
//  - It works once, for 30 minutes, and asking for a new one cancels the old.
//  - The answer to "send me a link" is the same whether the account exists or
//    not, and it is given before any lookup is made, so neither its words nor
//    its timing tell which addresses have accounts.
//  - Setting the new password signs out every session, ends any lock on the
//    account, and tells the owner of the address by e-mail. Two-step sign-in
//    stays on: the new password alone still does not open an account that
//    has it.
//
// Stored in password_resets (scripts/add-mfa-and-password-reset.sql).
const crypto = require('crypto');
const supabase = require('./db');
const mailer = require('./mailer');

const LIFETIME_MINUTES = 30;
const EMAIL = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;

const hashToken = (t) => crypto.createHash('sha256').update('pwreset|' + t).digest('hex');
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

let state = 'unknown';
const missing = (error) =>
  /does not exist|could not find the table|PGRST205|42P01/i.test(`${error && error.code} ${error && error.message}`);
async function available() {
  if (state !== 'unknown') return state === 'on';
  const { error } = await supabase.from('password_resets').select('token_hash').limit(1);
  if (error && missing(error)) {
    console.warn('password reset: password_resets table missing; run scripts/add-mfa-and-password-reset.sql.');
    state = 'off';
  } else if (!error) state = 'on';
  return state === 'on';
}

// Whether a link can be sent at all: the table is there and e-mail is set up.
async function ready() {
  return mailer.configured() && (await available());
}

const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').slice(0, 200);

function linkMessage(username, link) {
  return {
    to: username,
    subject: 'Reset your password',
    text: [
      'Hello,',
      '',
      `Someone asked to reset the password of the account ${oneLine(username)}.`,
      'To choose a new password, open this link:',
      '',
      `  ${link}`,
      '',
      `The link works once, for ${LIFETIME_MINUTES} minutes.`,
      '',
      'If you did not ask for this, ignore this e-mail: your password stays as',
      'it is, and nobody can use this link without access to your mailbox.',
    ].join('\n'),
  };
}

function changedMessage(username, at) {
  return {
    to: username,
    subject: 'Your password was changed',
    text: [
      'Hello,',
      '',
      `The password of your account ${oneLine(username)} was changed on`,
      `${at.toUTCString()} with a "forgot password" link sent to this address.`,
      'Every session that was open has been signed out.',
      '',
      'If this was not you, tell your administrator straight away.',
    ].join('\n'),
  };
}

// Make and send a link. Runs after the answer has gone out (see the route).
// Returns what happened, for the security log; never throws.
async function sendLink(username, ip) {
  try {
    if (!EMAIL.test(username)) return { sent: false, reason: 'not_an_email_address' };
    const { data: user, error } = await supabase.from('users').select('username').eq('username', username).maybeSingle();
    if (error) return { sent: false, reason: 'lookup_failed' };
    if (!user) return { sent: false, reason: 'no_account', known_account: false };

    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    // One live link per account: asking again cancels the earlier ones.
    await supabase.from('password_resets').update({ used_at: now.toISOString() })
      .eq('username', user.username).is('used_at', null);
    const { error: insErr } = await supabase.from('password_resets').insert({
      token_hash: hashToken(token),
      username: user.username,
      expires_at: new Date(now.getTime() + LIFETIME_MINUTES * 60e3).toISOString(),
      requested_ip: String(ip || '').slice(0, 64),
    });
    if (insErr) return { sent: false, reason: missing(insErr) ? 'setup_required' : 'store_failed' };

    const link = mailer.appUrl('/reset-password#token=' + token);
    const r = await mailer.send(linkMessage(user.username, link));
    return r.sent ? { sent: true } : { sent: false, reason: r.reason || 'failed' };
  } catch (e) {
    console.error('password reset: could not send a link:', e && e.message);
    return { sent: false, reason: 'threw' };
  }
}

// The account a link belongs to, if it is still good: { username } or null.
async function find(token) {
  if (typeof token !== 'string' || !TOKEN_SHAPE.test(token)) return null;
  const { data, error } = await supabase.from('password_resets')
    .select('username, expires_at, used_at').eq('token_hash', hashToken(token)).maybeSingle();
  if (error || !data || data.used_at) return null;
  if (!(new Date(data.expires_at).getTime() > Date.now())) return null;
  return { username: data.username };
}

// Use the link up. Only one caller can: the update only matches while used_at
// is still empty. Returns the username, or null if it was already used.
async function consume(token) {
  const { data, error } = await supabase.from('password_resets')
    .update({ used_at: new Date().toISOString() })
    .eq('token_hash', hashToken(token)).is('used_at', null)
    .select('username');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row ? row.username : null;
}

async function sendChanged(username) {
  if (!EMAIL.test(username) || !mailer.configured()) return { sent: false, reason: 'not_configured' };
  const r = await mailer.send(changedMessage(username, new Date()));
  return r.sent ? { sent: true } : { sent: false, reason: r.reason || 'failed' };
}

module.exports = {
  LIFETIME_MINUTES, available, ready, sendLink, find, consume, sendChanged,
  _reset: () => { state = 'unknown'; }, _hashToken: hashToken,
};
