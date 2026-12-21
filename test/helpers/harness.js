// Test harness: the real Express app, an in-memory stand-in for the Supabase
// client and storage, and every outbound network call blocked. Nothing here
// can reach a real database, so the tests are safe to run anywhere, CI
// included.
//
// Require this module BEFORE anything from server/ or api/: it sets the
// environment and swaps server/db for the fake.
const path = require('path');
const bcrypt = require('bcryptjs');

const ROOT = path.resolve(__dirname, '..', '..');

// Environment first. dotenv never overrides a variable that is already set, so
// the repo's .env cannot point anything at a real service.
Object.assign(process.env, {
  JWT_SECRET: 'test-only-secret-not-used-anywhere-else',
  SUPABASE_URL: 'http://stub.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'stub',
  SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '',
  CRON_SECRET: 'cron-secret-for-test',
  OWNER_USERNAME: 'owner@x.test',
  FRONTEND_URL: 'https://app.example.test',
  PORT: '0',
});
delete process.env.VERCEL;

const realFetch = global.fetch;
global.fetch = (url, ...rest) => {
  if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, ...rest);
  throw new Error('BLOCKED network call to ' + url);
};

// The one password every seeded account has, so login can be exercised.
const PASSWORD = 'correct horse battery staple';
const HASH = bcrypt.hashSync(PASSWORD, 4);

function seed() {
  return {
    workspaces: [{ id: 1, slug: 'hitech', is_active: true }, { id: 2, slug: 'autre-client', is_active: true }],
    users: [
      { id: 1, username: 'owner@x.test', role: 'admin', workspace_id: 1 },
      { id: 2, username: 'admin1@a.test', role: 'admin', workspace_id: 1 },
      { id: 3, username: 'admin2@b.test', role: 'admin', workspace_id: 2 },
      { id: 4, username: 'viewer1@a.test', role: 'viewer', workspace_id: 1 },
      { id: 5, username: 'build1@a.test', role: 'construction', workspace_id: 1 },
      { id: 6, username: 'field1@a.test', role: 'consultant_env', workspace_id: 1 },
      { id: 7, username: 'esg1@a.test', role: 'esg_officer', workspace_id: 1 },
      { id: 8, username: 'new@b.test', role: 'admin', workspace_id: null },
      { id: 9, username: 'sub1@a.test', role: 'submitter', workspace_id: 1 },
      { id: 10, username: 'login1@a.test', role: 'viewer', workspace_id: 1 },
      // Accounts the lockout tests lock and unlock.
      { id: 11, username: 'lock1@a.test', role: 'viewer', workspace_id: 1 },
      { id: 12, username: 'lock2@a.test', role: 'viewer', workspace_id: 1 },
      { id: 13, username: 'lock3@a.test', role: 'viewer', workspace_id: 1 },
      { id: 14, username: 'lock4@a.test', role: 'viewer', workspace_id: 1 },
      { id: 15, username: 'lock5@a.test', role: 'viewer', workspace_id: 1 },
      // Accounts the two-step sign-in and password reset tests use.
      { id: 16, username: 'mfa1@a.test', role: 'viewer', workspace_id: 1 },
      { id: 17, username: 'mfaadmin@a.test', role: 'admin', workspace_id: 1 },
      { id: 18, username: 'reset1@a.test', role: 'viewer', workspace_id: 1 },
      { id: 19, username: 'reset2@a.test', role: 'viewer', workspace_id: 1 },
      { id: 20, username: 'mfaadmin2@a.test', role: 'admin', workspace_id: 1 },
    ].map(u => ({ password_hash: HASH, ...u })),
    grv_projects: [{ id: 10, name: 'A-proj', workspace_id: 1 }, { id: 20, name: 'B-secret-proj', workspace_id: 2 }],
    grv_sub_sections: [
      { id: 11, name: 'A-sec', project_id: 10, workspace_id: 1 },
      { id: 21, name: 'B-sec', project_id: 20, workspace_id: 2 },
      { id: 22, name: 'planted-by-B', project_id: 10, workspace_id: 2 },
    ],
    map_features: [
      { id: 100, project: 'P', type: 'extraction', name: 'a', coordinates: [3, 6], created_by: 'admin1@a.test', workspace_id: 1 },
      { id: 101, project: 'P', type: 'extraction', name: 'f', coordinates: [3, 6], created_by: 'field1@a.test', workspace_id: 1 },
      { id: 200, project: 'Q', type: 'extraction', name: 'b', coordinates: [3, 6], created_by: 'admin2@b.test', workspace_id: 2 },
    ],
    feature_comments: [], files: [],
    grievances: [{ id: 300, workspace_id: 1, project_id: 10 }],
    esg_checklist_items: [{ id: 400, title: 'B item', workspace_id: 2 }],
    esg_registers: [{ id: 500, workspace_id: 2 }],
    esg_reporting_schedules: [],
    security_events: [],
    account_locks: [],
    user_mfa: [],
    password_resets: [],
  };
}

