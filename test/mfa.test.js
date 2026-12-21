// Two-step sign-in (authenticator app) and "forgot password". Same harness as
// the other tests: the real app, a fake database, no network.
const H = require('./helpers/harness');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { T, call, sign, U } = H;
// A session token as the server issues it (millisecond issue time), so one
// issued right after a "sign out everywhere" in the same second is not
// mistaken for an older one.
const tokenFor = (prefix) => H.session().issueToken(U(prefix)).token;
const mfa = require(path.join(H.ROOT, 'server/mfa'));
const mailer = require(path.join(H.ROOT, 'server/mailer'));
const passwordReset = require(path.join(H.ROOT, 'server/passwordReset'));

const XHR = { 'X-Requested-With': 'XMLHttpRequest' };
let ipN = 0;
const freshIp = () => `203.0.113.${++ipN}`;
const login = (username, password = H.PASSWORD, ip = freshIp()) =>
  call('POST', '/auth/login', null, { username, password }, { 'X-Real-IP': ip });
const cookieOf = (r) => {
  const c = r.headers.get('set-cookie');
  return c ? { cookie: String(c).split(';')[0] } : null;
};
const settle = () => new Promise(r => setTimeout(r, 50));

// The code an authenticator app would show, `ahead` steps from now.
const secrets = new Map();
const codeFor = (username, ahead = 0) =>
  mfa._hotp(secrets.get(username), mfa._stepAt(Date.now()) + ahead);
const mfaRow = (u) => T.user_mfa.find(r => r.username === u);
// Lets a test use "the current code" again, as if 30 s had passed.
const nextWindow = (u) => { const r = mfaRow(u); if (r) r.last_step = null; };

let sent = [];
let mailOn = true;
const realSend = mailer.send, realConfigured = mailer.configured;
before(() => {
  H.start();
  mailer.send = async (m) => { sent.push(m); return { sent: true, via: 'test' }; };
  mailer.configured = () => mailOn;
});
after(() => { mailer.send = realSend; mailer.configured = realConfigured; H.stop(); });
beforeEach(() => { sent = []; mailOn = true; });

// Sets up two-step sign-in for an admin through the sign-in screens.
async function setUpAtSignIn(username) {
  const first = await login(username);
  assert.equal(first.status, 200);
  assert.equal(first.data.mfa, 'setup');
  const setup = await call('POST', '/auth/mfa/setup', null, { challenge: first.data.challenge });
  assert.equal(setup.status, 200);
  secrets.set(username, mfa._base32Decode(setup.data.secret));
  const done = await call('POST', '/auth/mfa/setup/confirm', null, { challenge: first.data.challenge, code: codeFor(username) });
  assert.equal(done.status, 200);
  return { first, setup, done };
}

// ── The code itself ────────────────────────────────────────────────────────

test('codes match the RFC 6238 test values', () => {
  const key = Buffer.from('12345678901234567890');
  assert.equal(mfa._hotp(key, 1), '287082');          // T = 59 s
  assert.equal(mfa._hotp(key, 37037036), '081804');   // T = 1111111109 s
  assert.equal(mfa._base32Encode(mfa._base32Decode('JBSWY3DPEHPK3PXP')), 'JBSWY3DPEHPK3PXP');
});

test('the stored secret is encrypted, and a changed byte is refused', () => {
  const sealed = mfa._seal(Buffer.from('a secret of twenty b'));
  assert.ok(!sealed.includes('a secret'));
  assert.equal(mfa._unseal(sealed).toString(), 'a secret of twenty b');
  const parts = sealed.split(':');
  parts[4] = (parts[4][0] === 'A' ? 'B' : 'A') + parts[4].slice(1);
  assert.equal(mfa._unseal(parts.join(':')), null);
});

// ── Admins: required, set up at the next sign-in ───────────────────────────

