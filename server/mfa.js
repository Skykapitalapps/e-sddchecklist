// Two-step sign-in (MFA) with an authenticator app.
//
// After the right password, an account with two-step sign-in turned on must
// also give the 6-digit code its authenticator app shows (Google or Microsoft
// Authenticator, 1Password...). That code comes from a secret shared once,
// through a QR code, and changes every 30 seconds (TOTP, RFC 6238). A stolen
// password alone no longer opens the account.
//
//  - Admin accounts (the owner included) must use it: they are asked to set it
//    up at their next sign-in. Everyone else can turn it on in Settings.
//  - 10 one-time backup codes are given at setup, for a lost phone.
//  - The secret is stored encrypted (AES-256-GCM), so a copy of the database
//    alone is not enough to make codes. Backup codes are stored hashed.
//  - A code is accepted once: the time step it belongs to is recorded, and the
//    same or an older step is refused afterwards.
//
// Stored in user_mfa (scripts/add-mfa-and-password-reset.sql). Until that
// script has been run, `available()` is false and sign-in works as before:
// deploying the code first locks nobody out.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const supabase = require('./db');
const { OWNER } = require('./workspace');

const ISSUER = 'Skykapital E&S';
const STEP_SECONDS = 30;
const DIGITS = 6;
const DRIFT_STEPS = 1;          // a phone clock 30 s off still works
const RECOVERY_CODES = 10;
const CHALLENGE_LIFETIME = '10m';

// ── Who must use it ─────────────────────────────────────────────────────────
const isRequired = (user) => !!user && (user.role === 'admin' || user.username === OWNER);

// ── Base32 (RFC 4648), the alphabet authenticator apps expect ──────────────
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('bad base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

// ── TOTP ────────────────────────────────────────────────────────────────────
function hotp(secret, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, '0');
}
const stepAt = (ms) => Math.floor(ms / 1000 / STEP_SECONDS);

// The time step the code belongs to, or null. Compared in constant time.
function matchStep(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(now);
  let found = null;
  for (let d = -DRIFT_STEPS; d <= DRIFT_STEPS; d++) {
    const expected = hotp(secret, current + d);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code)) && found === null) found = current + d;
  }
  return found;
}

// ── Secret encryption ──────────────────────────────────────────────────────
// The key is MFA_ENCRYPTION_KEY when set, otherwise derived from JWT_SECRET
// (which the server already needs). Each stored secret says which one sealed
// it. If the key it was sealed with is changed, that account's two-step
// sign-in can no longer be checked and the owner has to reset it.
function keyFor(id) {
  if (id === 'k') {
    if (!process.env.MFA_ENCRYPTION_KEY) return null;
    return crypto.createHash('sha256').update('mfa-key|' + process.env.MFA_ENCRYPTION_KEY).digest();
  }
  if (id === 'j') return Buffer.from(crypto.hkdfSync('sha256', process.env.JWT_SECRET, 'skykapital', 'mfa-secret-v1', 32));
  return null;
}
function seal(plain) {
  const id = process.env.MFA_ENCRYPTION_KEY ? 'k' : 'j';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFor(id), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return ['v1', id, iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join(':');
}
function unseal(stored) {
  const [v, id, iv, tag, body] = String(stored || '').split(':');
  const key = keyFor(id);
  if (v !== 'v1' || !key) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]);
  } catch {
    return null;
  }
}

// ── Backup codes ───────────────────────────────────────────────────────────
// 10 characters from an alphabet without 0/O or 1/I/L, shown as xxxxx-xxxxx.
// 50 bits each: far too many to guess, so a plain SHA-256 is enough to store.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function newRecoveryCode() {
  let s = '';
  for (let i = 0; i < 10; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s.slice(0, 5) + '-' + s.slice(5);
}
const normaliseRecovery = (code) => String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hashRecovery = (code) => crypto.createHash('sha256').update('mfa-recovery|' + normaliseRecovery(code)).digest('hex');
function newRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
  return { codes, hashes: codes.map(hashRecovery) };
}

