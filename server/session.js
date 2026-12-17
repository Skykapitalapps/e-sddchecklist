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

// When a token was issued, in milliseconds. Tokens carry `ims` for that;
// older ones only have the standard `iat`, in whole seconds.
function issuedAtMs(payload) {
  const ims = Number(payload?.ims);
  if (Number.isFinite(ims)) return ims;
  const iat = Number(payload?.iat);
  return Number.isFinite(iat) ? iat * 1000 : -Infinity;
}

// Is this token older than the account's last revocation? Compared to the
// millisecond: in whole seconds, a token stolen in the same second as the
// password change survived it.
function tokenRevoked(payload, account) {
  if (!account?.tokens_valid_after) return false;
  const cutoff = Date.parse(account.tokens_valid_after);
  if (!Number.isFinite(cutoff)) return false;
  return issuedAtMs(payload) < cutoff;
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

// `after` (ms): a revocation the new token must postdate -- the session a
// password change hands back has to outlive the cut-off it just wrote.
function issueToken(user, { after } = {}) {
  const scope = scopeClaims(user);
  const workspace_id = user.workspace_id ?? null;
  const ims = Math.max(Date.now(), Number.isFinite(after) ? after : 0);
  const token = jwt.sign(
    { username: user.username, role: user.role, workspace_id, ...scope, ims },
    process.env.JWT_SECRET,
    { expiresIn: TOKEN_LIFETIME },
  );
  return { token, scope, workspace_id };
}

// ---------------------------------------------------------------------------
// The session cookie.
//
// The browser keeps the token in an HttpOnly cookie, not in localStorage: a
// script that ends up running in the page -- an XSS -- can read localStorage
// and walk away with an 8-hour session, but cannot read an HttpOnly cookie.
//
//  - Secure, and the __Host- prefix, once deployed: the browser then refuses
//    the cookie over plain HTTP and refuses any Domain attribute, so no
//    subdomain can set or read it. Locally (http://localhost) neither is
//    possible, so the plain name is used there.
//  - SameSite=Strict: the browser never attaches it to a request started by
//    another site, which is the first defence against cross-site request
//    forgery. requireAuth adds the second (a header no form can send).
//  - Path=/ (required by __Host-), same lifetime as the token inside it.
// ---------------------------------------------------------------------------
const IS_DEPLOYED = () => !!process.env.VERCEL;
const COOKIE_NAME = () => (IS_DEPLOYED() ? '__Host-sk_session' : 'sk_session');
const COOKIE_MAX_AGE = 8 * 60 * 60; // seconds, matches TOKEN_LIFETIME

function cookieAttributes(maxAge) {
  return ['Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`]
    .concat(IS_DEPLOYED() ? ['Secure'] : [])
    .join('; ');
}

function setSessionCookie(res, token) {
  res.append('Set-Cookie', `${COOKIE_NAME()}=${token}; ${cookieAttributes(COOKIE_MAX_AGE)}`);
}

function clearSessionCookie(res) {
  res.append('Set-Cookie', `${COOKIE_NAME()}=; ${cookieAttributes(0)}`);
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

// The token a request carries, and how. A bearer header wins: the scheduled
// alert job and scripts send one. The browser sends the cookie.
function tokenFromRequest(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return { token: header.slice(7), via: 'header' };
  const cookie = readCookie(req, COOKIE_NAME());
  return cookie ? { token: cookie, via: 'cookie' } : { token: null, via: null };
}

module.exports = {
  loadAccount, forgetAccount, hasTokenCutoff, revokeSessionsPayload,
  tokenRevoked, claimsFor, issueToken,
  setSessionCookie, clearSessionCookie, tokenFromRequest,
};