test('an admin with no two-step sign-in gets no session from the password alone', async () => {
  const r = await login('mfaadmin@a.test');
  assert.equal(r.status, 200);
  assert.equal(r.data.mfa, 'setup');
  assert.ok(r.data.challenge);
  assert.equal(r.headers.get('set-cookie'), null, 'no session cookie yet');
  assert.equal(r.data.username, undefined, 'no profile yet');
  // The challenge is not a session, whichever way it is sent.
  assert.equal((await call('GET', '/auth/me', r.data.challenge)).status, 401);
  assert.equal((await call('GET', '/auth/me', { cookie: 'sk_session=' + r.data.challenge })).status, 401);
  // Nor is it accepted to enter a code: it is a setup challenge.
  assert.equal((await call('POST', '/auth/mfa/verify', null, { challenge: r.data.challenge, code: '123456' })).status, 400);
});

test('setup: QR code, a wrong code refused, the right one signs in and gives 10 backup codes', async () => {
  const first = await login('mfaadmin@a.test');
  const setup = await call('POST', '/auth/mfa/setup', null, { challenge: first.data.challenge });
  assert.equal(setup.status, 200);
  assert.match(setup.data.uri, /^otpauth:\/\/totp\//);
  assert.ok(setup.data.qr.size > 20 && /^M\d/.test(setup.data.qr.path));
  secrets.set('mfaadmin@a.test', mfa._base32Decode(setup.data.secret));

  const row = mfaRow('mfaadmin@a.test');
  assert.ok(!row.secret.includes(setup.data.secret.replace(/ /g, '')), 'secret stored encrypted');
  assert.equal(row.enabled_at, null, 'not on until a code is entered');

  const wrong = await call('POST', '/auth/mfa/setup/confirm', null, { challenge: first.data.challenge, code: '000000' === codeFor('mfaadmin@a.test') ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.headers.get('set-cookie'), null);

  const done = await call('POST', '/auth/mfa/setup/confirm', null, { challenge: first.data.challenge, code: codeFor('mfaadmin@a.test') });
  assert.equal(done.status, 200);
  assert.ok(cookieOf(done), 'signed in');
  assert.equal(done.data.username, 'mfaadmin@a.test');
  assert.equal(done.data.recovery_codes.length, 10);
  assert.match(done.data.recovery_codes[0], /^[a-z2-9]{5}-[a-z2-9]{5}$/);
  assert.ok(row.enabled_at);
  assert.ok(!row.recovery_codes.includes(done.data.recovery_codes[0]), 'backup codes stored hashed');
  assert.ok(T.security_events.some(e => e.event === 'mfa_enabled' && e.username === 'mfaadmin@a.test'));

  // A second setup over a finished one is refused.
  const again = await login('mfaadmin@a.test');
  assert.equal(again.data.mfa, 'verify');
  const st = await call('POST', '/auth/mfa/setup', tokenFor('mfaadmin@a.test'), {});
  assert.equal(st.status, 409);
  globalThis.__adminCodes = done.data.recovery_codes;
});

test('next sign-in asks for the code; a code works once', async () => {
  const u = 'mfaadmin@a.test';
  nextWindow(u);
  const first = await login(u);
  assert.equal(first.data.mfa, 'verify');
  assert.equal(first.headers.get('set-cookie'), null);

  const code = codeFor(u);
  const ok = await call('POST', '/auth/mfa/verify', null, { challenge: first.data.challenge, code });
  assert.equal(ok.status, 200);
  assert.ok(cookieOf(ok));
  const me = await call('GET', '/auth/me', cookieOf(ok));
  assert.equal(me.data.username, u);

  // The same code, replayed on a fresh sign-in, is refused.
  const second = await login(u);
  const replay = await call('POST', '/auth/mfa/verify', null, { challenge: second.data.challenge, code });
  assert.equal(replay.status, 400);
  assert.equal(replay.headers.get('set-cookie'), null);
  assert.ok(T.security_events.some(e => e.event === 'mfa_failed' && e.detail.reason === 'reused'));
});

test('a backup code signs in once, and says how many are left', async () => {
  const u = 'mfaadmin@a.test';
  const [code] = globalThis.__adminCodes;
  const first = await login(u);
  const r = await call('POST', '/auth/mfa/verify', null, { challenge: first.data.challenge, code: code.toUpperCase() });
  assert.equal(r.status, 200);
  assert.equal(r.data.recovery_codes_left, 9);
  const again = await login(u);
  assert.equal((await call('POST', '/auth/mfa/verify', null, { challenge: again.data.challenge, code })).status, 400);
  assert.ok(T.security_events.some(e => e.event === 'mfa_recovery_used' && e.username === u));
});

test('wrong codes lock the account like wrong passwords; re-entering the password does not reset the count', async () => {
  const u = 'mfaadmin2@a.test';
  await setUpAtSignIn(u);
  const ip = freshIp();
  const bad = (n) => String((Number(codeFor(u)) + 500000 + n) % 1000000).padStart(6, '0');
  let first = await login(u, H.PASSWORD, ip);
  for (let i = 0; i < 4; i++) {
    const r = await call('POST', '/auth/mfa/verify', null, { challenge: first.data.challenge, code: bad(i) }, { 'X-Real-IP': ip });
    assert.equal(r.status, 400, `wrong code ${i + 1}`);
  }
  // The right password again: the count must still be at 4.
  first = await login(u, H.PASSWORD, ip);
  assert.equal(first.data.mfa, 'verify');
  const fifth = await call('POST', '/auth/mfa/verify', null, { challenge: first.data.challenge, code: bad(9) }, { 'X-Real-IP': ip });
  assert.equal(fifth.status, 429);
  assert.equal(fifth.data.locked, true);
  // Locked: the right code is refused too, and so is the password.
  nextWindow(u);
  const after = await call('POST', '/auth/mfa/verify', null, { challenge: first.data.challenge, code: codeFor(u) }, { 'X-Real-IP': ip });
  assert.equal(after.status, 429);
  assert.equal((await login(u)).status, 429);
});

test('a forged, expired or foreign challenge is refused', async () => {
  const u = U('mfaadmin@a.test');
  const forged = H.jwt.sign({ sub: u.username, typ: 'mfa', purpose: 'verify', ims: Date.now() }, process.env.JWT_SECRET, { expiresIn: '5m' });
  const r1 = await call('POST', '/auth/mfa/verify', null, { challenge: forged, code: codeFor(u.username) });
  assert.equal(r1.status, 400);
  assert.equal(r1.data.restart, true);
  const r2 = await call('POST', '/auth/mfa/verify', null, { challenge: sign(u), code: '123456' });
  assert.equal(r2.status, 400, 'a session token is not a challenge');
  const old = mfa.issueChallenge(u.username, 'verify');
  const later = Date.now() + 11 * 60 * 1000;
  const realNow = Date.now;
  Date.now = () => later;
  try {
    assert.equal(mfa.readChallenge(old), null, 'gone after 10 minutes');
  } finally { Date.now = realNow; }
});

// ── Everyone else: optional, from Settings ─────────────────────────────────

test('a viewer signs in with the password alone until they turn it on', async () => {
  const r = await login('mfa1@a.test');
  assert.equal(r.status, 200);
  assert.equal(r.data.username, 'mfa1@a.test');
  assert.ok(cookieOf(r));
  const st = await call('GET', '/auth/mfa', cookieOf(r));
  assert.deepEqual(st.data, { available: true, enabled: false, required: false, recovery_codes_left: 0 });
});

test('turning it on from Settings signs out other sessions; then sign-in asks for the code', async () => {
  const u = 'mfa1@a.test';
  const other = cookieOf(await login(u));
  await new Promise(r => setTimeout(r, 5));
  const mine = cookieOf(await login(u));
  // Needs the anti-forgery header, like every change made with the cookie.
  assert.equal((await call('POST', '/auth/mfa/setup', mine, {})).status, 403);
  const setup = await call('POST', '/auth/mfa/setup', mine, {}, XHR);
  assert.equal(setup.status, 200);
  secrets.set(u, mfa._base32Decode(setup.data.secret));
  const done = await call('POST', '/auth/mfa/setup/confirm', mine, { code: codeFor(u) }, XHR);
  assert.equal(done.status, 200);
  assert.equal(done.data.recovery_codes.length, 10);
  const fresh = cookieOf(done);
  assert.ok(fresh, 'this browser gets a new session');
  assert.equal((await call('GET', '/auth/me', other)).status, 401, 'the other session is signed out');
  assert.equal((await call('GET', '/auth/me', fresh)).status, 200);
  const st = await call('GET', '/auth/mfa', fresh);
  assert.equal(st.data.enabled, true);
  assert.equal(st.data.recovery_codes_left, 10);

  const next = await login(u);
  assert.equal(next.data.mfa, 'verify');
  assert.equal(next.headers.get('set-cookie'), null);
});

test('new backup codes need a code; turning it off needs the password and a code; admins cannot turn it off', async () => {
  const u = 'mfa1@a.test';
  const tok = tokenFor(u);
  assert.equal((await call('POST', '/auth/mfa/recovery-codes', tok, { code: '000001' })).status, 400);
  nextWindow(u);
  const renewed = await call('POST', '/auth/mfa/recovery-codes', tok, { code: codeFor(u) });
  assert.equal(renewed.status, 200);
  assert.equal(renewed.data.recovery_codes.length, 10);

  nextWindow(u);
  assert.equal((await call('POST', '/auth/mfa/disable', tok, { password: 'not it', code: codeFor(u) })).status, 400);
  assert.ok(mfaRow(u).enabled_at, 'still on');
  const off = await call('POST', '/auth/mfa/disable', tok, { password: H.PASSWORD, code: renewed.data.recovery_codes[0] });
  assert.equal(off.status, 200);
  assert.equal(mfaRow(u), undefined);
  assert.equal((await login(u)).data.username, u, 'password alone again');

  const admin = await call('POST', '/auth/mfa/disable', tokenFor('mfaadmin@a.test'), { password: H.PASSWORD, code: '123456' });
  assert.equal(admin.status, 403);
});

// ── The owner's User Access page ──────────────────────────────────────────

test('the owner sees who has it on and can reset it for a lost phone, but not their own', async () => {
  const owner = tokenFor('owner');
  const list = await call('GET', '/users', owner);
  const row = list.data.find(x => x.username === 'mfaadmin@a.test');
  assert.equal(row.mfa, true);
  assert.equal(row.mfa_required, true);
  assert.equal(list.data.find(x => x.username === 'viewer1@a.test').mfa_required, false);

  assert.equal((await call('DELETE', '/users/mfaadmin%40a.test/mfa', tokenFor('admin1'))).status, 403, 'owner only');
  assert.equal((await call('DELETE', `/users/${encodeURIComponent('owner@x.test')}/mfa`, owner)).status, 400);
  assert.equal((await call('DELETE', '/users/nobody%40a.test/mfa', owner)).status, 404);
  const r = await call('DELETE', '/users/mfaadmin%40a.test/mfa', owner);
  assert.equal(r.status, 200);
  assert.equal(mfaRow('mfaadmin@a.test'), undefined);
  assert.ok(T.security_events.some(e => e.event === 'mfa_reset' && e.username === 'mfaadmin@a.test'));
  // An admin is asked to set it up again at once.
  assert.equal((await login('mfaadmin@a.test')).data.mfa, 'setup');
});

// ── Forgot password ───────────────────────────────────────────────────────

const forgot = (username, headers = {}) =>
  call('POST', '/auth/forgot-password', null, { username }, { 'X-Real-IP': freshIp(), ...headers });
const linkToken = (m) => /#token=([A-Za-z0-9_-]{43})/.exec(m.text)[1];

test('without e-mail set up, the page is told it is not available (for every address alike)', async () => {
  mailOn = false;
  const a = await forgot('reset1@a.test');
  const b = await forgot('no-such-person@a.test');
  assert.equal(a.status, 503);
  assert.deepEqual(a.data, b.data);
});

test('the same answer for a real and a made-up address; only the real one gets a link', async () => {
  const real = await forgot('reset1@a.test', { Host: 'evil.example' });
  const fake = await forgot('no-such-person@a.test');
  assert.equal(real.status, 200);
  assert.deepEqual(real.data, fake.data);
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'reset1@a.test');
  // Built from FRONTEND_URL, never from the Host header.
  assert.match(sent[0].text, /https:\/\/app\.example\.test\/reset-password#token=/);
  assert.ok(!sent[0].text.includes('evil.example'));
  const token = linkToken(sent[0]);
  const row = T.password_resets.find(r => r.username === 'reset1@a.test' && !r.used_at);
  assert.ok(row);
  assert.notEqual(row.token_hash, token, 'only a hash is stored');
  assert.ok(!JSON.stringify(T.password_resets).includes(token));
  globalThis.__resetToken = token;
});

test('the link sets a new password once, signs out every session and ends a lock', async () => {
  const u = 'reset1@a.test';
  const token = globalThis.__resetToken;
  const before = cookieOf(await login(u));
  T.account_locks.push({ username: u, failures: 0, lock_level: 1, locked_until: new Date(Date.now() + 600e3).toISOString() });

  assert.equal((await call('POST', '/auth/reset-password/check', null, { token })).status, 200);
  const weak = await call('POST', '/auth/reset-password', null, { token, new_password: 'short' });
  assert.equal(weak.status, 400);
  const ok = await call('POST', '/auth/reset-password', null, { token, new_password: 'a brand new password' });
  assert.equal(ok.status, 200, 'a too-short try does not use the link up');
  assert.equal(ok.headers.get('set-cookie'), null, 'no session from the link itself');

  assert.equal((await call('GET', '/auth/me', before)).status, 401, 'old session signed out');
  assert.equal((await login(u, H.PASSWORD)).status, 401, 'old password gone');
  assert.equal((await login(u, 'a brand new password')).status, 200, 'new password works, lock ended');
  const again = await call('POST', '/auth/reset-password', null, { token, new_password: 'another new password' });
  assert.equal(again.status, 400);
  assert.equal(again.data.expired, true);
  await settle();
  assert.ok(sent.some(m => m.to === u && /password was changed/i.test(m.subject)));
  assert.ok(T.security_events.some(e => e.event === 'password_reset_completed' && e.username === u));
});

test('a link expires, and asking again cancels the earlier link', async () => {
  const u = 'reset2@a.test';
  await forgot(u); await settle();
  const first = linkToken(sent.pop());
  await forgot(u); await settle();
  const second = linkToken(sent.pop());
  assert.equal((await call('POST', '/auth/reset-password/check', null, { token: first })).status, 400);
  assert.equal((await call('POST', '/auth/reset-password/check', null, { token: second })).status, 200);
  T.password_resets.find(r => r.token_hash === passwordReset._hashToken(second)).expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await call('POST', '/auth/reset-password', null, { token: second, new_password: 'long enough password' })).status, 400);
  assert.equal((await call('POST', '/auth/reset-password', null, { token: 'x'.repeat(43), new_password: 'long enough password' })).status, 400);
});

