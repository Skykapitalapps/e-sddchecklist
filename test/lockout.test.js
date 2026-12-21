// Account lockout after failed sign-ins: the lock, its growing length, the
// alerts, the Admin panel list and unlock, and the fallback before the SQL
// script has been run. Same harness as security.test.js: no network, no
// real database.
const H = require('./helpers/harness');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { T, call, sign, U } = H;
const mailer = require(path.join(H.ROOT, 'server/mailer'));
const lockout = require(path.join(H.ROOT, 'server/lockout'));

const XHR = { 'X-Requested-With': 'XMLHttpRequest' };
let ipN = 0;
// Each test from its own address, so the per-IP limit (20 per 15 min) never
// gets in the way of counting per-account failures.
const freshIp = () => `198.51.100.${++ipN}`;
const login = (username, password, ip) =>
  call('POST', '/auth/login', null, { username, password }, { 'X-Real-IP': ip });

// Captured instead of sent.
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

const lockRow = (u) => T.account_locks.find(r => r.username === u);
const settle = () => new Promise(r => setTimeout(r, 50)); // background e-mail + log

test('5 wrong passwords lock the account; the 5th answer says so', async () => {
  const ip = freshIp();
  for (let i = 1; i <= 4; i++) {
    const r = await login('lock1@a.test', 'wrong-password-' + i, ip);
    assert.equal(r.status, 401, `attempt ${i} is an ordinary wrong password`);
  }
  const fifth = await login('lock1@a.test', 'wrong-password-5', ip);
  assert.equal(fifth.status, 429);
  assert.equal(fifth.data.locked, true);
  assert.match(fifth.data.error, /locked for 15 more minutes/);
  assert.equal(lockRow('lock1@a.test').lock_level, 1);
});

test('while locked, even the right password is refused, and no session is given', async () => {
  const r = await login('lock1@a.test', H.PASSWORD, freshIp());
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('set-cookie'), null);
  const ev = T.security_events.filter(e => e.event === 'login_blocked' && e.username === 'lock1@a.test');
  assert.ok(ev.some(e => e.detail.reason === 'locked'));
});

test('the lock grows: 15 min, then 1 hour, then 24 hours', async () => {
  const lockOnce = async () => {
    const ip = freshIp();
    let r;
    for (let i = 0; i < 5; i++) r = await login('lock2@a.test', 'nope-' + i, ip);
    return r;
  };
  const minutes = (u) => Math.round((new Date(lockRow(u).locked_until).getTime() - Date.now()) / 60000);

  assert.match((await lockOnce()).data.error, /15 more minutes/);
  assert.equal(minutes('lock2@a.test'), 15);
  lockRow('lock2@a.test').locked_until = new Date(Date.now() - 1000).toISOString(); // lock ran out
  assert.match((await lockOnce()).data.error, /60 more minutes/);
  assert.equal(minutes('lock2@a.test'), 60);
  lockRow('lock2@a.test').locked_until = new Date(Date.now() - 1000).toISOString();
  assert.match((await lockOnce()).data.error, /1440 more minutes/);
  assert.equal(minutes('lock2@a.test'), 1440);
});

test('the owner and the user are e-mailed once, with no password in the message', async () => {
  const ip = freshIp();
  for (let i = 0; i < 5; i++) await login('lock3@a.test', 'secret-guess-' + i, ip);
  await settle();
  const toOwner = sent.find(m => m.to === 'owner@x.test');
  const toUser = sent.find(m => m.to === 'lock3@a.test');
  assert.ok(toOwner, 'owner alerted');
  assert.ok(toUser, 'account holder alerted');
  assert.match(toOwner.subject, /Account locked .*lock3@a\.test/);
  assert.match(toOwner.text, new RegExp(ip.replace(/\./g, '\\.')));
  for (const m of sent) {
    assert.equal(/secret-guess/.test(JSON.stringify(m)), false, 'no guessed password in any e-mail');
    assert.equal(m.html, undefined, 'plain text only');
  }
  const ev = T.security_events.find(e => e.event === 'account_locked' && e.username === 'lock3@a.test');
  assert.deepEqual(ev.detail.alerts, { owner: 'sent', user: 'sent' });

  // Locked again within the hour: no second e-mail.
  lockRow('lock3@a.test').locked_until = new Date(Date.now() - 1000).toISOString();
  sent = [];
  for (let i = 0; i < 5; i++) await login('lock3@a.test', 'again-' + i, freshIp());
  await settle();
  assert.equal(sent.length, 0, 'at most one alert per account per hour');
});

test('the sign-in answer does not wait for the e-mail', async () => {
  const slowSend = mailer.send;
  mailer.send = () => new Promise(r => setTimeout(() => r({ sent: true }), 1500));
  try {
    const ip = freshIp();
    for (let i = 0; i < 4; i++) await login('lock4@a.test', 'x' + i, ip);
    const t = Date.now();
    const r = await login('lock4@a.test', 'x4', ip);
    assert.equal(r.status, 429);
    assert.ok(Date.now() - t < 1000, `answered in ${Date.now() - t} ms`);
  } finally { mailer.send = slowSend; }
});

