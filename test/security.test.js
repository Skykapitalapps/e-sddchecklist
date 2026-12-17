// Security regression tests for the API: each test is an attack that the
// December 2026 hardening closed, or a normal use that must keep working.
// Run with `npm test`. No network, no real database (see helpers/harness.js).
const H = require('./helpers/harness');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { T, call, sign, U, storageCalls } = H;
const who = {};

before(() => {
  H.start();
  Object.assign(who, {
    admin: U('admin1'), adminB: U('admin2'), owner: U('owner'), viewer: U('viewer1'),
    build: U('build1'), field: U('field1'), esg: U('esg1'), fresh: U('new@'), sub: U('sub1'),
  });
});
after(() => H.stop());

// ---- sessions ---------------------------------------------------------------

test('no credentials -> 401', async () => {
  assert.equal((await call('GET', '/map')).status, 401);
});

test('token of a deleted account -> 401', async () => {
  const ghost = sign({ username: 'ghost@x.test', role: 'admin', workspace_id: 1 });
  assert.equal((await call('GET', '/projects', ghost)).status, 401);
});

test('role claimed in the token is ignored; the account row decides', async () => {
  const lie = sign(who.build, { role: 'admin' });
  assert.equal((await call('GET', '/users/assignable', lie)).status, 403);
});

test('token issued before a password change is refused, a fresh one works', async () => {
  const old = H.jwt.sign(
    { username: who.admin.username, role: 'admin', workspace_id: 1, iat: Math.floor(Date.now() / 1000) - 3600 },
    process.env.JWT_SECRET, { expiresIn: '8h' });
  who.admin.tokens_valid_after = new Date(Date.now() - 1000).toISOString();
  H.session().forgetAccount(who.admin.username);
  assert.equal((await call('GET', '/projects', old)).status, 401);
  assert.equal((await call('GET', '/projects', sign(who.admin))).status, 200);
});

test('unsigned (alg none) and wrongly signed tokens are refused', async () => {
  const none = H.jwt.sign({ username: who.owner.username }, null, { algorithm: 'none' });
  assert.equal((await call('GET', '/projects', none)).status, 401);
  const forged = H.jwt.sign({ username: who.owner.username, role: 'admin' }, 'wrong-secret');
  assert.equal((await call('GET', '/projects', forged)).status, 401);
});

test('an account with no workspace is refused once there are several clients', async () => {
  assert.equal((await call('GET', '/projects', sign(who.fresh))).status, 403);
});

test('a deactivated workspace locks out live sessions, and reactivation restores them', async () => {
  T.workspaces[1].is_active = false; H.workspace().forgetWorkspaces();
  assert.equal((await call('GET', '/projects', sign(who.adminB))).status, 403);
  T.workspaces[1].is_active = true; H.workspace().forgetWorkspaces();
  assert.equal((await call('GET', '/projects', sign(who.adminB))).status, 200);
});

// ---- assignable users -------------------------------------------------------

test('assignable users: only the caller\'s workspace, and only check-list roles', async () => {
  const a = await call('GET', '/users/assignable', sign(who.admin));
  assert.equal(a.status, 200);
  for (const x of a.data) {
    assert.equal(T.users.find(u => u.username === x.username).workspace_id, 1, x.username);
  }
  assert.equal((await call('GET', '/users/assignable', sign(who.build))).status, 403);
});

// ---- uploads ----------------------------------------------------------------

test('F1: a dot-segment project_id is refused before any storage call', async () => {
  storageCalls.length = 0;
  const r = await call('POST', '/files/request-upload', sign(who.admin),
    { filename: 'a.pdf', project_id: '../../../../bucket/Data-room/empty#' });
  assert.equal(r.status, 404);
  assert.equal(storageCalls.length, 0);
});

test('upload URL for another client\'s project is refused; own project works', async () => {
  assert.equal((await call('POST', '/files/request-upload', sign(who.admin), { filename: 'a.pdf', project_id: 20 })).status, 404);
  const ok = await call('POST', '/files/request-upload', sign(who.admin), { filename: 'a.pdf', project_id: 10 });
  assert.equal(ok.status, 200);
  assert.match(ok.data.storedPath, /^10\/\d+-\d+\.pdf$/);
});

test('F3: confirm-upload accepts only the path the server issued', async () => {
  const r = await call('POST', '/files/confirm-upload', sign(who.admin),
    { storedPath: 'grievances/1/../../x#', filename: 'a.pdf', project_id: 10 });
  assert.equal(r.status, 400);
});

