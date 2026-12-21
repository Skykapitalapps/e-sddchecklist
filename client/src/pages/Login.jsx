import { useState } from 'react';
import api from '../api';
import { CodeStep, SetupStep, RecoveryCodes, ForgotPassword, Alerte } from '../components/TwoStep';

/* LA PAGE DE CONNEXION
 *
 * Deux panneaux a partir de lg: la marque a gauche sur navy, le formulaire a
 * droite sur blanc. C est la mise en page des outils d entreprise, et elle dit
 * en un coup d oeil ou l on est -- une carte flottante au milieu d un fond
 * creme ne le disait pas.
 *
 * En dessous de lg le panneau de marque disparait et son essentiel remonte en
 * tete du formulaire: sur un telephone, une colonne decorative ne ferait que
 * repousser les champs sous la ligne de flottaison.
 *
 * Le logo n est pas touche: meme trace, meme couleur.
 */

const MARQUE = 'M0.64 0.00 L1.91 0.00 L12.10 10.19 L19.75 15.29 L33.76 21.02 L43.95 22.93 L60.51 22.29 L75.16 17.83 L85.99 11.46 L98.09 0.00 L99.36 0.00 L100.00 1.91 L88.54 14.01 L84.08 21.02 L80.89 28.03 L78.34 36.31 L77.71 43.31 L77.07 43.95 L77.07 56.05 L78.98 66.24 L84.71 80.25 L89.81 87.90 L100.00 98.73 L98.09 100.00 L88.54 90.45 L83.44 86.62 L68.79 79.62 L56.69 77.07 L43.31 77.07 L31.21 79.62 L18.47 85.35 L8.28 92.99 L1.91 100.00 L0.00 99.36 L0.00 98.09 L9.55 88.54 L16.56 77.71 L20.38 68.15 L22.93 54.78 L22.29 40.13 L18.47 26.75 L12.74 15.92 L8.92 10.83 L0.00 1.91 L0.00 0.64 Z';

// Ce que l outil couvre. Trois lignes, pas un argumentaire: la personne qui
// arrive ici a deja un compte, elle verifie seulement qu elle est au bon endroit.
const COUVERTURE = [
  'Environmental and social due diligence',
  'Site-level HSE, workforce and grievance tracking',
  'Corridor monitoring against ESIA baselines',
];

const Champ = 'w-full rounded-lg border border-[#d9ccb2] bg-white text-[14px] text-[#1E1C10] shadow-sm transition placeholder:text-[#a79b84] focus:border-[#152238] focus:outline-none focus:ring-[3px] focus:ring-[#152238]/12';
const Etiquette = 'block text-[11px] font-semibold uppercase tracking-[0.09em] mb-2 text-[#7d7360]';

