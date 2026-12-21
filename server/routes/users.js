const express = require('express');
const bcrypt = require('bcryptjs');
const supabase = require('../db');
const { requireAuth, requireModule } = require('../auth');
const { toIdArray, resolveScope } = require('../scope');
const { OWNER, applyWorkspace } = require('../workspace');
const { forgetAccount, revokeSessionsPayload, issueToken, setSessionCookie } = require('../session');
const { sharedLimiter } = require('../limits');
const { logEvent } = require('../audit');
const mfa = require('../mfa');
const { BCRYPT_COST } = require('./auth');
const router = express.Router();

// The multi-scope array columns only exist once scripts/add-auditor-multi-scope.sql
// has been run. Until then we transparently fall back to the single-value columns
// so user management keeps working (one project / one section per auditor).
let multiScopeReady = null;
async function hasMultiScope() {
  if (multiScopeReady !== null) return multiScopeReady;
  const { error } = await supabase.from('users').select('scope_project_ids').limit(1);
  multiScopeReady = !error;
  if (!multiScopeReady) {
    console.warn('users: scope_project_ids column missing — run scripts/add-auditor-multi-scope.sql to enable multi-project auditors.');
  }
  return multiScopeReady;
}

// Turns the request's scope fields into a DB payload, using array columns when
// available and degrading to the legacy single columns when they are not.
async function scopePayload(projectIds, subSectionIds) {
  const projects = toIdArray(projectIds, null);
  const subs     = toIdArray(subSectionIds, null);
  // The legacy columns are mirrored so a reader running the old code (e.g. mid
  // deploy) still sees a valid scope. They deliberately mirror the NARROWEST
  // target — never both null while a scope exists, which the old code would
  // have treated as unrestricted.
  const legacy = {
    scope_project_id:     subs.length ? null : (projects[0] ?? null),
    scope_sub_section_id: subs[0] ?? null,
  };
  if (await hasMultiScope()) {
    return { scope_project_ids: projects, scope_sub_section_ids: subs, ...legacy };
  }
  return legacy;
}

// Only this account may manage users: the platform owner, the same constant
// (and OWNER_USERNAME override) workspace.js uses, so the two cannot disagree.

function requireOwner(req, res, next) {
  if (req.user?.username !== OWNER) {
    return res.status(403).json({ error: 'Forbidden: user management is restricted.' });
  }
  next();
}

router.use(requireAuth);

// --- Self-service: change own password (any authenticated user) ---
// Wrong current passwords are limited per account, like the login: a stolen
// session must not become an unlimited way to guess the real password.
const changeFailures = sharedLimiter({ name: 'change-password', windowMs: 15 * 60 * 1000, max: 5 });

// New passwords: see server/passwords.js.
const { passwordProblem } = require('../passwords');