test('F8: a file cannot be attached to another client\'s check-list item', async () => {
  const r = await call('POST', '/files/confirm-upload', sign(who.admin),
    { storedPath: '10/123-456.pdf', filename: 'a.pdf', project_id: 10, item_id: 400 });
  assert.equal(r.status, 404);
});

test('normal file confirm works', async () => {
  const r = await call('POST', '/files/confirm-upload', sign(who.admin),
    { storedPath: '10/123-456.pdf', filename: 'a.pdf', project_id: 10 });
  assert.equal(r.status, 201);
});

test('F29: an oversize upload is refused and removed from storage', async () => {
  storageCalls.length = 0;
  const r = await call('POST', '/files/confirm-upload', sign(who.admin),
    { storedPath: '10/999-1.pdf', filename: 'a.pdf', project_id: 10 });
  assert.equal(r.status, 400);
  assert.ok(storageCalls.some(c => c[0] === 'remove'));
});

test('grievance forms: normal confirm works, a dot-segment path is refused', async () => {
  const ok = await call('POST', '/grievances/300/forms/confirm-upload', sign(who.admin),
    { storedPath: 'grievances/300/grievance_form-123.pdf', filename: 'f.pdf', doc_type: 'grievance_form' });
  assert.equal(ok.status, 201);
  const bad = await call('POST', '/grievances/300/forms/confirm-upload', sign(who.sub),
    { storedPath: 'grievances/300/../../../../../bucket/Data-room/empty', filename: 'f.pdf', doc_type: 'grievance_form' });
  assert.equal(bad.status, 400);
});

test('an old poisoned stored_path is refused at download, before signing', async () => {
  T.files.push({ id: 900, grievance_id: 300, stored_path: 'grievances/300/../x#', filename: 'p', workspace_id: 1 });
  storageCalls.length = 0;
  assert.equal((await call('GET', '/grievances/300/forms/900/download', sign(who.admin))).status, 400);
  assert.equal(storageCalls.length, 0);
});

// ---- map --------------------------------------------------------------------

test('map: malformed coordinates and oversize text are refused', async () => {
  assert.equal((await call('POST', '/map', sign(who.field), { project: 'P', type: 'extraction', name: 't', coordinates: ['a', 'b'] })).status, 400);
  assert.equal((await call('POST', '/map', sign(who.admin), { project: 'P', type: 'extraction', name: 'x'.repeat(5000), coordinates: [3, 6] })).status, 400);
  assert.equal((await call('PATCH', '/map/100', sign(who.build), { coordinates: 'xx' })).status, 400);
});

test('map: a colour carrying extra CSS is refused (style-attribute injection)', async () => {
  const r = await call('POST', '/map', sign(who.admin),
    { project: 'P', type: 'extraction', name: 't', coordinates: [3, 6], color: 'red;background:url(//evil.test/x)' });
  assert.equal(r.status, 400);
  assert.equal((await call('PATCH', '/map/100', sign(who.admin), { color: 'expression(alert(1))' })).status, 400);
  assert.equal((await call('POST', '/map', sign(who.admin),
    { project: 'P', type: 'extraction', name: 't', coordinates: [3, 6], color: '#FFD400' })).status, 201);
});

test('map: a valid point is accepted', async () => {
  assert.equal((await call('POST', '/map', sign(who.field), { project: 'P', type: 'extraction', name: 'ok', coordinates: [3.1, 6.2] })).status, 201);
});

test('map: field accounts see only their own features; admins only their workspace', async () => {
  const fl = await call('GET', '/map', sign(who.field));
  assert.equal(fl.status, 200);
  assert.ok(fl.data.length > 0);
  assert.ok(fl.data.every(f => f.created_by === who.field.username));
  const al = await call('GET', '/map', sign(who.admin));
  assert.ok(al.data.length >= 2);
  assert.ok(al.data.every(f => f.workspace_id === 1));
});

test('map comments: viewers cannot post, foreign features are invisible', async () => {
  assert.equal((await call('POST', '/map/100/comments', sign(who.viewer), { body: 'x' })).status, 403);
  assert.equal((await call('POST', '/map/200/comments', sign(who.admin), { body: 'x' })).status, 404);
  assert.equal((await call('GET', '/map/100/comments', sign(who.field))).status, 404);
  assert.equal((await call('POST', '/map/100/comments', sign(who.admin), { body: 'x' })).status, 201);
});

// ---- other clients' ids -----------------------------------------------------