test('a made-up address is refused at the same attempt, the same way', async () => {
  const ip = freshIp();
  for (let i = 1; i <= 4; i++) assert.equal((await login('nobody-here@a.test', 'w' + i, ip)).status, 401);
  const fifth = await login('nobody-here@a.test', 'w5', ip);
  assert.equal(fifth.status, 429);
  assert.match(fifth.data.error, /locked for 15 more minutes/);
  assert.equal(lockRow('nobody-here@a.test'), undefined, 'unknown names never fill the lock table');
});

test('a successful sign-in resets the failure count', async () => {
  const ip = freshIp();
  for (let i = 0; i < 4; i++) await login('lock5@a.test', 'bad' + i, ip);
  assert.equal((await login('lock5@a.test', H.PASSWORD, ip)).status, 200);
  assert.equal(lockRow('lock5@a.test').failures, 0);
  assert.equal((await login('lock5@a.test', 'bad-again', ip)).status, 401, 'not locked by one more mistake');
});

test("the owner's own account is locked for 15 minutes at most", async () => {
  const owner = U('owner');
  const r0 = lockRow(owner.username);
  if (r0) Object.assign(r0, { lock_level: 0, locked_until: null, failures: 0, first_failed_at: null });
  for (let round = 0; round < 3; round++) {
    const ip = freshIp();
    let r;
    for (let i = 0; i < 5; i++) r = await login(owner.username, 'guess' + round + i, ip);
    assert.match(r.data.error, /15 more minutes/, `round ${round + 1}`);
    lockRow(owner.username).locked_until = new Date(Date.now() - 1000).toISOString();
  }
});

test('Admin panel: only the owner sees locked accounts and can unlock', async () => {
  const admin = sign(U('admin1')), owner = sign(U('owner'));
  // Lock lock1 again (an earlier test's lock may have been changed).
  Object.assign(lockRow('lock1@a.test'), { locked_until: new Date(Date.now() + 10 * 60e3).toISOString() });

  assert.equal((await call('GET', '/admin/account-locks', admin)).status, 403);
  assert.equal((await call('POST', '/admin/account-locks/unlock', admin, { username: 'lock1@a.test' })).status, 403);

  const list = await call('GET', '/admin/account-locks', owner);
  assert.equal(list.status, 200);
  assert.equal(list.data.email_configured, true);
  const row = list.data.accounts.find(a => a.username === 'lock1@a.test');
  assert.equal(row.locked, true);

  const un = await call('POST', '/admin/account-locks/unlock', owner, { username: 'lock1@a.test' });
  assert.equal(un.status, 200);
  assert.equal(lockRow('lock1@a.test').locked_until, null);
  assert.ok(T.security_events.some(e => e.event === 'account_unlocked' && e.username === 'lock1@a.test'));
  assert.equal((await login('lock1@a.test', H.PASSWORD, freshIp())).status, 200, 'can sign in again');

  assert.equal((await call('POST', '/admin/account-locks/unlock', owner, { username: 'nobody@x.test' })).status, 404);
  assert.equal((await call('POST', '/admin/account-locks/unlock', owner, { username: ['x'] })).status, 400);
});

test('unlock from the browser needs the anti-forgery header, like every change', async () => {
  // A real session cookie, as the browser holds it after signing in (the
  // owner's sign-in itself now has a second step, see mfa.test.js).
  const cookie = { cookie: 'sk_session=' + H.session().issueToken(U('owner')).token };
  assert.equal((await call('POST', '/admin/account-locks/unlock', cookie, { username: 'lock2@a.test' })).status, 403);
  assert.equal((await call('POST', '/admin/account-locks/unlock', cookie, { username: 'lock2@a.test' }, XHR)).status, 200);
});

test('no e-mail set up: the lock still works and the log says why nobody was told', async () => {
  mailOn = false;
  const u = 'lock5@a.test';
  Object.assign(lockRow(u), { notified_at: null, locked_until: null, failures: 0, first_failed_at: null });
  const ip = freshIp();
  let r;
  for (let i = 0; i < 5; i++) r = await login(u, 'z' + i, ip);
  await settle();
  assert.equal(r.status, 429);
  assert.equal(sent.length, 0);
  const ev = T.security_events.filter(e => e.event === 'account_locked' && e.username === u).pop();
  assert.equal(ev.detail.alerts.owner, 'not_configured');
  const list = await call('GET', '/admin/account-locks', sign(U('owner')));
  assert.equal(list.data.email_configured, false);
});

// Last: it switches the lockout off for the rest of this process.
test('before the SQL script is run, the earlier per-username pause still protects', async () => {
  H.rpcMissing.add('register_login_failure');
  T.account_locks.length = 0;   // and the table reads come back empty
  lockout._reset();
  const ip = freshIp();
  let r;
  for (let i = 0; i < 5; i++) r = await login('viewer1@a.test', 'q' + i, ip);
  assert.equal(r.status, 429, 'paused after 5 failures');
  assert.equal(lockout.available(), false);
});
