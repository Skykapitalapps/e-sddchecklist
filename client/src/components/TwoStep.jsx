import { useEffect, useRef, useState } from 'react';
import api from '../api';

/* TWO-STEP SIGN-IN AND "FORGOT PASSWORD": the pieces the sign-in page and
 * Settings share.
 *
 *  - CodeStep: after the right password, the 6-digit code (or a backup code).
 *  - SetupStep: QR code + first code. During sign-in (an admin who must set it
 *    up) it carries the sign-in challenge; from Settings it uses the session.
 *  - RecoveryCodes: the 10 backup codes, shown once.
 *  - ForgotPassword: asks for the e-mail link.
 *  - TwoStepSettings: the card in Settings.
 *
 * The QR code arrives from the server as one SVG path and is drawn as a React
 * attribute: no HTML from the server is ever inserted into the page.
 */

export const Champ = 'w-full rounded-lg border border-[#d9ccb2] bg-white text-[14px] text-[#1E1C10] shadow-sm transition placeholder:text-[#a79b84] focus:border-[#152238] focus:outline-none focus:ring-[3px] focus:ring-[#152238]/12';
export const Etiquette = 'block text-[11px] font-semibold uppercase tracking-[0.09em] mb-2 text-[#7d7360]';
const Primaire = 'flex w-full items-center justify-center gap-2 rounded-lg bg-[#152238] py-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#152238]/25 disabled:cursor-not-allowed disabled:opacity-55';
const Lien = 'text-[12.5px] font-medium text-[#152238] underline-offset-2 hover:underline';
const Petit = 'rounded-lg bg-[#152238] px-3.5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50';
const PetitClair = 'rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] disabled:opacity-50';

const errorOf = (err, fallback) => err?.response?.data?.error || fallback;

export function Alerte({ children, tone = 'error' }) {
  const styles = {
    error: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]',
    info: 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]',
    success: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]',
    warn: 'border-[#fde68a] bg-[#fffbeb] text-[#a16207]',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'}
      className={`mb-5 rounded-lg border px-4 py-3 text-[13px] font-medium leading-[1.5] ${styles[tone]}`}>
      {children}
    </div>
  );
}

export function QrCode({ qr }) {
  if (!qr || !qr.size) return null;
  const q = 4; // the white margin scanners need
  const full = qr.size + 2 * q;
  return (
    <svg viewBox={`${-q} ${-q} ${full} ${full}`} className="h-48 w-48 rounded-lg border border-[#ebdcc0]"
      role="img" aria-label="QR code to scan with your authenticator app" shapeRendering="crispEdges">
      <rect x={-q} y={-q} width={full} height={full} fill="#ffffff" />
      <path d={qr.path} fill="#000000" />
    </svg>
  );
}

function CodeInput({ value, onChange, backup, id }) {
  return backup ? (
    <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)}
      className={`${Champ} px-4 py-3 font-mono tracking-[0.12em]`} placeholder="xxxxx-xxxxx"
      autoComplete="off" autoCapitalize="none" spellCheck="false" autoFocus maxLength={20} />
  ) : (
    <input id={id} type="text" inputMode="numeric" pattern="[0-9 ]*" value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
      className={`${Champ} px-4 py-3 text-center font-mono text-[20px] tracking-[0.4em]`} placeholder="000000"
      autoComplete="one-time-code" autoFocus maxLength={6} />
  );
}

