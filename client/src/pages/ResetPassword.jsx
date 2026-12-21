import { useEffect, useState } from 'react';
import api from '../api';
import { Alerte, Champ, Etiquette } from '../components/TwoStep';

/* CHOOSING A NEW PASSWORD FROM AN E-MAILED LINK
 *
 * The link is /reset-password#token=... The token is after the #, so the
 * browser never sends it to any server -- not ours in a log line, not another
 * site in a Referer header. It is read once, then removed from the address bar
 * and the history, so it is not left behind on a shared computer.
 */

function readToken() {
  const m = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/.exec(window.location.hash || '');
  return m ? m[1] : null;
}

export default function ResetPassword() {
  const [token] = useState(readToken);
  const [state, setState] = useState(token ? 'checking' : 'bad'); // checking | ready | bad | done
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [badText, setBadText] = useState('This link is not complete. Open it again from the e-mail, or ask for a new one.');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try { window.history.replaceState(null, '', '/reset-password'); } catch { /* old browser */ }
    if (!token) return;
    api.post('/auth/reset-password/check', { token })
      .then(() => setState('ready'))
      .catch((err) => { setBadText(err.response?.data?.error || 'This link cannot be used.'); setState('bad'); });
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (next !== confirm) return setError('The two passwords do not match.');
    if (next.length < 10) return setError('The password must be at least 10 characters.');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, new_password: next });
      // Every session was signed out, this browser's included.
      try { localStorage.removeItem('user'); } catch { /* storage disabled */ }
      setState('done');
    } catch (err) {
      const d = err.response?.data;
      if (d?.expired) { setBadText(d.error); setState('bad'); }
      else setError(d?.error || 'Could not set the new password.');
    } finally {
      setLoading(false);
    }
  }

  const toSignIn = () => { window.location.href = '/'; };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf3e0] px-5 py-12">
      <div className="w-full max-w-[25rem] rounded-xl border border-[#ebdcc0] bg-white p-7 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
        <h1 className="mb-1.5 text-[22px] font-semibold tracking-[-0.02em] text-[#152238]">Choose a new password</h1>
        <p className="mb-6 text-[13px] text-[#8c826e]">E&amp;S Due Diligence Tracker</p>

        {state === 'checking' && <p className="text-[13px] text-[#8c826e]">Checking the link…</p>}

        {state === 'bad' && (
          <>
            <Alerte>{badText}</Alerte>
            <button type="button" onClick={toSignIn} className="text-[13px] font-medium text-[#152238] underline-offset-2 hover:underline">
              Go to the sign-in page
            </button>
          </>
        )}

        {state === 'done' && (
          <>
            <Alerte tone="success">
              Your password has been changed, and every open session has been signed out. Sign in with the new password.
            </Alerte>
            <button type="button" onClick={toSignIn}
              className="flex w-full items-center justify-center rounded-lg bg-[#152238] py-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49]">
              Sign in
            </button>
          </>
        )}

        {state === 'ready' && (
          <form onSubmit={submit} noValidate>
            <div className="mb-5">
              <label htmlFor="reset-new" className={Etiquette}>New password</label>
              <input id="reset-new" type="password" value={next} onChange={(e) => setNext(e.target.value)}
                className={`${Champ} px-4 py-3`} placeholder="At least 10 characters" autoComplete="new-password" autoFocus />
            </div>
            <div className="mb-5">
              <label htmlFor="reset-confirm" className={Etiquette}>Confirm new password</label>
              <input id="reset-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                className={`${Champ} px-4 py-3`} autoComplete="new-password" />
            </div>
            {error && <Alerte>{error}</Alerte>}
            <button type="submit" disabled={loading || !next || !confirm}
              className="flex w-full items-center justify-center rounded-lg bg-[#152238] py-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:cursor-not-allowed disabled:opacity-55">
              {loading ? 'Saving' : 'Set the new password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
