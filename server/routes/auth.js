const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const supabase = require('../db');
const jwt = require('jsonwebtoken');
const { issueToken, setSessionCookie, clearSessionCookie, forgetAccount, tokenFromRequest } = require('../session');
const { requireAuth } = require('../auth');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { sharedLimiter, clientIp } = require('../limits');
const { logEvent } = require('../audit');
const lockout = require('../lockout');
const router = express.Router();

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET environment variable is not set');

// The bcrypt cost for every new hash. 12 is today's usual recommendation; an
// account still on a cheaper hash is moved up the next time it signs in.
const BCRYPT_COST = 12;

// Brute-force protection, counted across every server instance:
//  - per IP: 20 attempts in 15 minutes (sharedLimiter);
//  - per account: 5 wrong passwords lock it, 15 min, then 1 h, then 24 h
//    (server/lockout.js, once scripts/add-account-lockout.sql has been run);
//  - per username otherwise: 5 failures pause it for 15 minutes. This covers
//    names with no account, so they are refused the same way as real ones,
//    and every account until the lockout script has been run.
const ipLimit = sharedLimiter({ name: 'login-ip', windowMs: 15 * 60 * 1000, max: 20 });
const userFailures = sharedLimiter({ name: 'login-user', windowMs: 15 * 60 * 1000, max: lockout.THRESHOLD });

const minutesLeft = (until) => Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
const lockedReply = (res, minutes) => res.status(429).json({
  error: `Too many failed sign-in attempts. This account is locked for ${minutes} more minute${minutes === 1 ? '' : 's'}.`,
  locked: true,
});

// /me and /logout need no password, so guessing is not the risk: these only
// stop one address from hammering them. Per IP, counted on each instance.
// (sharedLimiter above is a factory that builds a limiter, not middleware:
// passed straight to a route it never calls next() and the request hangs.)
function perIpLimit(limit) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    keyGenerator: (req) => ipKeyGenerator(clientIp(req)),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // The address is read from Vercel's header by clientIp, not from req.ip.
    validate: { xForwardedForHeader: false },
    handler: (req, res) => res.status(429).json({ error: 'Too many requests. Try again in a minute.' }),
  });
}
// Every page load calls /me once; an office shares one address.
const sessionCheckLimit = perIpLimit(300);
const logoutLimit = perIpLimit(30);

async function loginRateLimit(req, res, next) {
  if (!(await ipLimit.hit(clientIp(req)))) {
    await logEvent(req, 'login_blocked', { detail: { reason: 'ip' } });
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }
  next();
}

// A hash of a random value nobody knows, at the same cost as real ones. An
// unknown username is compared against it, so a login takes as long for an
// account that does not exist as for one that does: the response time used to
// tell an attacker which e-mail addresses have accounts.
const DUMMY_HASH = bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_COST);

const WORKSPACE_FIELDS = 'id, name, slug, sector, client_name, primary_color, logo_url, modules, is_active';

// What the browser needs to paint the shell: who is signed in, their scope,
// and the workspace's branding and modules. No token: that travels only in
// the HttpOnly cookie.
async function sessionBody(user, scope, workspace_id) {
  let workspace = null;
  try {
    const { data } = await supabase.from('workspaces').select(WORKSPACE_FIELDS)
      .eq('id', workspace_id ?? -1).single();
    workspace = data || null;
    if (!workspace) {
      const { data: first } = await supabase.from('workspaces').select(WORKSPACE_FIELDS).order('id').limit(1);
      workspace = first?.[0] || null;
    }
  } catch { /* before the migration there are no workspaces; the app runs as it did */ }
  return { username: user.username, role: user.role, workspace_id, workspace, ...scope };
}

