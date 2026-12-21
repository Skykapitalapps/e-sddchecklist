const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const supabase = require('../db');
const jwt = require('jsonwebtoken');
const {
  issueToken, setSessionCookie, clearSessionCookie, forgetAccount, tokenFromRequest,
  revokeSessionsPayload, tokenRevoked,
} = require('../session');
const { requireAuth } = require('../auth');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { sharedLimiter, clientIp } = require('../limits');
const { logEvent } = require('../audit');
const lockout = require('../lockout');
const mfa = require('../mfa');
const passwordReset = require('../passwordReset');
const { passwordProblem } = require('../passwords');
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
// Sign-in steps (password, code, first setup): a quick per-address cap in
// front of the shared one below, which counts across instances.
const signInBurstLimit = perIpLimit(60);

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

// One more failed attempt -- a wrong password, or a wrong two-step code -- for
// the name typed; `user` is its account when there is one. Sends the answer:
// a lock when this attempt caused or met one, otherwise `fail`.
async function failedAttempt(req, res, name, user, fail) {
  // Real accounts go to the lockout table; unknown names (and every name,
  // before the lockout script is run) to the per-username pause.
  const lock = user ? await lockout.registerFailure(user.username, clientIp(req)) : null;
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
  return res.status(fail.status).json(fail.body);
}

// Refuses a locked account (or a name paused for failures). Returns true when
// it has answered.
async function refuseIfLocked(req, res, name) {
  const until = await lockout.lockedUntil(name);
  if (until) {
    await logEvent(req, 'login_blocked', { username: name, detail: { reason: 'locked', until: until.toISOString() } });
    lockedReply(res, minutesLeft(until));
    return true;
  }
  if (await userFailures.blocked(name)) {
    await logEvent(req, 'login_blocked', { username: name, detail: { reason: 'account' } });
    lockedReply(res, 15);
    return true;
  }
  return false;
}

// The sign-in is complete: failures forgotten, session cookie set, profile
// returned (with `extra`, e.g. the backup codes of a setup just finished).
async function startSession(req, res, user, { detail, extra } = {}) {
  await userFailures.reset(user.username);
  await lockout.clearFailures(user.username);
  const { token, scope, workspace_id } = issueToken(user);
  const body = await sessionBody(user, scope, workspace_id);
  if (body.workspace && body.workspace.is_active === false) {
    return res.status(403).json({ error: 'This workspace has been deactivated. Contact the platform administrator.' });
  }
  setSessionCookie(res, token);
  await logEvent(req, 'login_success', { username: user.username, ...(detail ? { detail } : {}) });
  res.json({ ...body, ...(extra || {}) });
}

