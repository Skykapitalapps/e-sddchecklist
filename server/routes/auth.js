const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const supabase = require('../db');
const { issueToken } = require('../session');
const { createLimiter, clientIp } = require('../limits');
const router = express.Router();

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET environment variable is not set');

// Brute-force protection, two ways:
//  - per IP: 20 attempts in 15 minutes, as before;
//  - per username: 10 FAILED attempts in 15 minutes, so spreading a guessing
//    run over many addresses does not multiply the tries one account gets.
// Both are kept in memory per server instance: a brake, not a guarantee.
const ipLimit = createLimiter({ windowMs: 15 * 60 * 1000, max: 20 });
const userFailures = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });

function loginRateLimit(req, res, next) {
  if (!ipLimit.hit(clientIp(req))) {
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }
  next();
}

// A hash of a random value nobody knows, at the same cost as real ones. An
// unknown username is compared against it, so a login takes as long for an
// account that does not exist as for one that does: the response time used to
// tell an attacker which e-mail addresses have accounts.
const DUMMY_HASH = bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

router.post('/login', loginRateLimit, async (req, res) => {
  try {
  const { username, password } = req.body || {};
  // Types, not just presence. A non-string username reached .toLowerCase() and
  // threw inside an async handler with no catch, which in a serverless runtime
  // takes the instance down -- and takes the in-memory login throttle with it,
  // so the crash was also the way to reset the attempt counter.
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  if (username.length > 320 || password.length > 1024) {
    return res.status(400).json({ error: 'Invalid credentials' });
  }

  // Normalize to lowercase to prevent case confusion
  const name = username.toLowerCase().trim();
  if (userFailures.blocked(name)) {
    return res.status(429).json({ error: 'Too many failed attempts for this account. Try again in 15 minutes.' });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', name)
    .maybeSingle();

  // Always run one bcrypt comparison, found or not.
  const hash = (!error && user?.password_hash) ? user.password_hash : await DUMMY_HASH;
  const match = await bcrypt.compare(password, hash);
  if (error || !user || !match) {
    userFailures.hit(name);
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  userFailures.reset(name);

  // The workspace travels in the token, and auditor (lender) accounts carry
  // the projects / sections granted to them. requireAuth re-reads both from the
  // account on every request, so the token is never the last word on access.
  const { token, scope, workspace_id } = issueToken(user);

  // Branding and the enabled modules come back with the login, so the shell
  // can paint itself as the client rather than flashing someone else's name.
  let workspace = null;
  try {
    const { data } = await supabase.from('workspaces')
      .select('id, name, slug, sector, client_name, primary_color, logo_url, modules, is_active')
      .eq('id', workspace_id ?? -1).single();
    workspace = data || null;
    if (!workspace) {
      const { data: first } = await supabase.from('workspaces')
        .select('id, name, slug, sector, client_name, primary_color, logo_url, modules, is_active')
        .order('id').limit(1);
      workspace = first?.[0] || null;
    }
  } catch { /* before the migration there are no workspaces; the app runs as it did */ }

  if (workspace && workspace.is_active === false) {
    return res.status(403).json({ error: 'This workspace has been deactivated. Contact the platform administrator.' });
  }

  res.json({
    token,
    username: user.username,
    role: user.role,
    workspace_id,
    workspace,
    ...scope,
  });
  } catch (err) {
    // Nothing from the failure reaches the caller: a database message here
    // names tables and columns, and a stack trace names paths. The detail goes
    // to the server log, and the caller gets the same answer as a wrong
    // password, so a malformed request cannot be told from a rejected one.
    console.error('POST /auth/login error:', err && err.message);
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

module.exports = router;