router.post('/login', loginRateLimit, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    // Types, not just presence: a non-string username used to reach
    // .toLowerCase() and throw.
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }
    if (username.length > 320 || password.length > 1024) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    const name = username.toLowerCase().trim();
    // A locked account is refused before the password is even checked: the
    // right password does not open it until the lock ends.
    const until = await lockout.lockedUntil(name);
    if (until) {
      await logEvent(req, 'login_blocked', { username: name, detail: { reason: 'locked', until: until.toISOString() } });
      return lockedReply(res, minutesLeft(until));
    }
    if (await userFailures.blocked(name)) {
      await logEvent(req, 'login_blocked', { username: name, detail: { reason: 'account' } });
      return lockedReply(res, 15);
    }

    const { data: user, error } = await supabase
      .from('users').select('*').eq('username', name).maybeSingle();

    // Always run one bcrypt comparison, found or not.
    const hash = (!error && user?.password_hash) ? user.password_hash : await DUMMY_HASH;
    const match = await bcrypt.compare(password, hash);
    if (error || !user || !match) {
      await logEvent(req, 'login_failed', { username: name, detail: { known_account: !!user } });
      // Real accounts go to the lockout table; unknown names (and every name,
      // before the lockout script is run) to the per-username pause.
      const lock = user && !error ? await lockout.registerFailure(user.username, clientIp(req)) : null;
      if (!lock) {
        await userFailures.hit(name);
        // The failure that reaches the limit answers like a real lock, so the
        // 5th wrong password on a made-up address looks the same as on a real
        // one and does not tell which addresses have accounts.
        if (await userFailures.blocked(name)) return lockedReply(res, 15);
      }
      if (lock && lock.justLocked) {
        lockedReply(res, lock.minutes);
        // E-mails and the log entry after the answer (see inBackground).
        const ip = clientIp(req);
        lockout.inBackground(async () => {
          const alerts = await lockout.sendAlerts(user.username, lock, ip);
          await logEvent(req, 'account_locked', {
            username: user.username,
            detail: { minutes: lock.minutes, level: lock.level, until: lock.lockedUntil && lock.lockedUntil.toISOString(), alerts },
          });
        });
        return;
      }
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    await userFailures.reset(name);
    await lockout.clearFailures(user.username);

    const { token, scope, workspace_id } = issueToken(user);
    const body = await sessionBody(user, scope, workspace_id);
    if (body.workspace && body.workspace.is_active === false) {
      return res.status(403).json({ error: 'This workspace has been deactivated. Contact the platform administrator.' });
    }

    // Move an old, cheaper hash up to today's cost while the password is in
    // hand. Best effort: a failure here must not fail the login.
    try {
      if (bcrypt.getRounds(user.password_hash) < BCRYPT_COST) {
        const stronger = await bcrypt.hash(password, BCRYPT_COST);
        await supabase.from('users').update({ password_hash: stronger }).eq('id', user.id);
        forgetAccount(user.username);
      }
    } catch (err) {
      console.error('login: rehash failed:', err && err.message);
    }

    setSessionCookie(res, token);
    await logEvent(req, 'login_success', { username: user.username });
    res.json(body);
  } catch (err) {
    // Nothing from the failure reaches the caller: a database message names
    // tables and columns, a stack trace names paths. The caller gets the same
    // answer as a wrong password.
    console.error('POST /auth/login error:', err && err.message);
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

// Who the cookie belongs to, re-read from the account. The app calls it on
// start-up, so a role or scope changed since the last visit is picked up and
// an ended session goes straight to the login screen.
router.get('/me', sessionCheckLimit, requireAuth, async (req, res) => {
  try {
    const { scope, workspace_id } = issueToken(req.user);
    res.json(await sessionBody(req.user, scope, workspace_id ?? req._workspaceId ?? null));
  } catch (err) {
    console.error('GET /auth/me error:', err && err.message);
    res.status(500).json({ error: 'Could not load your session.' });
  }
});

// Ends the session in this browser. Open to anyone: clearing a cookie that is
// already gone does no harm, and an expired session must still be able to
// sign out cleanly.
router.post('/logout', logoutLimit, async (req, res) => {
  let username = null;
  // Only to name the account in the log. No token makes verify throw, like
  // an expired or foreign one: the cookie is cleared either way.
  try {
    const { token } = tokenFromRequest(req);
    username = jwt.verify(String(token || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] }).username || null;
  } catch { /* nothing to name */ }
  clearSessionCookie(res);
  if (username) await logEvent(req, 'logout', { username });
  res.json({ ok: true });
});

module.exports = router;
module.exports.BCRYPT_COST = BCRYPT_COST;