const T = seed();
let nextId = 1000;
const rpcCalls = [];

function parseOr(expr) {
  return expr.split(',').map(part => {
    const [col, op, ...rest] = part.split('.');
    const val = rest.join('.');
    if (op === 'eq') return r => String(r[col]) === val;
    if (op === 'is') return r => r[col] === null || r[col] === undefined;
    if (op === 'in') { const set = val.replace(/[()]/g, '').split(','); return r => set.includes(String(r[col])); }
    return () => false;
  });
}

// Tables to treat as not created yet (their SQL script not run).
const tablesMissing = new Set();

// Enough of the PostgREST query builder for the routes under test.
function builder(table) {
  const rows = () => (T[table] = T[table] || []);
  let embedSubs = false, filters = [], mode = 'select', payload = null, single = null, rangeArgs = null, headCount = false;
  const q = {
    select(cols, opts) {
      if (opts?.head) headCount = true;
      if (/grv_sub_sections\(\*\)/.test(cols || '')) embedSubs = true;
      return q;
    },
    eq(c, v) { filters.push(r => String(r[c]) === String(v)); return q; },
    neq(c, v) { filters.push(r => String(r[c]) !== String(v)); return q; },
    is(c, v) { filters.push(r => (v === null ? r[c] == null : r[c] === v)); return q; },
    in(c, vs) { const s = vs.map(String); filters.push(r => s.includes(String(r[c]))); return q; },
    or(expr) { const ps = parseOr(expr); filters.push(r => ps.some(p => p(r))); return q; },
    gte() { return q; }, lte() { return q; }, ilike() { return q; }, not() { return q; },
    order() { return q; }, limit() { return q; },
    range(a, b) { rangeArgs = [a, b]; return q; },
    single() { single = 'single'; return q; },
    maybeSingle() { single = 'maybe'; return q; },
    insert(p) { mode = 'insert'; payload = p; return q; },
    upsert(p) { mode = 'insert'; payload = p; return q; },
    update(p) { mode = 'update'; payload = p; return q; },
    delete() { mode = 'delete'; return q; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  function run() {
    if (tablesMissing.has(table)) {
      return { data: null, error: { code: '42P01', message: `relation "public.${table}" does not exist` } };
    }
    const match = rows().filter(r => filters.every(f => f(r)));
    if (mode === 'insert') {
      const list = (Array.isArray(payload) ? payload : [payload]).map(p => ({ id: nextId++, ...p }));
      rows().push(...list);
      return { data: Array.isArray(payload) ? list : list[0], error: null };
    }
    if (mode === 'update') {
      match.forEach(r => Object.assign(r, payload));
      return { data: single ? match[0] || null : match, error: null };
    }
    if (mode === 'delete') { T[table] = rows().filter(r => !match.includes(r)); return { data: null, error: null }; }
    let out = embedSubs
      ? match.map(r => ({ ...r, grv_sub_sections: T.grv_sub_sections.filter(s => s.project_id === r.id) }))
      : match;
    if (rangeArgs) out = out.slice(rangeArgs[0], rangeArgs[1] + 1);
    if (headCount) return { data: null, count: out.length, error: null };
    if (single === 'single') {
      return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'no rows' } };
    }
    if (single === 'maybe') return { data: out[0] || null, error: null };
    return { data: out, error: null };
  }
  return q;
}

