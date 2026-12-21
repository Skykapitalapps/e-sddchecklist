import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import api from '../api';
import { OWNER, canSeeDashboard } from '../owner';

// Chat nav tab with an unread badge (full chat lives on the /chat page)
function ChatNavLink({ user }) {
  const location = useLocation();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    const check = () => api.get('/chat').then(r => {
      if (!active) return;
      if (location.pathname === '/chat') {
        const newest = r.data.length ? new Date(r.data[r.data.length - 1].created_at).getTime() : 0;
        localStorage.setItem('chatLastSeen', String(newest));
        setUnread(0);
      } else {
        const seen = Number(localStorage.getItem('chatLastSeen') || 0);
        setUnread(r.data.filter(m => new Date(m.created_at).getTime() > seen && m.username !== user?.username).length);
      }
    }).catch(() => {});
    check();
    const t = setInterval(check, location.pathname === '/chat' ? 4000 : 20000);
    return () => { active = false; clearInterval(t); };
  }, [location.pathname, user]);

  const active = location.pathname === '/chat';
  return (
    <Link to="/chat"
      className={`relative px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
        active ? 'bg-white/[0.12] text-white ring-1 ring-inset ring-white/20' : 'text-white/70 hover:bg-white/[0.07] hover:text-white'
      }`}>
      Chat
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-[#ef4444] text-white text-[10px] font-semibold tabular-nums rounded-full flex items-center justify-center ring-2 ring-[#152238]">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function DropdownMenu({ label, items, basePath }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();

  const isActive = items.some(i => location.pathname.startsWith(i.path));

  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
          isActive ? 'bg-white/[0.12] text-white ring-1 ring-inset ring-white/20' : 'text-white/70 hover:bg-white/[0.07] hover:text-white'
        }`}
      >
        {label}
        <svg className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-2 bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-6px_rgba(16,24,40,0.12)] z-50 min-w-[216px] py-1.5 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#e5dcbf] mb-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e]">{label}</p>
          </div>
          {items.map(item => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-2.5 px-3.5 py-2 text-[13px] transition-colors ${
                location.pathname === item.path
                  ? 'bg-[#152238]/[0.06] text-[#152238] font-semibold'
                  : 'text-[#1E1C10] hover:bg-[#faf3e0] hover:text-[#152238]'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${location.pathname === item.path ? 'bg-[#152238]' : 'bg-[#d9ccb2]'}`} />
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}