router.post('/login', signInBurstLimit, loginRateLimit, async (req, res) => {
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
    if (await refuseIfLocked(req, res, name)) return;

    const { data: user, error } = await supabase
      .from('users').select('*').eq('username', name).maybeSingle();

    // Always run one bcrypt comparison, found or not.
    const hash = (!error && user?.password_hash) ? user.password_hash : await DUMMY_HASH;
    const match = await bcrypt.compare(password, hash);
    if (error || !user || !match) {
      await logEvent(req, 'login_failed', { username: name, detail: { known_account: !!user } });
      return failedAttempt(req, res, name, !error && user ? user : null,
        { status: 401, body: { error: 'Invalid credentials' } });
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

    // Two-step sign-in: the password was right, but no session yet. The
    // failure count is NOT cleared here: otherwise someone with the password
    // could guess codes 4 at a time, re-entering the password in between.
    const step = await mfa.nextStep(user);
    if (step) {
      return res.json({ mfa: step, challenge: mfa.issueChallenge(user.username, step) });
    }
    return startSession(req, res, user);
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

// ═══ Two-step sign-in ═══════════════════════════════════════════════════════
// See server/mfa.js. Wrong codes count toward the same lock as wrong
// passwords: 5 in a row lock the account.

const RESTART = { error: 'This sign-in has expired. Enter your password again.', restart: true };
const WRONG_CODE = { error: 'Wrong code. Enter the 6-digit code your authenticator app shows now, or one of your backup codes.' };

// The whole account row (with its password hash), or null.
async function fullUser(username) {
  const { data, error } = await supabase.from('users').select('*').eq('username', username).maybeSingle();
  if (error) throw error;
  return data || null;
}

// The account a sign-in challenge was issued for, if it is still good: not
// expired, the account still there, and its password not changed since.
async function challengeUser(token, purpose) {
  const ch = mfa.readChallenge(token);
  if (!ch || ch.purpose !== purpose) return null;
  const user = await fullUser(ch.username);
  if (!user || tokenRevoked({ ims: ch.ims }, user)) return null;
  return user;
}

const manageLimit = perIpLimit(30);
// Wrong passwords and codes when turning it off or renewing backup codes, per
// account: a stolen session must not become a way to guess them.
const manageFailures = sharedLimiter({ name: 'mfa-manage', windowMs: 15 * 60 * 1000, max: 5 });

// Step 2 of a sign-in: the code.
router.post('/mfa/verify', signInBurstLimit, loginRateLimit, async (req, res) => {
  try {
    const { challenge, code } = req.body || {};
    if (typeof code !== 'string' || !code.trim() || code.length > 64) {
      return res.status(400).json({ error: 'Enter the code from your authenticator app.' });
    }
    const user = await challengeUser(challenge, 'verify');
    if (!user) return res.status(400).json(RESTART);
    if (await refuseIfLocked(req, res, user.username)) return;

    const r = await mfa.check(user.username, code);
    if (!r.ok) {
      if (r.reason === 'not_set_up') return res.status(400).json(RESTART);
      await logEvent(req, 'mfa_failed', { username: user.username, detail: { reason: r.reason } });
      if (r.reason === 'unreadable') {
        return res.status(400).json({ error: 'Your two-step sign-in can no longer be checked. Ask the owner to reset it in User Access.' });
      }
      return failedAttempt(req, res, user.username, user, { status: 400, body: WRONG_CODE });
    }
    if (r.used === 'recovery') {
      await logEvent(req, 'mfa_recovery_used', { username: user.username, detail: { left: r.left } });
    }
    return startSession(req, res, user, {
      detail: { mfa: r.used },
      extra: r.used === 'recovery' ? { recovery_codes_left: r.left } : undefined,
    });
  } catch (err) {
    console.error('POST /auth/mfa/verify error:', err && err.message);
    res.status(400).json(RESTART);
  }
});

// Setting it up, either during a sign-in (an admin must, before the first
// session: the request carries the challenge) or from Settings (signed in).
async function setupActor(req, res, next) {
  try {
    if (req.body && req.body.challenge !== undefined) {
      const user = await challengeUser(req.body.challenge, 'setup');
      if (!user) return res.status(400).json(RESTART);
      if (await refuseIfLocked(req, res, user.username)) return;
      req.mfaUser = user;
      req.mfaDuringSignIn = true;
      return next();
    }
    return requireAuth(req, res, async () => {
      try {
        req.mfaUser = await fullUser(req.user.username);
        if (!req.mfaUser) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
        next();
      } catch (err) {
        console.error('mfa setup: account lookup failed:', err && err.message);
        res.status(503).json({ error: 'Could not load your account. Try again.' });
      }
    });
  } catch (err) {
    console.error('mfa setup: challenge check failed:', err && err.message);
    res.status(400).json(RESTART);
  }
}

const setupOff = (res) => res.status(409).json({ error: 'Two-step sign-in is not set up on the server yet (scripts/add-mfa-and-password-reset.sql).' });

// New secret and QR code. Not active until a code from it is entered.
router.post('/mfa/setup', manageLimit, setupActor, async (req, res) => {
  try {
    const st = await mfa.status(req.mfaUser);
    if (!st.available) return setupOff(res);
    if (st.enabled) return res.status(409).json({ error: 'Two-step sign-in is already on for this account.' });
    res.json(await mfa.beginSetup(req.mfaUser.username));
  } catch (err) {
    console.error('POST /auth/mfa/setup error:', err && err.message);
    res.status(500).json({ error: 'Could not start the setup. Try again.' });
  }
});

// The first code from the app turns it on and gives the backup codes.
router.post('/mfa/setup/confirm', signInBurstLimit, loginRateLimit, setupActor, async (req, res) => {
  try {
    const user = req.mfaUser;
    const { code } = req.body || {};
    const st = await mfa.status(user);
    if (!st.available) return setupOff(res);
    if (st.enabled) return res.status(409).json({ error: 'Two-step sign-in is already on for this account.' });
    if (typeof code !== 'string' || !/^\d{6}$/.test(code.replace(/\s+/g, ''))) {
      return res.status(400).json({ error: 'Enter the 6-digit code your authenticator app shows.' });
    }
    const r = await mfa.check(user.username, code, { pending: true });
    if (!r.ok) {
      if (r.reason === 'not_set_up') return res.status(400).json({ error: 'Start the setup again: scan the new QR code.', restart_setup: true });
      return res.status(400).json({ error: 'That code does not match. Check that the phone\'s clock is set automatically, then enter the code shown now.' });
    }
    const codes = await mfa.enable(user.username);
    await logEvent(req, 'mfa_enabled', { username: user.username, detail: { during_sign_in: !!req.mfaDuringSignIn } });

    if (req.mfaDuringSignIn) {
      return startSession(req, res, user, { detail: { mfa: 'setup' }, extra: { recovery_codes: codes } });
    }
    // From Settings: every other session is signed out -- one opened before
    // with only the password -- and this browser gets a fresh one.
    const revoke = await revokeSessionsPayload();
    if (revoke.tokens_valid_after) {
      const { error } = await supabase.from('users').update(revoke).eq('username', user.username);
      if (error) throw error;
      forgetAccount(user.username);
      const { token } = issueToken(user, { after: Date.parse(revoke.tokens_valid_after) });
      setSessionCookie(res, token);
    }
    res.json({ ok: true, recovery_codes: codes });
  } catch (err) {
    console.error('POST /auth/mfa/setup/confirm error:', err && err.message);
    res.status(500).json({ error: 'Could not turn on two-step sign-in. Try again.' });
  }
});

// What Settings shows.
router.get('/mfa', sessionCheckLimit, requireAuth, async (req, res) => {
  try {
    res.json(await mfa.status(req.user));
  } catch (err) {
    console.error('GET /auth/mfa error:', err && err.message);
    res.status(500).json({ error: 'Could not load two-step sign-in.' });
  }
});

// Turn it off: password and a code. Not for admin accounts, which must keep it.
router.post('/mfa/disable', manageLimit, requireAuth, async (req, res) => {
  try {
    const { password, code } = req.body || {};
    if (mfa.isRequired(req.user)) {
      return res.status(403).json({ error: 'Two-step sign-in is required for administrator accounts and cannot be turned off.' });
    }
    if (typeof password !== 'string' || !password || password.length > 1024 || typeof code !== 'string' || !code.trim() || code.length > 64) {
      return res.status(400).json({ error: 'Enter your password and a code from your authenticator app.' });
    }
    if (await manageFailures.blocked(req.user.username)) {
      return res.status(429).json({ error: 'Too many incorrect attempts. Try again in 15 minutes.' });
    }
    const user = await fullUser(req.user.username);
    const passOk = !!user && await bcrypt.compare(password, user.password_hash);
    const codeOk = passOk ? (await mfa.check(req.user.username, code)).ok : false;
    if (!passOk || !codeOk) {
      await manageFailures.hit(req.user.username);
      await logEvent(req, 'mfa_failed', { detail: { reason: passOk ? 'wrong_code' : 'wrong_password', action: 'disable' } });
      return res.status(400).json({ error: 'The password or the code is not right.' });
    }
    await manageFailures.reset(req.user.username);
    await mfa.remove(req.user.username);
    await logEvent(req, 'mfa_disabled');
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /auth/mfa/disable error:', err && err.message);
    res.status(500).json({ error: 'Could not turn off two-step sign-in.' });
  }
});

// New backup codes (the old ones stop working), with a code from the app.
router.post('/mfa/recovery-codes', manageLimit, requireAuth, async (req, res) => {
  try {
    const { code } = req.body || {};
    if (typeof code !== 'string' || !code.trim() || code.length > 64) {
      return res.status(400).json({ error: 'Enter a code from your authenticator app.' });
    }
    if (await manageFailures.blocked(req.user.username)) {
      return res.status(429).json({ error: 'Too many incorrect attempts. Try again in 15 minutes.' });
    }
    const r = await mfa.check(req.user.username, code);
    if (!r.ok) {
      await manageFailures.hit(req.user.username);
      await logEvent(req, 'mfa_failed', { detail: { reason: r.reason, action: 'recovery_codes' } });
      return res.status(400).json({ error: r.reason === 'not_set_up' ? 'Two-step sign-in is not on.' : 'Wrong code.' });
    }
    await manageFailures.reset(req.user.username);
    const codes = await mfa.regenerateRecoveryCodes(req.user.username);
    await logEvent(req, 'mfa_recovery_codes_renewed');
    res.json({ recovery_codes: codes });
  } catch (err) {
    console.error('POST /auth/mfa/recovery-codes error:', err && err.message);
    res.status(500).json({ error: 'Could not make new backup codes.' });
  }
});

// ═══ Forgot password ════════════════════════════════════════════════════════
// See server/passwordReset.js.

const forgotIpLimit = sharedLimiter({ name: 'forgot-ip', windowMs: 60 * 60 * 1000, max: 10 });
const forgotUserLimit = sharedLimiter({ name: 'forgot-user', windowMs: 60 * 60 * 1000, max: 3 });
const resetIpLimit = sharedLimiter({ name: 'reset-ip', windowMs: 15 * 60 * 1000, max: 20 });
const SENT_REPLY = {
  ok: true,
  message: `If an account exists for this address, a link to choose a new password is on its way. It works for ${passwordReset.LIFETIME_MINUTES} minutes.`,
};
const BAD_LINK = { error: 'This link has expired or was already used. Ask for a new one from the sign-in page.', expired: true };

router.post('/forgot-password', async (req, res) => {
  try {
    if (!(await forgotIpLimit.hit(clientIp(req)))) {
      return res.status(429).json({ error: 'Too many requests. Try again in an hour.' });
    }
    const { username } = req.body || {};
    if (typeof username !== 'string' || !username.trim() || username.length > 320) {
      return res.status(400).json({ error: 'Enter the e-mail address you sign in with.' });
    }
    // Said for every address alike: it depends on the server, not the account.
    if (!(await passwordReset.ready())) {
      return res.status(503).json({ error: 'Password reset by e-mail is not available yet. Ask your administrator to set a new password for you.' });
    }
    const name = username.toLowerCase().trim();
    const ip = clientIp(req);
    // Answer first, then look the account up and send: the answer is the same,
    // and as fast, for every address.
    res.json(SENT_REPLY);
    lockout.inBackground(async () => {
      const detail = (await forgotUserLimit.hit(name))
        ? await passwordReset.sendLink(name, ip)
        : { sent: false, reason: 'too_many_requests' };
      await logEvent(req, 'password_reset_requested', { username: name, detail });
    });
  } catch (err) {
    console.error('POST /auth/forgot-password error:', err && err.message);
    if (!res.headersSent) res.status(500).json({ error: 'Could not send the link. Try again.' });
  }
});

// Whether a link is still good, so the page can say so before any typing.
router.post('/reset-password/check', async (req, res) => {
  try {
    if (!(await resetIpLimit.hit(clientIp(req)))) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const link = await passwordReset.find((req.body || {}).token);
    if (!link) return res.status(400).json(BAD_LINK);
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /auth/reset-password/check error:', err && err.message);
    res.status(400).json(BAD_LINK);
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    if (!(await resetIpLimit.hit(clientIp(req)))) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const { token, new_password } = req.body || {};
    const link = await passwordReset.find(token);
    if (!link) {
      await logEvent(req, 'password_reset_failed', { detail: { reason: 'bad_link' } });
      return res.status(400).json(BAD_LINK);
    }
    // Checked before the link is used up, so a too-short password can be
    // corrected without asking for a new e-mail.
    const weak = passwordProblem(new_password, link.username);
    if (weak) return res.status(400).json({ error: weak });

    const username = await passwordReset.consume(token);
    if (!username) return res.status(400).json(BAD_LINK);

    const hash = await bcrypt.hash(new_password, BCRYPT_COST);
    // Every open session is signed out, a stolen one included.
    const revoke = await revokeSessionsPayload();
    const { error } = await supabase.from('users').update({ password_hash: hash, ...revoke }).eq('username', username);
    if (error) throw error;
    forgetAccount(username);
    // Proving the mailbox ends a lock: the lock is there to stop guessing,
    // and this person no longer needs to guess.
    try { await lockout.unlock(username); } catch (e) { console.error('reset: unlock failed:', e && e.message); }
    await userFailures.reset(username);
    await logEvent(req, 'password_reset_completed', { username });
    lockout.inBackground(() => passwordReset.sendChanged(username));
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /auth/reset-password error:', err && err.message);
    res.status(500).json({ error: 'Could not set the new password. Try again.' });
  }
});

module.exports = router;
module.exports.BCRYPT_COST = BCRYPT_COST;