router.post('/change-password', async (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (typeof current_password !== 'string' || typeof new_password !== 'string'
        || !current_password || !new_password)
      return res.status(400).json({ error: 'Current and new password are required.' });
    if (current_password.length > 1024)
      return res.status(400).json({ error: 'Password is too long.' });
    const weak = passwordProblem(new_password, req.user.username);
    if (weak) return res.status(400).json({ error: weak });
    if (await changeFailures.blocked(req.user.username))
      return res.status(429).json({ error: 'Too many incorrect attempts. Try again in 15 minutes.' });

    const { data: user, error } = await supabase
      .from('users').select('*').eq('username', req.user.username).single();
    if (error || !user) return res.status(404).json({ error: 'User not found.' });

    const ok = await bcrypt.compare(current_password, user.password_hash);
    // 400, not 401: the browser treats any 401 as "signed out" and drops the
    // session, which a mistyped current password should not do.
    if (!ok) {
      await changeFailures.hit(req.user.username);
      await logEvent(req, 'password_change_failed');
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    await changeFailures.reset(req.user.username);

    const hash = await bcrypt.hash(new_password, BCRYPT_COST);
    // Every session issued before now is signed out -- a stolen token stops
    // working -- and this one gets a fresh token so the user stays signed in.
    const revoke = await revokeSessionsPayload();
    const { error: upErr } = await supabase.from('users')
      .update({ password_hash: hash, ...revoke })
      .eq('username', req.user.username);
    if (upErr) throw upErr;
    forgetAccount(req.user.username);
    // The new session goes into the HttpOnly cookie, never into the response.
    const { token } = issueToken(user, { after: Date.parse(revoke.tokens_valid_after) });
    setSessionCookie(res, token);
    await logEvent(req, 'password_changed');
    res.json({ success: true });
  } catch (err) {
    console.error('change-password error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// --- Names that check-list items can be assigned to ---
// Only the roles that open the check-list (admin, viewer, esg_officer), and
// only the accounts of the caller's own workspace. It used to list every
// account on the platform -- each client's staff e-mail addresses and roles --
// to any signed-in role but auditor.
router.get('/assignable', requireModule('esg-checklist'), async (req, res) => {
  try {
    // Strictly the caller's workspace: an account with no workspace yet belongs
    // to no client, and its address is shown to none of them.
    let q = supabase.from('users').select('username, role');
    q = req._workspaceId ? q.eq('workspace_id', req._workspaceId) : applyWorkspace(q, req);
    const { data, error } = await q.order('username');
    if (error) throw error;
    res.json((data || []).map(u => ({ username: u.username, role: u.role })));
  } catch (err) {
    console.error('GET /users/assignable error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// ===== Owner-only user management below =====
router.use(requireOwner);

const ROLES = ['admin', 'viewer', 'submitter', 'auditor', 'construction', 'esg_officer', 'esg_global',
  'consultant', 'consultant_env', 'consultant_social', 'consultant_heritage', 'consultant_hs'];

// GET all users (no password hashes)
router.get('/', async (req, res) => {
  try {
    const cols = (await hasMultiScope())
      ? 'username, role, workspace_id, scope_project_id, scope_sub_section_id, scope_project_ids, scope_sub_section_ids'
      : 'username, role, workspace_id, scope_project_id, scope_sub_section_id';
    const { data, error } = await supabase.from('users').select(cols).order('username');
    if (error) throw error;
    // Who has two-step sign-in on; null before its script has been run.
    const withMfa = await mfa.enabledUsernames().catch(() => null);
    // Always hand the client arrays, whichever columns the DB has. resolveScope
    // is the same function the API enforces with, so the screen can never show a
    // wider scope than the one actually applied (a legacy project+section pair
    // means that section only, not the whole project).
    res.json((data || []).map(u => {
      const { projectIds, subSectionIds } = resolveScope(u);
      return {
        ...u,
        scope_project_ids: projectIds,
        scope_sub_section_ids: subSectionIds,
        multi_scope_enabled: multiScopeReady === true,
        mfa: withMfa ? withMfa.has(u.username) : null,
        mfa_required: mfa.isRequired(u),
      };
    }));
  } catch (err) {
    console.error('GET /users error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST create a new user
router.post('/', async (req, res) => {
  try {
    let { username, password, role, scope_project_ids, scope_sub_section_ids,
          scope_project_id, scope_sub_section_id } = req.body;
    username = (typeof username === 'string' ? username : '').toLowerCase().trim();
    if (!username || typeof password !== 'string' || !password) return res.status(400).json({ error: 'Username and password are required.' });
    if (username.length > 320) return res.status(400).json({ error: 'Username is too long.' });
    const weak = passwordProblem(password, username);
    if (weak) return res.status(400).json({ error: weak });
    if (!ROLES.includes(role)) role = 'viewer';

    // Accept either the array form or a single id (older clients)
    let projects = toIdArray(scope_project_ids, scope_project_id);
    let subs     = toIdArray(scope_sub_section_ids, scope_sub_section_id);

    // Auditor accounts must be granted at least one project or one section
    if (role === 'auditor' && !projects.length && !subs.length)
      return res.status(400).json({ error: 'Auditor accounts must be assigned at least one project or section.' });
    if (role !== 'auditor') { projects = []; subs = []; }

    const { data: existing } = await supabase.from('users').select('username').eq('username', username).single();
    if (existing) return res.status(409).json({ error: 'A user with that username already exists.' });

    // Any combination beyond a single grant needs the array columns
    if (role === 'auditor' && projects.length + subs.length > 1 && !(await hasMultiScope()))
      return res.status(400).json({ error: 'Granting more than one project/section needs the database migration: run scripts/add-auditor-multi-scope.sql in the Supabase SQL Editor.' });

    const password_hash = await bcrypt.hash(password, BCRYPT_COST);
    // A two-step setup left behind by an earlier account of the same name
    // must not apply to this new one.
    await mfa.remove(username);
    // The account belongs to the workspace the owner is working in (the admin
    // panel's x-workspace-id). It used to be created with none, which filed it
    // under the first client until someone remembered to move it.
    const { error } = await supabase.from('users').insert({
      username, password_hash, role,
      ...(req._workspaceId ? { workspace_id: req._workspaceId } : {}),
      ...(await scopePayload(projects, subs)),
    });
    if (error) throw error;
    await logEvent(req, 'user_created', {
      username, detail: { role, workspace_id: req._workspaceId ?? null, projects, sub_sections: subs },
    });
    res.status(201).json({ username, role });
  } catch (err) {
    console.error('POST /users error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// PATCH update a user's role and/or reset password
router.patch('/:username', async (req, res) => {
  try {
    const target = decodeURIComponent(req.params.username).toLowerCase().trim();
    const { role, new_password, scope_project_ids, scope_sub_section_ids,
            scope_project_id, scope_sub_section_id } = req.body;
    const payload = {};
    if (role !== undefined) {
      if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
      if (target === OWNER && role !== 'admin')
        return res.status(400).json({ error: 'The owner account must remain an admin.' });
      payload.role = role;
      // Clear scope when leaving the auditor role
      if (role !== 'auditor') Object.assign(payload, await scopePayload([], []));
    }
    // Scope is written as a whole set: send both lists together
    if (scope_project_ids !== undefined || scope_sub_section_ids !== undefined) {
      const projects = toIdArray(scope_project_ids, null);
      const subs     = toIdArray(scope_sub_section_ids, null);
      if (projects.length + subs.length > 1 && !(await hasMultiScope()))
        return res.status(400).json({ error: 'Granting more than one project/section needs the database migration: run scripts/add-auditor-multi-scope.sql in the Supabase SQL Editor.' });
      Object.assign(payload, await scopePayload(projects, subs));
    } else if (scope_project_id !== undefined || scope_sub_section_id !== undefined) {
      // Older single-value clients
      Object.assign(payload, await scopePayload(
        scope_project_id ? [scope_project_id] : [],
        scope_sub_section_id ? [scope_sub_section_id] : [],
      ));
    }
    if (new_password !== undefined && new_password !== '') {
      const weak = passwordProblem(new_password, target);
      if (weak) return res.status(400).json({ error: weak });
      payload.password_hash = await bcrypt.hash(new_password, BCRYPT_COST);
      // A reset signs the account out everywhere.
      Object.assign(payload, await revokeSessionsPayload());
    }
    if (!Object.keys(payload).length) return res.status(400).json({ error: 'Nothing to update.' });

    const { error } = await supabase.from('users').update(payload).eq('username', target);
    if (error) throw error;
    forgetAccount(target);
    // What changed, never the password itself.
    const changed = Object.keys(payload).filter(k => k !== 'password_hash' && k !== 'tokens_valid_after');
    await logEvent(req, 'user_updated', {
      username: target,
      detail: { fields: changed, role: payload.role, password_reset: !!payload.password_hash },
    });
    res.json({ success: true });
  } catch (err) {
    console.error('PATCH /users error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// Reset a user's two-step sign-in: a lost phone and lost backup codes. They
// sign in with their password alone next time; an admin is then asked to set
// it up again straight away. Their open sessions are signed out.
router.delete('/:username/mfa', async (req, res) => {
  try {
    const target = decodeURIComponent(req.params.username).toLowerCase().trim();
    if (target === OWNER) {
      return res.status(400).json({ error: "The owner's two-step sign-in cannot be reset from here. See SECURITY.md." });
    }
    if (!(await mfa.available())) return res.status(409).json({ error: 'Two-step sign-in is not set up on the server yet.' });
    const { data: exists } = await supabase.from('users').select('username').eq('username', target).maybeSingle();
    if (!exists) return res.status(404).json({ error: 'User not found.' });
    await mfa.remove(target);
    const revoke = await revokeSessionsPayload();
    if (revoke.tokens_valid_after) {
      const { error } = await supabase.from('users').update(revoke).eq('username', target);
      if (error) throw error;
    }
    forgetAccount(target);
    await logEvent(req, 'mfa_reset', { username: target });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /users/:username/mfa error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

// DELETE a user (cannot delete the owner)
router.delete('/:username', async (req, res) => {
  try {
    const target = decodeURIComponent(req.params.username).toLowerCase().trim();
    if (target === OWNER) return res.status(400).json({ error: 'The owner account cannot be deleted.' });
    const { error } = await supabase.from('users').delete().eq('username', target);
    if (error) throw error;
    forgetAccount(target);
    await mfa.remove(target);
    await logEvent(req, 'user_deleted', { username: target });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /users error:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
});

module.exports = router;