function ProfileMenu({ user, initials, roleLabel, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const isOwner = user?.username === OWNER;

  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function go(path) { setOpen(false); navigate(path); }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-lg hover:bg-white/[0.07] transition-colors">
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#FFD700] to-[#e6b800] flex items-center justify-center shadow-sm ring-1 ring-white/20">
          <span className="text-[#152238] text-xs font-black">{initials}</span>
        </div>
        <div className="hidden sm:block text-right">
          <div className="text-white text-[13px] font-semibold leading-tight truncate max-w-[160px]">{user?.username}</div>
          <div className="text-white/55 text-[10px] leading-tight">{roleLabel}</div>
        </div>
        <svg className={`hidden sm:block w-3.5 h-3.5 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-6px_rgba(16,24,40,0.12)] z-50 min-w-[232px] py-1.5 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e5dcbf] mb-1">
            <p className="text-[13px] font-semibold text-[#1E1C10] truncate">{user?.username}</p>
            <p className="text-[11px] text-[#74777C]">{roleLabel}</p>
          </div>
          <button onClick={() => go('/settings')}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#1E1C10] hover:bg-[#faf3e0] hover:text-[#152238] transition-colors">
            <svg className="w-4 h-4 text-[#8c826e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Settings
          </button>
          {isOwner && (
            <button onClick={() => go('/user-access')}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#1E1C10] hover:bg-[#faf3e0] hover:text-[#152238] transition-colors">
              <svg className="w-4 h-4 text-[#8c826e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              User Access
            </button>
          )}
          {isOwner && (
            <button onClick={() => go('/admin')}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#1E1C10] hover:bg-[#faf3e0] hover:text-[#152238] transition-colors">
              <svg className="w-4 h-4 text-[#8c826e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              Admin panel
            </button>
          )}
          <div className="border-t border-[#e5dcbf] my-1" />
          <button onClick={() => { setOpen(false); onLogout(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#dc2626] hover:bg-[#fee2e2] transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            Logout
          </button>
        </div>
      )}
    </div>
  );
}

export default function NavBar({ user, onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();

  async function handleLogout() {
    // Ends the session on the server side too: the HttpOnly cookie can only be
    // cleared by the server's answer, not by this code.
    try { await api.post('/auth/logout'); } catch { /* signed out locally either way */ }
    localStorage.removeItem('user');
    // Le pilotage d'un espace ne survit pas a la session qui l'a ouvert.
    try { sessionStorage.removeItem('pilotWorkspace'); sessionStorage.removeItem('pilotWorkspaceName'); } catch { /* storage off */ }
    onLogout();
    navigate('/login');
  }

  const navLink = (path, label) => (
    <Link
      to={path}
      className={`px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
        location.pathname === path
          ? 'bg-white/[0.12] text-white ring-1 ring-inset ring-white/20'
          : 'text-white/70 hover:bg-white/[0.07] hover:text-white'
      }`}
    >
      {label}
    </Link>
  );

  const initials = user?.username?.slice(0, 2).toUpperCase() || 'U';
  const CONSULTANT_LABEL = {
    consultant_env: 'Environmental Consultant', consultant_social: 'Social Consultant',
    consultant_heritage: 'Cultural Heritage Consultant', consultant_hs: 'Health & Safety Consultant',
  };
  const roleLabel = user?.role === 'admin' ? 'Administrator'
    : user?.role === 'submitter' ? 'Grievance Submitter'
    : user?.role === 'auditor' ? 'Auditor (Lender)'
    : user?.role === 'construction' ? 'Construction Progress'
    : user?.role === 'esg_officer' ? 'ESG Officer'
    : user?.role === 'esg_global' ? 'ESG Global'
    : user?.role === 'consultant' ? 'Consultant'
    : CONSULTANT_LABEL[user?.role] || 'Viewer';

  return (
    <nav className="bg-[#152238] sticky top-0 z-40 border-b border-[#1d2e49]">
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between py-3">
          {/* Logo + nav */}
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-2.5 flex-shrink-0 group">
              <svg viewBox="0 0 100 100" className="w-8 h-8 flex-shrink-0" aria-hidden="true">
                <path d="M0.64 0.00 L1.91 0.00 L12.10 10.19 L19.75 15.29 L33.76 21.02 L43.95 22.93 L60.51 22.29 L75.16 17.83 L85.99 11.46 L98.09 0.00 L99.36 0.00 L100.00 1.91 L88.54 14.01 L84.08 21.02 L80.89 28.03 L78.34 36.31 L77.71 43.31 L77.07 43.95 L77.07 56.05 L78.98 66.24 L84.71 80.25 L89.81 87.90 L100.00 98.73 L98.09 100.00 L88.54 90.45 L83.44 86.62 L68.79 79.62 L56.69 77.07 L43.31 77.07 L31.21 79.62 L18.47 85.35 L8.28 92.99 L1.91 100.00 L0.00 99.36 L0.00 98.09 L9.55 88.54 L16.56 77.71 L20.38 68.15 L22.93 54.78 L22.29 40.13 L18.47 26.75 L12.74 15.92 L8.92 10.83 L0.00 1.91 L0.00 0.64 Z" fill="white" />
              </svg>
              <div>
                <div className="text-white font-bold text-base leading-tight tracking-tight">Skykapital</div>
                <div className="text-white/55 text-[10px] leading-tight tracking-[0.04em]">E&amp;S Due Diligence Tracker</div>
              </div>
            </Link>

            <div className="hidden sm:block w-px h-8 bg-white/10" />

            {/* flex-wrap, parce qu un onglet de trop sortait de l ecran sans rien
                dire: le conteneur ne se repliait ni ne defilait, et le dernier
                lien passait simplement sous le menu profil. Il vaut mieux une
                barre sur deux lignes qu un ecran introuvable. */}
            <div className="hidden sm:flex flex-wrap items-center gap-1.5">
              {user?.role?.startsWith('consultant_') ? (
                <>
                  {navLink('/capture', 'Capture Extraction')}
                  <ChatNavLink user={user} />
                </>
              ) : user?.role === 'consultant' ? (
                <>
                  {navLink('/map', 'Site Map')}
                  <ChatNavLink user={user} />
                </>
              ) : user?.role === 'construction' ? (
                <>
                  {navLink('/construction', 'Construction Progress')}
                  {navLink('/map', 'Site Map')}
                  <ChatNavLink user={user} />
                </>
              ) : user?.role === 'auditor' ? (
                <>
                  {navLink('/grv/grievances', 'Grievances Dashboard')}
                  <ChatNavLink user={user} />
                </>
              ) : user?.role === 'esg_officer' ? (
                <>
                  {navLink('/', 'ESG Check-list')}
                  {navLink('/calendar', 'Skykapital Calendar')}
                  <ChatNavLink user={user} />
                </>
              ) : user?.role === 'esg_global' ? (
                /* One destination, and no chat link: the API refuses this role
                   everywhere else, so a menu item would only lead to a 403. */
                <>
                  {navLink('/esg-dashboard', 'ESG Dashboard')}
                </>
              ) : user?.role === 'submitter' ? (
                <>
                  {navLink('/grv/grievances', 'Grievances')}
                  {navLink('/grv/submit', 'Submit Grievance')}
                  <ChatNavLink user={user} />
                </>
              ) : (
                <>
                  <ChatNavLink user={user} />
                  {/* The owner, plus the accounts granted it in owner.js */}
                  {canSeeDashboard(user) && navLink('/esg-dashboard', 'ESG Dashboard')}
                  {navLink('/calendar', 'Skykapital Calendar')}
                  {user?.role === 'admin' && navLink('/construction', 'Construction Progress')}
                  {/* Les deux ecrans de suivi sous un seul menu. Cote a cote, ils
                      portaient la barre a 1030 px -- 1490 avec le logo et le menu
                      profil, soit 124 de trop sur un portable 1366. Le conteneur
                      est un flex sans retour a la ligne ni defilement, donc le
                      dernier onglet sortait simplement de l ecran au lieu de se
                      replier. Mesure faite avec les polices du site, pas estimee. */}
                  <DropdownMenu
                    label="Monitoring"
                    items={[
                      { path: '/monitoring',          label: 'Compliance Readings' },
                      { path: '/corridor-monitoring', label: 'Corridor Monitoring' },
                    ]}
                  />
                  {/* A read-only account is not offered the screens it cannot
                      use. The API refuses the write either way; offering the
                      form and then rejecting it is a worse way to say no. */}
                  <DropdownMenu
                    label="External Grievances"
                    items={[
                      { path: '/grv/grievances',           label: 'Grievances Dashboard' },
                      ...(user?.role === 'admin' ? [
                        { path: '/grv/settings',             label: 'Project Settings' },
                        { path: '/grv/resolving-solutions',  label: 'Resolving Solutions' },
                        { path: '/grv/submit',               label: 'Submit Grievance' },
                      ] : []),
                    ]}
                  />
                  {navLink('/map', 'Site Map')}
                </>
              )}
            </div>
          </div>

          {/* Reminders + Profile dropdown */}
          <div className="flex items-center gap-1.5">
            <ProfileMenu user={user} initials={initials} roleLabel={roleLabel} onLogout={handleLogout} />
          </div>
        </div>
      </div>
    </nav>
  );
}

// Le bandeau de pilotage : visible du proprietaire tant qu'il est "chez" un
// client (Admin panel, bouton Enter). Impossible a manquer, parce que toutes
// les pages montrent alors les donnees de CE client : sans le bandeau,
// l'operateur oublierait chez qui il est et lirait les chiffres d'un client
// en croyant lire ceux d'un autre.
export function PilotBanner({ user }) {
  let ws = null;
  let name = '';
  try {
    ws = sessionStorage.getItem('pilotWorkspace');
    name = sessionStorage.getItem('pilotWorkspaceName') || ws || '';
  } catch { /* storage disabled */ }
  if (!ws || user?.username !== OWNER) return null;
  const leave = () => {
    try {
      sessionStorage.removeItem('pilotWorkspace');
      sessionStorage.removeItem('pilotWorkspaceName');
    } catch { /* storage disabled */ }
    window.location.href = '/admin';
  };
  return (
    <div className="bg-[#b45309] text-white px-4 py-2 flex items-center justify-center gap-3 flex-wrap">
      <span className="text-[13px] font-medium">
        Viewing as client: <span className="font-bold">{name}</span>. Every page shows that client's data.
      </span>
      <button onClick={leave}
        className="rounded-md bg-white/15 hover:bg-white/25 px-3 py-1 text-[12px] font-semibold ring-1 ring-inset ring-white/30 transition">
        Return to Skykapital
      </button>
    </div>
  );
}
