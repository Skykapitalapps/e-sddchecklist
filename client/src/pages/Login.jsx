import { useState } from 'react';
import api from '../api';

export default function Login({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // Part a faux a chaque ouverture: un mot de passe ne reste pas visible d une
  // session a l autre, et personne ne decouvre le sien affiche en clair.
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/login', form);
      // The session itself is in an HttpOnly cookie the server just set; only
      // the profile (no secret in it) is kept for the next page load.
      const u = {
        username: res.data.username,
        role: res.data.role,
        scope_project_ids: res.data.scope_project_ids ?? [],
        scope_sub_section_ids: res.data.scope_sub_section_ids ?? [],
        scope_project_id: res.data.scope_project_id ?? null,
        scope_sub_section_id: res.data.scope_sub_section_id ?? null,
      };
      localStorage.setItem('user', JSON.stringify(u));
      onLogin(u);
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#faf3e0] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <svg viewBox="0 0 100 100" className="w-16 h-16 mx-auto mb-4 drop-shadow" aria-hidden="true">
            <path d="M0.64 0.00 L1.91 0.00 L12.10 10.19 L19.75 15.29 L33.76 21.02 L43.95 22.93 L60.51 22.29 L75.16 17.83 L85.99 11.46 L98.09 0.00 L99.36 0.00 L100.00 1.91 L88.54 14.01 L84.08 21.02 L80.89 28.03 L78.34 36.31 L77.71 43.31 L77.07 43.95 L77.07 56.05 L78.98 66.24 L84.71 80.25 L89.81 87.90 L100.00 98.73 L98.09 100.00 L88.54 90.45 L83.44 86.62 L68.79 79.62 L56.69 77.07 L43.31 77.07 L31.21 79.62 L18.47 85.35 L8.28 92.99 L1.91 100.00 L0.00 99.36 L0.00 98.09 L9.55 88.54 L16.56 77.71 L20.38 68.15 L22.93 54.78 L22.29 40.13 L18.47 26.75 L12.74 15.92 L8.92 10.83 L0.00 1.91 L0.00 0.64 Z" fill="#001a3d" />
          </svg>
          <h1 className="text-[30px] font-semibold tracking-[-0.02em] text-[#152238]">Skykapital</h1>
          <p className="mt-1.5 text-[13px] text-[#74777C]">E&amp;S Due Diligence Tracker</p>
        </div>

        <div className="rounded-xl border border-[#ebdcc0] bg-white p-8 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-6px_rgba(16,24,40,0.12)]">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Username</label>
              <input
                type="text"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] text-[#1E1C10] shadow-sm transition placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10"
                placeholder="Enter username"
                autoComplete="username"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Password</label>
              {/* Le champ et son bouton dans un conteneur relatif: le bouton se
                  pose DANS le champ, et le padding droit lui reserve la place
                  pour qu un mot de passe long ne passe pas dessous. */}
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full rounded-lg border border-[#d9ccb2] bg-white py-2.5 pl-3.5 pr-11 text-[13px] text-[#1E1C10] shadow-sm transition placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10"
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
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-[#8c826e] transition hover:text-[#152238] focus:outline-none focus-visible:text-[#152238]"
                >
                  {showPassword ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <path d="M6.61 6.61A18.15 18.15 0 0 0 2 12s3 8 10 8a9.74 9.74 0 0 0 5.39-1.61" />
                      <line x1="2" y1="2" x2="22" y2="22" />
                    </svg>
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fee2e2] px-3.5 py-3 text-[13px] font-medium text-[#dc2626]">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ef4444]" />
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#152238] py-3 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
