// ---------------------------------------------------------------------------
// The security log: who signed in, who failed, and who changed an account.
//
// One row per event in security_events (scripts/add-security-log-and-limits.sql).
// Without it there is no way to answer "was this account used last night?"
// or "who made this person an admin?" after the fact.
//
// Logging must never break the action it records: a missing table, a slow
// database or any error is reported to the server log and swallowed. Before
// the script has been run the module switches itself off after one warning.
//
// Never log a password, a token or a hash -- detail is for what changed
// (a role, a workspace), not for credentials.
// ---------------------------------------------------------------------------
const supabase = require('./db');
const { clientIp } = require('./limits');

let enabled = true;
const TIMEOUT_MS = 1500;

const EVENTS = new Set([
  'login_success', 'login_failed', 'login_blocked', 'logout',
  'password_changed', 'password_change_failed',
  'user_created', 'user_updated', 'user_deleted',
  'workspace_changed', 'session_refused',
  'account_locked', 'account_unlocked',
  'mfa_enabled', 'mfa_disabled', 'mfa_reset', 'mfa_failed', 'mfa_recovery_used', 'mfa_recovery_codes_renewed',
  'password_reset_requested', 'password_reset_completed', 'password_reset_failed',
]);

async function logEvent(req, event, { username, detail } = {}) {
  if (!enabled) return;
  if (!EVENTS.has(event)) {
    console.error('audit: unknown event', event);
    return;
  }
  const row = {
    event,
    // Whose account the event is about; the actor is whoever was signed in.
    username: (username ?? req?.user?.username ?? null),
    actor: req?.user?.username ?? null,
    workspace_id: req?._workspaceId ?? req?.user?.workspace_id ?? null,
    ip: req ? clientIp(req) : null,
    user_agent: req?.get ? (req.get('user-agent') || '').slice(0, 300) || null : null,
    detail: detail ?? null,
  };
  if (typeof row.username === 'string') row.username = row.username.slice(0, 320);
  try {
    const insert = supabase.from('security_events').insert(row);
    const result = await Promise.race([
      insert,
      new Promise(resolve => setTimeout(() => resolve({ error: { message: 'timeout' } }), TIMEOUT_MS)),
    ]);
    const error = result && result.error;
    if (error) {
      if (/does not exist|could not find the table|PGRST205|42P01/i.test(`${error.code} ${error.message}`)) {
        console.warn('audit: security_events table missing; run scripts/add-security-log-and-limits.sql.');
        enabled = false;
      } else {
        console.error('audit: could not record', event, '-', error.message);
      }
    }
  } catch (err) {
    console.error('audit: could not record', event, '-', err && err.message);
  }
}

module.exports = { logEvent, EVENTS };
