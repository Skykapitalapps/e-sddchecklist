const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../db');
const { scopeClaims } = require('../scope');
const router = express.Router();

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET environment variable is not set');
const JWT_SECRET = process.env.JWT_SECRET;

// Brute-force protection: max 20 login attempts per IP per 15 min
const attempts = new Map();
function loginRateLimit(req, res, next) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const max = 20;
  const entry = attempts.get(ip) || { count: 0, start: now };
  if (now - entry.start > windowMs) {
    entry.count = 0; entry.start = now;
  }
  entry.count++;
  attempts.set(ip, entry);
  if (entry.count > max) {
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }
  next();
}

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
  const { data: user, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username.toLowerCase().trim())
    .single();

  if (error || !user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  // Auditor (lender) accounts are locked to the projects / sections granted to them
  const scope = scopeClaims(user);

  // The workspace travels in the token, so every later request knows which
  // client it belongs to without a lookup. Accounts that predate workspaces
  // have none; workspace.js files those under the first one.
  const workspace_id = user.workspace_id ?? null;

  const token = jwt.sign(
    { username: user.username, role: user.role, workspace_id, ...scope },
    JWT_SECRET,
    { expiresIn: '8h' }
  );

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