export default function Login({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // Part a faux a chaque ouverture: un mot de passe ne reste pas visible d une
  // session a l autre, et personne ne decouvre le sien affiche en clair.
  const [showPassword, setShowPassword] = useState(false);
  // Majuscules bloquees: la cause la plus banale d un echec de connexion, et
  // la seule que le champ masque empeche de voir. On le dit au lieu de laisser
  // la personne retaper trois fois le bon mot de passe.
  const [capsLock, setCapsLock] = useState(false);
  // Where the sign-in is: the password form, then -- for an account with
  // two-step sign-in -- the code ('verify') or its first setup ('setup'), the
  // backup codes after a setup ('codes'), a backup-code notice ('notice'), or
  // the "forgot password" form ('forgot').
  const [step, setStep] = useState({ kind: 'password' });

  const guetterCaps = (e) => {
    const m = e.getModifierState && e.getModifierState('CapsLock');
    if (typeof m === 'boolean') setCapsLock(m);
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/login', form);
      // The password was right but the account has two-step sign-in: no
      // session yet, only a short-lived challenge for the next step.
      if (res.data.mfa) {
        setForm((f) => ({ ...f, password: '' }));
        setStep({ kind: res.data.mfa, challenge: res.data.challenge });
        return;
      }
      finish(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  // The session itself is in an HttpOnly cookie the server just set; only the
  // profile (no secret in it) is kept for the next page load.
  function finish(data) {
    if (data.recovery_codes) return setStep({ kind: 'codes', data });
    if (typeof data.recovery_codes_left === 'number' && step.kind !== 'notice') {
      return setStep({ kind: 'notice', data });
    }
    const u = {
      username: data.username,
      role: data.role,
      scope_project_ids: data.scope_project_ids ?? [],
      scope_sub_section_ids: data.scope_sub_section_ids ?? [],
      scope_project_id: data.scope_project_id ?? null,
      scope_sub_section_id: data.scope_sub_section_id ?? null,
    };
    localStorage.setItem('user', JSON.stringify(u));
    onLogin(u);
  }

  function restart(message) {
    setStep({ kind: 'password' });
    setError(message || '');
  }

  const TITRES = {
    verify: ['Two-step sign-in', 'Enter the code from your authenticator app.'],
    setup: ['Set up two-step sign-in', 'Required for administrator accounts.'],
    codes: ['Your backup codes', 'Two-step sign-in is on.'],
    notice: ['Backup code used', 'You are signed in.'],
    forgot: ['Forgot your password?', 'We will e-mail you a link.'],
  };

  return (
    <div className="min-h-screen bg-[#faf3e0] lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* LE PANNEAU DE MARQUE -- masque sous lg, voir l entete du formulaire. */}
      <aside className="relative hidden overflow-hidden bg-[#0d182b] px-14 py-16 lg:flex lg:flex-col lg:justify-between">
        {/* Deux halos tres doux. Ils donnent de la profondeur au navy sans rien
            y dessiner: un aplat de cette taille parait mort, une illustration
            daterait. aria-hidden, ils ne portent aucune information. */}
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-[22rem] w-[22rem] rounded-full bg-[#1e3a5f] opacity-40 blur-[90px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-16 h-[26rem] w-[26rem] rounded-full bg-[#15314f] opacity-50 blur-[100px]" />

        <div className="relative">
          <svg viewBox="0 0 100 100" className="h-11 w-11" aria-hidden="true">
            <path d={MARQUE} fill="#faf3e0" />
          </svg>
        </div>

        <div className="relative">
          <h2 className="max-w-[20ch] text-[34px] font-semibold leading-[1.12] tracking-[-0.025em] text-white">
            Environmental &amp; social performance, site by site.
          </h2>
          <ul className="mt-9 space-y-3.5">
            {COUVERTURE.map((ligne) => (
              <li key={ligne} className="flex items-start gap-3 text-[13.5px] leading-[1.5] text-[#b9c6d8]">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#6b8db5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-[3px] shrink-0" aria-hidden="true">
                  <path d="m5 12 5 5L20 7" />
                </svg>
                {ligne}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[12px] text-[#7d8ea6]">Skykapital Europe &middot; Hitech Construction</p>
      </aside>

      {/* LE FORMULAIRE */}
      <main className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8 lg:min-h-0 lg:px-14">
        <div className="w-full max-w-[25rem]">
          {/* L entete ne parait que sous lg, la ou le panneau de marque a
              disparu: sinon le logo serait affiche deux fois sur l ecran. */}
          <div className="mb-9 text-center lg:hidden">
            <svg viewBox="0 0 100 100" className="mx-auto mb-4 h-14 w-14" aria-hidden="true">
              <path d={MARQUE} fill="#001a3d" />
            </svg>
            <h1 className="text-[27px] font-semibold tracking-[-0.025em] text-[#152238]">Skykapital</h1>
            <p className="mt-1.5 text-[13px] text-[#8c826e]">E&amp;S Due Diligence Tracker</p>
          </div>

          <div className="mb-8 hidden lg:block">
            <h1 className="text-[27px] font-semibold tracking-[-0.025em] text-[#152238]">{TITRES[step.kind]?.[0] || 'Sign in'}</h1>
            <p className="mt-2 text-[13.5px] text-[#8c826e]">{TITRES[step.kind]?.[1] || 'E&S Due Diligence Tracker'}</p>
          </div>
          {step.kind !== 'password' && (
            <h2 className="mb-5 text-[19px] font-semibold tracking-[-0.02em] text-[#152238] lg:hidden">{TITRES[step.kind]?.[0]}</h2>
          )}

          {step.kind === 'verify' && (
            <CodeStep challenge={step.challenge} onDone={finish} onRestart={restart} />
          )}
          {step.kind === 'setup' && (
            <SetupStep challenge={step.challenge} onDone={finish} onRestart={restart}
              intro={(
                <p className="mb-4 text-[13.5px] leading-[1.6] text-[#5f5746]">
                  Administrator accounts need a second step to sign in: a code from an app on your phone,
                  so that a stolen password alone is not enough. It takes a minute, once.
                </p>
              )} />
          )}
          {step.kind === 'codes' && (
            <RecoveryCodes codes={step.data.recovery_codes}
              onContinue={() => { const { recovery_codes, ...rest } = step.data; finish(rest); }} />
          )}
          {step.kind === 'notice' && (
            <div>
              <Alerte tone={step.data.recovery_codes_left <= 3 ? 'warn' : 'info'}>
                You signed in with a backup code. It cannot be used again: {step.data.recovery_codes_left} left.
                {step.data.recovery_codes_left <= 3 && ' Make new ones in Settings, Two-step sign-in.'}
              </Alerte>
              <button type="button" onClick={() => finish(step.data)}
                className="flex w-full items-center justify-center rounded-lg bg-[#152238] py-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49]">
                Continue
              </button>
            </div>
          )}
          {step.kind === 'forgot' && (
            <ForgotPassword initialUsername={form.username} onBack={() => restart('')} />
          )}

          {step.kind === 'password' && (
          <form onSubmit={handleSubmit} noValidate>
            <div className="mb-5">
              <label htmlFor="login-username" className={Etiquette}>Username</label>
              <input
                id="login-username"
                type="text"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                className={`${Champ} px-4 py-3`}
                placeholder="Enter username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                required
              />
            </div>

            <div className="mb-5">
              <label htmlFor="login-password" className={Etiquette}>Password</label>
              {/* Le champ et son bouton dans un conteneur relatif: le bouton se
                  pose DANS le champ, et le padding droit lui reserve la place
                  pour qu un mot de passe long ne passe pas dessous. */}
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  onKeyUp={guetterCaps}
                  onKeyDown={guetterCaps}
                  onBlur={() => setCapsLock(false)}
                  className={`${Champ} py-3 pl-4 pr-12`}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  // tabIndex -1: la tabulation doit aller du mot de passe au
                  // bouton Sign In, pas s arreter sur un bouton d affichage.
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-[1px] right-[1px] flex w-11 items-center justify-center rounded-r-lg text-[#9a8f79] transition hover:text-[#152238]"
                >
                  {showPassword ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <path d="M6.61 6.61A18.15 18.15 0 0 0 2 12s3 8 10 8a9.74 9.74 0 0 0 5.39-1.61" />
                      <line x1="2" y1="2" x2="22" y2="22" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
              {capsLock && (
                <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[#a16207]" role="status">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 10 6-6 6 6M8 20h8" />
                  </svg>
                  Caps Lock is on
                </p>
              )}
              <div className="mt-2 text-right">
                <button type="button" onClick={() => { setError(''); setStep({ kind: 'forgot' }); }}
                  className="text-[12.5px] font-medium text-[#152238] underline-offset-2 hover:underline">
                  Forgot password?
                </button>
              </div>
            </div>

            {/* role=alert: un lecteur d ecran annonce l echec sans qu il faille
                revenir chercher le message a la main. */}
            {error && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] font-medium text-[#b91c1c]">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mt-[2px] shrink-0" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7.5v5M12 16.2v.3" />
                </svg>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#152238] py-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#152238]/25 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {loading && (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="animate-spin" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.6" opacity="0.3" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              )}
              {loading ? 'Signing in' : 'Sign in'}
            </button>
          </form>
          )}

          <p className="mt-8 text-center text-[12px] leading-[1.6] text-[#9a8f79] lg:text-left">
            Accounts are issued by the E&amp;S team. Contact your HSE manager if you cannot sign in.
          </p>
        </div>
      </main>
    </div>
  );
}
