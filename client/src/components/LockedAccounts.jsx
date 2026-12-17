import { useCallback, useEffect, useState } from 'react';
import api from '../api';
import { Card, Empty } from './ui';

// Locked accounts (owner only): accounts locked after too many wrong
// passwords, and accounts with failed sign-ins in the last 24 hours. The owner
// can end a lock early. Everything is rendered as text by React.

function fmt(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch { return String(ts); }
}

function left(until) {
  const m = Math.ceil((new Date(until).getTime() - Date.now()) / 60000);
  if (m >= 120) return `${Math.round(m / 60)} h left`;
  return `${Math.max(1, m)} min left`;
}

export default function LockedAccounts({ onCount }) {
  const [rows, setRows] = useState([]);
  const [emailOn, setEmailOn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/admin/account-locks');
      const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
      setRows(accounts);
      setEmailOn(!!data?.email_configured);
      onCount?.(accounts.filter(a => a.locked).length);
    } catch (err) {
      setRows([]);
      setError(err.response?.data?.error || 'Could not load locked accounts.');
    }
    setLoading(false);
  }, [onCount]);

  useEffect(() => { load(); }, [load]);

  async function unlock(username) {
    if (!window.confirm(`Unlock ${username}? They can sign in again straight away.`)) return;
    setBusy(username);
    setNote('');
    try {
      await api.post('/admin/account-locks/unlock', { username });
      setNote(`${username} is unlocked. If they forgot their password, set a new one in the Users tab.`);
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not unlock the account.');
    }
    setBusy('');
  }

  const locked = rows.filter(r => r.locked);

  return (
    <div className="mt-5 space-y-4">
      <p className="text-[13px] text-[#74777C]">
        Five wrong passwords lock an account: 15 minutes the first time, 1 hour the second,
        24 hours after that. While it is locked even the right password is refused.
        You are e-mailed when an account is locked, and so is its owner.
      </p>

      {!emailOn && !loading && !error && (
        <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-[13px] text-[#92400e]">
          <span className="font-semibold">Alert e-mails are not set up.</span> Locks still work and are
          listed here, but nobody is e-mailed. On Vercel, set <code>ALERT_FROM</code> and either{' '}
          <code>SMTP_USER</code> + <code>SMTP_PASS</code> or <code>RESEND_API_KEY</code> (the same
          settings as the daily alert e-mails).
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={load}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#1d2e49]">
          Refresh
        </button>
        {!loading && !error && (
          <span className={`text-[12px] ${locked.length ? 'font-semibold text-[#dc2626]' : 'text-[#8c826e]'}`}>
            {locked.length ? `${locked.length} locked now` : 'No account is locked'}
            {rows.length > locked.length ? ` · ${rows.length - locked.length} with failed sign-ins today` : ''}
          </span>
        )}
      </div>

      {note && (
        <div className="rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-3 text-[13px] font-medium text-[#047857]">{note}</div>
      )}
      {error && (
        <div className="rounded-xl border border-[#fecaca] bg-[#fee2e2] px-4 py-3 text-[13px] font-medium text-[#dc2626]">{error}</div>
      )}
      {loading && <p className="py-8 text-center text-[13px] text-[#8c826e]">Loading…</p>}
      {!loading && !error && rows.length === 0 && (
        <Empty title="Nothing to report" hint="No failed sign-ins in the last 24 hours." />
      )}

      {!loading && rows.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                  {['Account', 'Status', 'Last failed sign-in', 'From address', ''].map(h => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.username} className="border-b border-[#f3ecd9] last:border-0">
                    <td className="px-4 py-2 font-medium text-[#1E1C10]">{r.username}</td>
                    <td className="whitespace-nowrap px-4 py-2">
                      {r.locked ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fee2e2] px-2.5 py-0.5 text-[12px] font-semibold text-[#dc2626]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" />
                          Locked · {left(r.locked_until)}
                        </span>
                      ) : (
                        <span className="text-[#74777C]">
                          {r.failures ? `${r.failures} failed attempt${r.failures === 1 ? '' : 's'}` : 'Lock ended'}
                        </span>
                      )}
                      {r.lock_level > 1 && <span className="ml-2 text-[12px] text-[#8c826e]">lock #{r.lock_level} today</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-[#74777C]">{fmt(r.last_failed_at)}</td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-[#74777C]">{r.last_ip || ''}</td>
                    <td className="px-4 py-2 text-right">
                      {r.locked && (
                        <button type="button" disabled={busy === r.username} onClick={() => unlock(r.username)}
                          className="rounded-lg border border-[#e5dcbf] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#152238] hover:bg-[#faf3e0] disabled:opacity-50">
                          {busy === r.username ? 'Unlocking…' : 'Unlock'}
                        </button>
                      )}
                    </td>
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