// Step 2 of the sign-in.
export function CodeStep({ challenge, onDone, onRestart }) {
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/mfa/verify', { challenge, code });
      onDone(res.data);
    } catch (err) {
      const d = err.response?.data;
      if (d?.restart) return onRestart(d.error);
      setError(errorOf(err, 'Could not check the code.'));
      setCode('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="mb-5 text-[13.5px] leading-[1.6] text-[#5f5746]">
        {backup
          ? 'Enter one of the backup codes you saved when you set up two-step sign-in. Each one works once.'
          : 'Open your authenticator app and enter the 6-digit code shown for this account.'}
      </p>
      <div className="mb-5">
        <label htmlFor="mfa-code" className={Etiquette}>{backup ? 'Backup code' : 'Code'}</label>
        <CodeInput id="mfa-code" value={code} onChange={setCode} backup={backup} />
      </div>
      {error && <Alerte>{error}</Alerte>}
      <button type="submit" disabled={loading || (backup ? code.trim().length < 10 : code.length !== 6)} className={Primaire}>
        {loading ? 'Checking' : 'Verify'}
      </button>
      <div className="mt-5 flex items-center justify-between">
        <button type="button" className={Lien} onClick={() => { setBackup(b => !b); setCode(''); setError(''); }}>
          {backup ? 'Use the authenticator app' : 'Lost your phone? Use a backup code'}
        </button>
        <button type="button" className={Lien} onClick={() => onRestart('')}>Back</button>
      </div>
    </form>
  );
}