test('at most 3 links per address per hour', async () => {
  const u = 'reset2@a.test';
  // Two were asked for above.
  await forgot(u); await settle();
  assert.equal(sent.length, 1);
  const r = await forgot(u); await settle();
  assert.equal(r.status, 200, 'same answer');
  assert.equal(sent.length, 1, 'but no fourth e-mail');
});

test('a new password does not get past two-step sign-in', async () => {
  const u = 'mfaadmin2@a.test';
  T.account_locks = T.account_locks.filter(r => r.username !== u);
  await forgot(u); await settle();
  const token = linkToken(sent.pop());
  assert.equal((await call('POST', '/auth/reset-password', null, { token, new_password: 'reset but still two-step' })).status, 200);
  const r = await login(u, 'reset but still two-step');
  assert.equal(r.data.mfa, 'verify');
  assert.equal(r.headers.get('set-cookie'), null);
});

// Last: it switches two-step sign-in off for the rest of this process.
test('before the SQL script is run, sign-in works as it did', async () => {
  H.tablesMissing.add('user_mfa');
  H.tablesMissing.add('password_resets');
  mfa._reset();
  passwordReset._reset();
  const r = await login('admin1@a.test');
  assert.equal(r.status, 200);
  assert.equal(r.data.username, 'admin1@a.test', 'admins are not shut out');
  assert.ok(cookieOf(r));
  assert.equal((await forgot('reset1@a.test')).status, 503);
  const st = await call('GET', '/auth/mfa', tokenFor('admin1'));
  assert.equal(st.data.available, false);
});