test('writes that name another client\'s project, section or register are refused', async () => {
  const a = sign(who.admin);
  assert.equal((await call('POST', '/grievances', a, { project_id: 20, issue_description: 'x' })).status, 400);
  assert.equal((await call('PATCH', '/grievances/300', a, { sub_section_id: 21 })).status, 400);
  assert.equal((await call('POST', '/projects/20/sub-sections', a, { name: 'x' })).status, 404);
  assert.equal((await call('POST', '/esg-checklist/items', sign(who.esg), { title: 't', project_id: 10, register_id: 500 })).status, 400);
  assert.equal((await call('POST', '/esg-checklist/registers', sign(who.esg), { name: 'n', project_id: 20 })).status, 400);
  assert.equal((await call('POST', '/env-monitoring/samples', a, { domain: 'noise', period: 'Q1 2027', station: 's', project_id: 20 })).status, 400);
  assert.equal((await call('POST', '/esg-activities', a, { activity_date: '2027-01-01', title: 't', project_id: 20 })).status, 400);
});

test('a sub-section another client planted under our project is hidden', async () => {
  const pr = await call('GET', '/projects', sign(who.admin));
  assert.equal(pr.status, 200);
  const text = JSON.stringify(pr.data);
  assert.ok(!text.includes('planted-by-B'));
  assert.ok(text.includes('A-sec'));
});

// ---- alert job --------------------------------------------------------------

test('alert job: client admins and wrong keys are refused; cron key and owner work', async () => {
  assert.equal((await call('GET', '/notify/run?dry=1', sign(who.admin))).status, 401);
  assert.equal((await call('GET', '/notify/run?dry=1&key=nope')).status, 401);
  const n = await call('GET', '/notify/run?dry=1&on[]=2026-01-01', null, undefined, { Authorization: 'Bearer cron-secret-for-test' });
  assert.equal(n.status, 200);
  assert.equal(n.data.dry_run, true);
  assert.equal((await call('GET', '/notify/run?dry=1', sign(who.owner))).status, 200);
});

// ---- passwords and login ----------------------------------------------------

test('a wrong current password is a 400 (the user stays signed in), and guesses are limited', async () => {
  const v = sign(who.viewer);
  assert.equal((await call('POST', '/users/change-password', v, { current_password: 'nope', new_password: 'whatever123' })).status, 400);
  let last;
  for (let i = 0; i < 6; i++) {
    last = await call('POST', '/users/change-password', v, { current_password: 'nope', new_password: 'whatever123' });
  }
  assert.equal(last.status, 429);
});

test('login for an unknown username still runs bcrypt (no timing oracle)', async () => {
  const t0 = Date.now();
  const r = await call('POST', '/auth/login', null, { username: 'ghost@x.test', password: 'x' });
  assert.equal(r.status, 401);
  assert.ok(Date.now() - t0 > 5, 'answered too fast to have hashed');
});

// ---- cookie session (round 2) -----------------------------------------------

// The value of the session cookie in a response, and the raw header.
function sessionCookie(res) {
  const all = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  const raw = all.find(c => /^(__Host-)?sk_session=/.test(c)) || '';
  const value = raw.split(';')[0];
  return { raw, value, cookie: value };
}
const XHR = { 'X-Requested-With': 'XMLHttpRequest' };