// Set-up: scan, then confirm with the first code. `challenge` during sign-in,
// undefined from Settings.
export function SetupStep({ challenge, onDone, onRestart, onCancel, intro }) {
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const started = useRef(false);

  async function start() {
    setError('');
    try {
      const res = await api.post('/auth/mfa/setup', challenge ? { challenge } : {});
      setSetup(res.data);
    } catch (err) {
      const d = err.response?.data;
      if (d?.restart && onRestart) return onRestart(d.error);
      setError(errorOf(err, 'Could not start the setup.'));
    }
  }
  // Once: React's development mode runs effects twice, and each start makes a
  // new secret, which would leave the QR code on screen out of date.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, []);

  async function confirm(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/mfa/setup/confirm', challenge ? { challenge, code } : { code });
      onDone(res.data);
    } catch (err) {
      const d = err.response?.data;
      if (d?.restart && onRestart) return onRestart(d.error);
      if (d?.restart_setup) { setSetup(null); setCode(''); start(); }
      setError(errorOf(err, 'Could not check the code.'));
      setCode('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={confirm} noValidate>
      {intro}
      <ol className="mb-5 space-y-2 text-[13.5px] leading-[1.55] text-[#5f5746]">
        <li><strong className="text-[#1E1C10]">1.</strong> Install an authenticator app on your phone: Google Authenticator, Microsoft Authenticator or similar.</li>
        <li><strong className="text-[#1E1C10]">2.</strong> In the app, add an account and scan this QR code.</li>
        <li><strong className="text-[#1E1C10]">3.</strong> Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="mb-4 flex flex-col items-center">
        {setup ? <QrCode qr={setup.qr} /> : (
          <div className="flex h-48 w-48 items-center justify-center rounded-lg border border-[#ebdcc0] text-[12.5px] text-[#8c826e]">
            {error ? '—' : 'Loading…'}
          </div>
        )}
        {setup && (
          <button type="button" className={`${Lien} mt-3`} onClick={() => setShowKey(v => !v)}>
            {showKey ? 'Hide the key' : 'Cannot scan? Enter a key instead'}
          </button>
        )}
        {setup && showKey && (
          <p className="mt-2 select-all break-all rounded-lg bg-[#faf3e0] px-3 py-2 text-center font-mono text-[13px] tracking-[0.08em] text-[#1E1C10]">
            {setup.secret}
          </p>
        )}
      </div>
      <div className="mb-5">
        <label htmlFor="mfa-setup-code" className={Etiquette}>Code from the app</label>
        <CodeInput id="mfa-setup-code" value={code} onChange={setCode} />
      </div>
      {error && <Alerte>{error}</Alerte>}
      <button type="submit" disabled={loading || !setup || code.length !== 6} className={Primaire}>
        {loading ? 'Checking' : 'Turn on two-step sign-in'}
      </button>
      {(onCancel || onRestart) && (
        <div className="mt-5 text-right">
          <button type="button" className={Lien} onClick={() => (onCancel ? onCancel() : onRestart(''))}>
            {onCancel ? 'Cancel' : 'Back'}
          </button>
        </div>
      )}
    </form>
  );
}

// The backup codes, shown once.
export function RecoveryCodes({ codes, onContinue, continueLabel = 'I have saved them — continue' }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n');

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }
  function download() {
    const blob = new Blob([`Backup codes for two-step sign-in (Skykapital E&S)\nEach code works once.\n\n${text}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'skykapital-backup-codes.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div>
      <Alerte tone="warn">
        Save these backup codes somewhere safe (a password manager, or printed). If you lose your phone,
        each code lets you sign in once. They will not be shown again.
      </Alerte>
      <ul className="mb-5 grid grid-cols-2 gap-2 rounded-lg border border-[#ebdcc0] bg-[#faf3e0] p-4 font-mono text-[14px] tracking-[0.06em] text-[#1E1C10]">
        {codes.map(c => <li key={c} className="select-all text-center">{c}</li>)}
      </ul>
      <div className="mb-5 flex gap-3">
        <button type="button" onClick={copy} className={PetitClair}>{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" onClick={download} className={PetitClair}>Download .txt</button>
      </div>
      {onContinue && <button type="button" onClick={onContinue} className={Primaire}>{continueLabel}</button>}
    </div>
  );
}

// "Forgot password?"
export function ForgotPassword({ initialUsername = '', onBack }) {
  const [username, setUsername] = useState(initialUsername);
  const [result, setResult] = useState(null); // { tone, text }
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setResult(null);
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { username });
      setResult({ tone: 'success', text: res.data.message });
    } catch (err) {
      setResult({ tone: 'error', text: errorOf(err, 'Could not send the link. Try again.') });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="mb-5 text-[13.5px] leading-[1.6] text-[#5f5746]">
        Enter the e-mail address you sign in with. We will send a link to choose a new password.
      </p>
      <div className="mb-5">
        <label htmlFor="forgot-username" className={Etiquette}>E-mail</label>
        <input id="forgot-username" type="email" value={username} onChange={(e) => setUsername(e.target.value)}
          className={`${Champ} px-4 py-3`} placeholder="name@company.com" autoComplete="username"
          autoCapitalize="none" spellCheck="false" autoFocus maxLength={320} />
      </div>
      {result && <Alerte tone={result.tone}>{result.text}</Alerte>}
      <button type="submit" disabled={loading || !username.trim()} className={Primaire}>
        {loading ? 'Sending' : 'Send the link'}
      </button>
      <div className="mt-5 text-right">
        <button type="button" className={Lien} onClick={onBack}>Back to sign in</button>
      </div>
    </form>
  );
}

// The card in Settings.
export function TwoStepSettings() {
  const [st, setSt] = useState(null);
  const [mode, setMode] = useState('view'); // view | setup | codes | renew | off
  const [codes, setCodes] = useState([]);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/auth/mfa').then(r => setSt(r.data)).catch(() => setSt(null));
  useEffect(() => { load(); }, []);

  if (!st || !st.available) return null;

  const reset = () => { setCode(''); setPassword(''); setMsg(null); };

  async function renew(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await api.post('/auth/mfa/recovery-codes', { code });
      setCodes(r.data.recovery_codes); setMode('codes'); setCode('');
    } catch (err) { setMsg({ tone: 'error', text: errorOf(err, 'Could not make new backup codes.') }); }
    setBusy(false);
  }
  async function turnOff(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await api.post('/auth/mfa/disable', { password, code });
      reset(); setMode('view'); setMsg({ tone: 'success', text: 'Two-step sign-in is off.' }); load();
    } catch (err) { setMsg({ tone: 'error', text: errorOf(err, 'Could not turn it off.') }); }
    setBusy(false);
  }

  return (
    <div className="mt-5 rounded-xl border border-[#ebdcc0] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e]">Two-step sign-in</p>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset ${st.enabled ? 'bg-[#ecfdf5] text-[#047857] ring-[#a7f3d0]' : 'bg-[#faf3e0] text-[#7d7360] ring-[#ebdcc0]'}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />{st.enabled ? 'On' : 'Off'}
        </span>
      </div>

      {msg && mode === 'view' && <Alerte tone={msg.tone}>{msg.text}</Alerte>}

      {mode === 'view' && !st.enabled && (
        <>
          <p className="mb-4 text-[13px] leading-[1.6] text-[#5f5746]">
            {st.required
              ? 'Required for administrator accounts. After your password, you will also enter a code from an authenticator app on your phone.'
              : 'Protect your account even if someone learns your password: after it, you also enter a code from an authenticator app on your phone.'}
          </p>
          <button type="button" className={Petit} onClick={() => { reset(); setMode('setup'); }}>Turn on</button>
        </>
      )}

      {mode === 'view' && st.enabled && (
        <>
          <p className="mb-1 text-[13px] leading-[1.6] text-[#5f5746]">
            Signing in asks for a code from your authenticator app after your password.
          </p>
          <p className={`mb-4 text-[13px] ${st.recovery_codes_left <= 3 ? 'font-semibold text-[#a16207]' : 'text-[#5f5746]'}`}>
            Backup codes left: {st.recovery_codes_left}{st.recovery_codes_left <= 3 ? ' — make new ones.' : ''}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={PetitClair} onClick={() => { reset(); setMode('renew'); }}>Make new backup codes</button>
            {!st.required && (
              <button type="button" className={PetitClair} onClick={() => { reset(); setMode('off'); }}>Turn off</button>
            )}
          </div>
          {st.required && (
            <p className="mt-3 text-[12px] text-[#8c826e]">Administrator accounts must keep it on. Lost your phone? Ask the owner to reset it.</p>
          )}
        </>
      )}

      {mode === 'setup' && (
        <div className="max-w-sm">
          <SetupStep onCancel={() => setMode('view')}
            onDone={(d) => { setCodes(d.recovery_codes || []); setMode('codes'); load(); }} />
        </div>
      )}

      {mode === 'codes' && (
        <div className="max-w-sm">
          <RecoveryCodes codes={codes} continueLabel="Done" onContinue={() => { setCodes([]); setMode('view'); load(); }} />
        </div>
      )}

      {mode === 'renew' && (
        <form onSubmit={renew} className="max-w-sm" noValidate>
          <p className="mb-4 text-[13px] leading-[1.6] text-[#5f5746]">Your old backup codes stop working. Enter a code from your app to continue.</p>
          <div className="mb-4"><label htmlFor="renew-code" className={Etiquette}>Code</label>
            <CodeInput id="renew-code" value={code} onChange={setCode} /></div>
          {msg && <Alerte tone={msg.tone}>{msg.text}</Alerte>}
          <div className="flex gap-3">
            <button type="submit" disabled={busy || code.length !== 6} className={Petit}>Make new codes</button>
            <button type="button" className={PetitClair} onClick={() => setMode('view')}>Cancel</button>
          </div>
        </form>
      )}

      {mode === 'off' && (
        <form onSubmit={turnOff} className="max-w-sm" noValidate>
          <p className="mb-4 text-[13px] leading-[1.6] text-[#5f5746]">Your account will be protected by your password only.</p>
          <div className="mb-4"><label htmlFor="off-password" className={Etiquette}>Password</label>
            <input id="off-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className={`${Champ} px-4 py-2.5`} autoComplete="current-password" /></div>
          <div className="mb-4"><label htmlFor="off-code" className={Etiquette}>Code from the app (or a backup code)</label>
            <input id="off-code" type="text" value={code} onChange={(e) => setCode(e.target.value)}
              className={`${Champ} px-4 py-2.5 font-mono`} autoComplete="one-time-code" maxLength={20} /></div>
          {msg && <Alerte tone={msg.tone}>{msg.text}</Alerte>}
          <div className="flex gap-3">
            <button type="submit" disabled={busy || !password || !code.trim()} className={Petit}>Turn off</button>
            <button type="button" className={PetitClair} onClick={() => setMode('view')}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
