// ---------------------------------------------------------------------------
// Sessions: what a login token is still worth.
//
// A token used to be trusted for its whole 8 hours on its own word: the role,
// workspace and auditor scope inside it were applied as written. An account
// that was deleted, demoted, re-scoped or moved to another client kept its old
// access until the token ran out, and changing a password did not sign out a
// stolen session.
//
// Now the token only says WHO is calling. What they may do is read from their
// account row, cached for a few seconds, so a change made in user management
// takes effect within CACHE_MS on every server instance. A password change
// stamps tokens_valid_after, and every token issued before it is refused.
// ---------------------------------------------------------------------------
const jwt = require('jsonwebtoken');
const supabase = require('./db');
const { scopeClaims } = require('./scope');

const CACHE_MS = 30_000;
const TOKEN_LIFETIME = '8h';

const accounts = new Map(); // username -> { at, row }

const key = u => String(u || '').toLowerCase().trim();

// The account behind a username, without its password hash. null when there is
// no such account. Throws on a database failure, so a caller can tell "gone"
// from "could not check".
async function loadAccount(username) {
  const k = key(username);
  if (!k) return null;
  const hit = accounts.get(k);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.row;

  // '*' rather than a column list: tokens_valid_after and the multi-scope
  // columns only exist once their migrations have run, and naming a missing
  // column fails the whole query.
  const { data, error } = await supabase.from('users').select('*').eq('username', k).maybeSingle();
  if (error) throw error;
  let row = null;
  if (data) {
    const { password_hash, ...rest } = data; // never kept in memory longer than needed
    row = rest;
  }
  accounts.set(k, { at: Date.now(), row });
  return row;
}

// Drop the cached copy after a change, so this instance applies it at once.
function forgetAccount(username) {
  accounts.delete(key(username));
}

// Whether scripts/add-session-security.sql has been run.
let cutoffReady = null;
async function hasTokenCutoff() {
  if (cutoffReady !== null) return cutoffReady;
  const { error } = await supabase.from('users').select('tokens_valid_after').limit(1);
  cutoffReady = !error;
  if (!cutoffReady) {
    console.warn('users: tokens_valid_after column missing — run scripts/add-session-security.sql so a password change signs out other sessions.');
  }
  return cutoffReady;
}

// The fields to add to a users UPDATE so that every token issued before now is
// refused. Empty before the migration, so the update still succeeds.
async function revokeSessionsPayload() {
  return (await hasTokenCutoff()) ? { tokens_valid_after: new Date().toISOString() } : {};
}

// Is this token older than the account's last revocation?
function tokenRevoked(payload, account) {
  if (!account?.tokens_valid_after) return false;
  const cutoff = Math.floor(Date.parse(account.tokens_valid_after) / 1000);
  if (!Number.isFinite(cutoff)) return false;
  return !(Number(payload?.iat) >= cutoff);
}

// The claims a request runs with: identity from the token, everything that
// grants access from the account row.
function claimsFor(payload, account) {
  return {
    ...payload,
    username: account.username,
    role: account.role,
    workspace_id: account.workspace_id ?? null,
    ...scopeClaims(account),
  };
}

function issueToken(user) {
  const scope = scopeClaims(user);
  const workspace_id = user.workspace_id ?? null;
  const token = jwt.sign(
    { username: user.username, role: user.role, workspace_id, ...scope },
    process.env.JWT_SECRET,
    { expiresIn: TOKEN_LIFETIME },
  );
  return { token, scope, workspace_id };
}

module.exports = {
  loadAccount, forgetAccount, hasTokenCutoff, revokeSessionsPayload,
  tokenRevoked, claimsFor, issueToken,
};