test('login sets an HttpOnly, SameSite=Strict session cookie and returns no token', async () => {
  const r = await call('POST', '/auth/login', null, { username: 'login1@a.test', password: H.PASSWORD });
  assert.equal(r.status, 200);
  assert.equal(r.data.token, undefined, 'the token must not be readable by page scripts');
  assert.equal(r.data.username, 'login1@a.test');
  const c = sessionCookie(r);
  assert.match(c.raw, /HttpOnly/);
  assert.match(c.raw, /SameSite=Strict/);
  assert.match(c.raw, /Path=\//);
  who.loginCookie = c.cookie;
});

test('the cookie authenticates reads, and /auth/me re-reads the account', async () => {
  const me = await call('GET', '/auth/me', { cookie: who.loginCookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.username, 'login1@a.test');
  assert.equal(me.data.role, 'viewer');
  assert.equal(me.data.token, undefined);
});

test('CSRF: a cookie-authenticated change without the anti-forgery header is refused', async () => {
  const r = await call('POST', '/users/change-password', { cookie: who.loginCookie },
    { current_password: 'x', new_password: 'whatever-long-1' });
  assert.equal(r.status, 403);
});

test('CSRF: a cookie-authenticated change from another site is refused', async () => {
  const r = await call('POST', '/users/change-password', { cookie: who.loginCookie },
    { current_password: 'x', new_password: 'whatever-long-1' }, { ...XHR, Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  const nul = await call('POST', '/users/change-password', { cookie: who.loginCookie },
    { current_password: 'x', new_password: 'whatever-long-1' }, { ...XHR, Origin: 'null' });
  assert.equal(nul.status, 403);
});

test('a bearer-token change needs no anti-forgery header (scripts, the alert job)', async () => {
  const r = await call('POST', '/map', sign(who.admin), { project: 'P', type: 'extraction', name: 'b', coordinates: [3, 6] });
  assert.equal(r.status, 201);
});

test('password change: new session cookie, the old cookie stops working, events logged', async () => {
  const fresh = 'a much better password 2026';
  const r = await call('POST', '/users/change-password', { cookie: who.loginCookie },
    { current_password: H.PASSWORD, new_password: fresh }, XHR);
  assert.equal(r.status, 200);
  assert.equal(r.data.token, undefined);
  const next = sessionCookie(r);
  assert.ok(next.value, 'a new cookie is set');
  // No wait: the old session was issued moments ago, possibly in the same
  // second, and must still be refused (revocation is compared to the ms).
  assert.equal((await call('GET', '/auth/me', { cookie: who.loginCookie })).status, 401, 'old session revoked');
  assert.ok(T.security_events.some(e => e.event === 'password_changed' && e.username === 'login1@a.test'));
  const user = T.users.find(u => u.username === 'login1@a.test');
  assert.equal(require('bcryptjs').getRounds(user.password_hash), 12, 'new hashes use cost 12');
});

test('new passwords: at least 10 characters', async () => {
  const r = await call('POST', '/users/change-password', sign(who.esg),
    { current_password: H.PASSWORD, new_password: 'short9chr' });
  assert.equal(r.status, 400);
});

test('logout clears the cookie', async () => {
  const r = await call('POST', '/auth/logout', null, undefined, XHR);
  assert.equal(r.status, 200);
  assert.match(sessionCookie(r).raw, /Max-Age=0/);
});

// A limiter wired in wrong never calls next(): the request just hangs. These
// two routes have no password, so they are limited per address, not counted
// against the login store.
test('/auth/me and /auth/logout answer, and stop one address hammering them', async () => {
  const ip = { 'X-Real-IP': '203.0.113.77' };
  const me = await call('GET', '/auth/me', sign(U('admin1')), undefined, ip);
  assert.equal(me.status, 200);
  assert.equal(me.data.username, 'admin1@a.test');
  let last;
  for (let i = 0; i < 31; i++) last = await call('POST', '/auth/logout', null, undefined, { ...XHR, ...ip });
  assert.equal(last.status, 429, 'the 31st logout in a minute from one address is refused');
  const other = await call('POST', '/auth/logout', null, undefined, { ...XHR, 'X-Real-IP': '203.0.113.78' });
  assert.equal(other.status, 200, 'another address is not affected');
});

test('an old cheaper hash is upgraded to cost 12 at login', async () => {
  const bcrypt = require('bcryptjs');
  const u = T.users.find(x => x.username === 'esg1@a.test');
  assert.equal(bcrypt.getRounds(u.password_hash), 4);
  const r = await call('POST', '/auth/login', null, { username: 'esg1@a.test', password: H.PASSWORD });
  assert.equal(r.status, 200);
  assert.equal(bcrypt.getRounds(u.password_hash), 12);
});

test('login limits are counted in the shared store, and failures are logged', async () => {
  H.rpcCalls.length = 0;
  const r = await call('POST', '/auth/login', null, { username: 'admin1@a.test', password: 'wrong' });
  assert.equal(r.status, 401);
  assert.ok(H.rpcCalls.some(([fn]) => fn === 'hit_rate_limit'), 'shared limiter used');
  // No address or e-mail in the stored key.
  for (const [fn, args] of H.rpcCalls) if (fn.endsWith('rate_limit')) assert.match(args.p_key, /^[0-9a-f]{64}$/);
  const ev = T.security_events.find(e => e.event === 'login_failed' && e.username === 'admin1@a.test');
  assert.ok(ev);
  assert.equal(JSON.stringify(ev).includes('wrong'), false, 'the password is never logged');
});

test('security log: owner only', async () => {
  assert.equal((await call('GET', '/admin/security-events', sign(who.admin))).status, 403);
  const r = await call('GET', '/admin/security-events?event=login_failed', sign(who.owner));
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data));
});

test('the alert job no longer accepts its secret in the address', async () => {
  assert.equal((await call('GET', '/notify/run?dry=1&key=cron-secret-for-test')).status, 401);
});

test('API responses: no caching, nothing may load or frame them', async () => {
  const r = await call('GET', '/projects', sign(who.admin));
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
});
