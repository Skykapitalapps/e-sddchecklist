import { useCallback, useEffect, useState } from 'react';
import api from '../api';
import { Card, Empty, selectCls, inputCls } from './ui';

// The security log (owner only): sign-ins, failed attempts, password and
// account changes, newest first. Everything is rendered as text by React --
// a username or user agent can never run as markup here.

const EVENT_LABELS = {
  login_success: 'Signed in',
  login_failed: 'Failed sign-in',
  login_blocked: 'Sign-in blocked (too many tries)',
  logout: 'Signed out',
  password_changed: 'Password changed',
  password_change_failed: 'Wrong current password',
  user_created: 'Account created',
  user_updated: 'Account changed',
  user_deleted: 'Account deleted',
  workspace_changed: 'Client settings changed',
  session_refused: 'Session refused',
  account_locked: 'Account locked',
  account_unlocked: 'Account unlocked',
  mfa_enabled: 'Two-step sign-in turned on',
  mfa_disabled: 'Two-step sign-in turned off',
  mfa_reset: 'Two-step sign-in reset',
  mfa_failed: 'Wrong two-step code',
  mfa_recovery_used: 'Backup code used',
  mfa_recovery_codes_renewed: 'New backup codes',
  password_reset_requested: 'Password reset link asked for',
  password_reset_completed: 'Password reset by e-mail link',
  password_reset_failed: 'Bad password reset link',
};
const WARN = new Set(['login_failed', 'login_blocked', 'password_change_failed', 'session_refused', 'account_locked',
  'mfa_failed', 'mfa_disabled', 'mfa_reset', 'password_reset_failed']);

function fmt(ts) {
  try {
    return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch { return String(ts); }
}

function describe(detail) {
  if (!detail || typeof detail !== 'object') return '';
  const parts = [];
  if (detail.role) parts.push(`role: ${detail.role}`);
  if (detail.password_reset) parts.push('password reset');
  if (Array.isArray(detail.fields) && detail.fields.length) parts.push(`changed: ${detail.fields.join(', ')}`);
  if (detail.workspace_id != null) parts.push(`workspace ${detail.workspace_id}`);
  if (detail.workspace != null) parts.push(`workspace ${detail.workspace}`);
  if (detail.is_active === false) parts.push('deactivated');
  if (detail.is_active === true) parts.push('activated');
  if (detail.reason === 'ip') parts.push('too many tries from this address');
  if (detail.reason === 'account') parts.push('too many tries on this account');
  if (detail.reason === 'locked') parts.push('account is locked');
  if (detail.minutes) parts.push(`locked ${detail.minutes >= 60 ? `${detail.minutes / 60} h` : `${detail.minutes} min`}`);
  if (detail.alerts && typeof detail.alerts === 'object') {
    const a = detail.alerts;
    if (a.owner === 'sent') parts.push('owner e-mailed');
    else if (a.owner === 'not_configured') parts.push('no e-mail (not set up)');
    else if (a.skipped === 'sent_recently') parts.push('e-mail already sent this hour');
    else if (a.owner) parts.push(`owner e-mail: ${a.owner}`);
    if (a.user === 'sent') parts.push('user e-mailed');
  }
  if (detail.known_account === false) parts.push('no such account');
  if (detail.mfa === 'totp') parts.push('with authenticator code');
  if (detail.mfa === 'recovery') parts.push('with a backup code');
  if (detail.mfa === 'setup') parts.push('two-step sign-in set up');
  if (detail.reason === 'wrong' || detail.reason === 'wrong_code') parts.push('wrong code');
  if (detail.reason === 'reused') parts.push('code already used');
  if (detail.reason === 'wrong_password') parts.push('wrong password');
  if (detail.reason === 'unreadable') parts.push('secret unreadable: reset it');
  if (detail.reason === 'bad_link') parts.push('expired or used link');
  if (detail.reason === 'too_many_requests') parts.push('too many requests, nothing sent');
  if (detail.reason === 'no_account') parts.push('no such account, nothing sent');
  if (detail.reason === 'not_an_email_address') parts.push('not an e-mail address, nothing sent');
  if (detail.sent === true) parts.push('link e-mailed');
  if (typeof detail.left === 'number') parts.push(`${detail.left} backup codes left`);
  return parts.join(' · ');
}

export default function SecurityLog() {
  const [rows, setRows] = useState([]);
  const [event, setEvent] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { limit: 300 };
      if (event) params.event = event;
      if (username.trim()) params.username = username.trim();
      const { data } = await api.get('/admin/security-events', { params });
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setRows([]);
      setError(err.response?.data?.error || 'Could not load the security log.');
    }
    setLoading(false);
  }, [event, username]);

  useEffect(() => { load(); }, [load]);

  const failures = rows.filter(r => WARN.has(r.event)).length;

  return (
    <div className="mt-5 space-y-4">
      <p className="text-[13px] text-[#74777C]">
        Every sign-in, failed attempt and account change, newest first. A burst of failed
        sign-ins on one account, or from one address, is someone guessing passwords.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select className={selectCls} value={event} onChange={e => setEvent(e.target.value)}>
          <option value="">All events</option>
          {Object.entries(EVENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className={inputCls} placeholder="Filter by account (exact e-mail)" value={username}
          onChange={e => setUsername(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') load(); }} />
        <button type="button" onClick={load}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#1d2e49]">
          Refresh
        </button>
        {!loading && !error && (
          <span className="text-[12px] text-[#8c826e]">
            {rows.length} event{rows.length === 1 ? '' : 's'}
            {failures ? ` · ${failures} warning${failures === 1 ? '' : 's'}` : ''}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-[#fecaca] bg-[#fee2e2] px-4 py-3 text-[13px] font-medium text-[#dc2626]">{error}</div>
      )}
      {loading && <p className="py-8 text-center text-[13px] text-[#8c826e]">Loading…</p>}
      {!loading && !error && rows.length === 0 && <Empty title="No events" hint="Nothing matches these filters yet." />}

      {!loading && rows.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                  {['When', 'Event', 'Account', 'By', 'Address', 'Details'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className="border-b border-[#f3ecd9] last:border-0">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-[#74777C]">{fmt(r.at)}</td>
                    <td className={`whitespace-nowrap px-4 py-2 font-medium ${WARN.has(r.event) ? 'text-[#dc2626]' : 'text-[#1E1C10]'}`}>
                      {EVENT_LABELS[r.event] || r.event}
                    </td>
                    <td className="px-4 py-2 text-[#1E1C10]">{r.username || '—'}</td>
                    <td className="px-4 py-2 text-[#74777C]">{r.actor && r.actor !== r.username ? r.actor : ''}</td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-[#74777C]" title={r.user_agent || ''}>{r.ip || ''}</td>
                    <td className="px-4 py-2 text-[#74777C]">{describe(r.detail)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