// ── Sign-in challenge ──────────────────────────────────────────────────────
// Between the right password and the code, the browser holds a short-lived
// signed note saying "this person gave the right password". It is signed
// with its own key, derived from JWT_SECRET, so it can never pass as a
// session token, and a session token can never pass as one of these.
const challengeKey = () => crypto.createHmac('sha256', process.env.JWT_SECRET).update('mfa-challenge-v1').digest();

// purpose: 'verify' (enter a code) or 'setup' (an admin must set it up first)
function issueChallenge(username, purpose) {
  return jwt.sign({ sub: username, typ: 'mfa', purpose, ims: Date.now() }, challengeKey(),
    { algorithm: 'HS256', expiresIn: CHALLENGE_LIFETIME });
}
// { username, purpose, ims } or null.
function readChallenge(token) {
  if (typeof token !== 'string' || token.length > 2000) return null;
  try {
    const p = jwt.verify(token, challengeKey(), { algorithms: ['HS256'] });
    if (p.typ !== 'mfa' || typeof p.sub !== 'string') return null;
    return { username: p.sub, purpose: p.purpose, ims: p.ims };
  } catch {
    return null;
  }
}

// ── Storage ────────────────────────────────────────────────────────────────
let state = 'unknown';             // 'unknown' | 'on' | 'off'
const missing = (error) =>
  /does not exist|could not find the table|PGRST205|42P01/i.test(`${error && error.code} ${error && error.message}`);
function off() {
  if (state !== 'off') console.warn('mfa: user_mfa table missing; run scripts/add-mfa-and-password-reset.sql. Two-step sign-in is off.');
  state = 'off';
}

// Whether the table is there. Checked once, then remembered.
async function available() {
  if (state !== 'unknown') return state === 'on';
  const { error } = await supabase.from('user_mfa').select('username').limit(1);
  if (error && missing(error)) off(); else if (!error) state = 'on';
  return state === 'on';
}

// The row for an account, or null. Throws on a database failure: "could not
// check" must not be read as "not turned on".
async function load(username) {
  if (!(await available())) return null;
  const { data, error } = await supabase.from('user_mfa').select('*').eq('username', username).maybeSingle();
  if (error) {
    if (missing(error)) { off(); return null; }
    throw error;
  }
  return data || null;
}
const isEnabled = (row) => !!(row && row.enabled_at);

// What the sign-in has to do next for this account: null (nothing, sign in),
// 'verify' (ask for a code) or 'setup' (an admin with nothing set up yet).
async function nextStep(user) {
  if (!(await available())) return null;
  const row = await load(user.username);
  if (isEnabled(row)) return 'verify';
  return isRequired(user) ? 'setup' : null;
}