// A shared fixed-window counter, as the hit_rate_limit SQL function keeps it.
const rateRows = new Map();
const rpcMissing = new Set();   // names of SQL functions to treat as not installed
async function rpc(name, args) {
  rpcCalls.push([name, args]);
  if (name === 'hit_rate_limit') {
    const now = Date.now();
    let row = rateRows.get(args.p_key);
    if (!row || row.until <= now) row = { n: 0, until: now + args.p_window_seconds * 1000 };
    row.n += 1;
    rateRows.set(args.p_key, row);
    return { data: row.n, error: null };
  }
  if (name === 'peek_rate_limit') {
    const row = rateRows.get(args.p_key);
    return { data: row && row.until > Date.now() ? row.n : 0, error: null };
  }
  if (name === 'reset_rate_limit') { rateRows.delete(args.p_key); return { data: null, error: null }; }
  // Same rules as register_login_failure in scripts/add-account-lockout.sql.
  if (name === 'register_login_failure') {
    if (rpcMissing.has(name)) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    const t = Date.now();
    let r = T.account_locks.find(x => x.username === args.p_username);
    if (!r) { r = { username: args.p_username, failures: 0, lock_level: 0 }; T.account_locks.push(r); }
    const ms = v => (v ? new Date(v).getTime() : null);
    if (r.locked_at && ms(r.locked_at) < t - 24 * 3600e3) r.lock_level = 0;
    if (!r.first_failed_at || ms(r.first_failed_at) < t - args.p_window_seconds * 1000) {
      r.failures = 0; r.first_failed_at = new Date(t).toISOString();
    }
    r.failures += 1;
    r.last_failed_at = new Date(t).toISOString();
    r.last_ip = String(args.p_ip || '').slice(0, 64);
    let justLocked = false, notify = false;
    if (r.failures >= args.p_threshold) {
      const levels = Math.max(args.p_lock_minutes.length, 1);
      r.lock_level = Math.min(r.lock_level + 1, levels);
      r.locked_until = new Date(t + args.p_lock_minutes[r.lock_level - 1] * 60e3).toISOString();
      r.locked_at = new Date(t).toISOString();
      r.failures = 0; r.first_failed_at = null; justLocked = true;
      if (!r.notified_at || ms(r.notified_at) < t - 3600e3) { notify = true; r.notified_at = new Date(t).toISOString(); }
    }
    return { data: [{ failures: r.failures, lock_level: r.lock_level, locked_until: r.locked_until || null, just_locked: justLocked, notify }], error: null };
  }
  return { data: null, error: { message: `function ${name} does not exist` } };
}

const storageCalls = [];
const fake = {
  from: builder,
  rpc,
  storage: {
    from: () => ({
      createSignedUploadUrl: async p => { storageCalls.push(['upload', p]); return { data: { signedUrl: 'https://stub/u', token: 't' }, error: null }; },
      createSignedUrl: async p => { storageCalls.push(['sign', p]); return { data: { signedUrl: 'https://stub/d' }, error: null }; },
      info: async p => {
        storageCalls.push(['info', p]);
        return p.includes('999') ? { data: { size: 99 * 1024 * 1024 }, error: null } : { data: { size: 1000 }, error: null };
      },
      remove: async ps => { storageCalls.push(['remove', ...ps]); return { data: null, error: null }; },
    }),
  },
};
const dbPath = require.resolve(path.join(ROOT, 'server/db'));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake };

const jwt = require('jsonwebtoken');
const app = require(path.join(ROOT, 'api/index.js'));

let server, BASE;
function start() {
  server = app.listen(0);
  BASE = `http://127.0.0.1:${server.address().port}/api`;
}
function stop() { if (server) server.close(); }

const U = prefix => T.users.find(u => u.username.startsWith(prefix));
const sign = (u, extra = {}, opts = { expiresIn: '10m' }) =>
  jwt.sign({ username: u.username, role: u.role, workspace_id: u.workspace_id, ...extra }, process.env.JWT_SECRET, opts);

// One request. `auth` is a bearer token string, or { cookie } to send a raw
// Cookie header the way the browser would.
async function call(method, url, auth, body, headers = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (typeof auth === 'string') h.Authorization = 'Bearer ' + auth;
  else if (auth && auth.cookie) h.Cookie = auth.cookie;
  const r = await fetch(BASE + url, {
    method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual',
  });
  let data = null;
  try { data = await r.json(); } catch { /* not JSON */ }
  return { status: r.status, data, headers: r.headers };
}

module.exports = {
  ROOT, T, PASSWORD, storageCalls, rpcCalls, rateRows, rpcMissing, tablesMissing,
  start, stop, call, sign, U, jwt,
  session: () => require(path.join(ROOT, 'server/session')),
  workspace: () => require(path.join(ROOT, 'server/workspace')),
};