// Start (or restart) a setup: a new secret, not active until a code from it
// has been entered. Returns what the screen shows.
async function beginSetup(username) {
  const secret = crypto.randomBytes(20);
  await supabase.from('user_mfa').delete().eq('username', username);
  const { error } = await supabase.from('user_mfa').insert({
    username, secret: seal(secret), enabled_at: null, last_step: null, recovery_codes: [],
  });
  if (error) throw error;
  const b32 = base32Encode(secret);
  const label = encodeURIComponent(ISSUER) + ':' + encodeURIComponent(username);
  const uri = `otpauth://totp/${label}?secret=${b32}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
  return { secret: b32.replace(/(.{4})/g, '$1 ').trim(), uri, qr: qrPath(uri) };
}

// The QR code as one SVG path (drawn by the page as a React attribute, never
// as HTML), in a square of `size` modules.
function qrPath(text) {
  const make = require('qrcode-generator');
  const qr = (make.default || make)(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return { size: n, path: d };
}

// Check a code (6 digits, or a backup code) against the account's secret.
// `pending`: accept the not-yet-active secret of a setup in progress.
// Returns { ok, used: 'totp' | 'recovery', left } or { ok: false, reason }.
async function check(username, code, { pending = false } = {}) {
  const row = await load(username);
  if (!row || (!pending && !isEnabled(row))) return { ok: false, reason: 'not_set_up' };
  const raw = String(code || '').trim().replace(/\s+/g, '');

  if (/^\d{6}$/.test(raw)) {
    const secret = unseal(row.secret);
    if (!secret) return { ok: false, reason: 'unreadable' };
    const step = matchStep(secret, raw);
    if (step === null) return { ok: false, reason: 'wrong' };
    // Replay: a code already used (or an older one) is refused.
    if (row.last_step != null && step <= Number(row.last_step)) return { ok: false, reason: 'reused' };
    const { error } = await supabase.from('user_mfa').update({ last_step: step, updated_at: new Date().toISOString() }).eq('username', username);
    if (error) throw error;
    return { ok: true, used: 'totp' };
  }

  if (!pending && normaliseRecovery(raw).length === 10) {
    const h = hashRecovery(raw);
    const codes = Array.isArray(row.recovery_codes) ? row.recovery_codes : [];
    const i = codes.findIndex(x => typeof x === 'string' && x.length === h.length
      && crypto.timingSafeEqual(Buffer.from(x), Buffer.from(h)));
    if (i < 0) return { ok: false, reason: 'wrong' };
    const rest = codes.filter((_, j) => j !== i);
    const { error } = await supabase.from('user_mfa').update({ recovery_codes: rest, updated_at: new Date().toISOString() }).eq('username', username);
    if (error) throw error;
    return { ok: true, used: 'recovery', left: rest.length };
  }
  return { ok: false, reason: 'wrong' };
}

// Finish a setup once a code from the new secret has been entered: turn it on
// and hand out the backup codes (shown once, stored hashed).
async function enable(username) {
  const { codes, hashes } = newRecoveryCodes();
  const now = new Date().toISOString();
  const { error } = await supabase.from('user_mfa')
    .update({ enabled_at: now, recovery_codes: hashes, updated_at: now }).eq('username', username);
  if (error) throw error;
  return codes;
}

async function regenerateRecoveryCodes(username) {
  const { codes, hashes } = newRecoveryCodes();
  const { error } = await supabase.from('user_mfa')
    .update({ recovery_codes: hashes, updated_at: new Date().toISOString() }).eq('username', username);
  if (error) throw error;
  return codes;
}

// Turn it off (the user, when allowed) or reset it (the owner, for a lost
// phone). An admin is then asked to set it up again at the next sign-in.
async function remove(username) {
  if (!(await available())) return;
  const { error } = await supabase.from('user_mfa').delete().eq('username', username);
  if (error && !missing(error)) throw error;
}

// The accounts that have it on, for the user list.
async function enabledUsernames() {
  if (!(await available())) return null;
  const { data, error } = await supabase.from('user_mfa').select('username, enabled_at');
  if (error) { if (missing(error)) { off(); return null; } throw error; }
  return new Set((data || []).filter(isEnabled).map(r => r.username));
}

async function status(user) {
  const on = await available();
  const row = on ? await load(user.username) : null;
  return {
    available: on,
    enabled: isEnabled(row),
    required: isRequired(user),
    recovery_codes_left: isEnabled(row) && Array.isArray(row.recovery_codes) ? row.recovery_codes.length : 0,
  };
}

module.exports = {
  isRequired, available, nextStep, beginSetup, check, enable, regenerateRecoveryCodes, remove,
  enabledUsernames, status, issueChallenge, readChallenge,
  // exported for tests
  _hotp: hotp, _base32Decode: base32Decode, _base32Encode: base32Encode, _stepAt: stepAt,
  _seal: seal, _unseal: unseal, _reset: () => { state = 'unknown'; },
  STEP_SECONDS,
};
