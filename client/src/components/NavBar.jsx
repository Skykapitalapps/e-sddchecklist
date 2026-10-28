import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import api from '../api';

const CAL_PALETTE = ['#1a3c5e','#e63946','#2a9d8f','#e9a92b','#8338ec','#3a86ff','#fb5607','#06d6a0','#d62828','#457b9d','#9d4edd','#0aa1a1'];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function fmtShort(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function fmtMsgTime(iso) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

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
      className={`relative px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
        active ? 'bg-white/15 text-white shadow-inner ring-1 ring-white/10' : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
      }`}>
      Chat
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-[#e63946] text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-[#1a3c5e]">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    api.get('/esg-checklist/items').then(r => { if (active) setEvents(r.data); }).catch(() => {});
    // refresh every 5 min while the app is open
    const t = setInterval(() => api.get('/esg-checklist/items').then(r => setEvents(r.data)).catch(() => {}), 300000);
    return () => { active = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const tKey = todayKey();
  const horizon = (() => { const d = new Date(); d.setDate(d.getDate() + 14); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();

  const pending  = events.filter(e => e.deadline && e.status !== 'complete' && e.status !== 'na');
  const overdue  = pending.filter(e => e.deadline < tKey).sort((a,b) => a.deadline.localeCompare(b.deadline));
  const upcoming = pending.filter(e => e.deadline >= tKey && e.deadline <= horizon).sort((a,b) => a.deadline.localeCompare(b.deadline));
  const count = overdue.length + upcoming.length;

  const projects = [...new Set(events.map(e => e.project_name))].sort();
  const colorOf = p => CAL_PALETTE[Math.max(0, projects.indexOf(p)) % CAL_PALETTE.length];

  function go(e) { setOpen(false); navigate('/esg-calendar'); }

  function Row({ e, label, labelColor }) {
    return (
      <button onClick={go} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-gray-50 transition-colors">
        <span className="w-2 h-8 rounded-full flex-shrink-0" style={{ background: colorOf(e.project_name) }} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-800 truncate">{e.title}</div>
          <div className="text-xs text-gray-400 truncate">{e.project_name}{e.sub_section_name ? ` · ${e.sub_section_name}` : ''}</div>
        </div>
        <span className={`text-xs font-bold flex-shrink-0 ${labelColor}`}>{label}</span>
      </button>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(v => !v)}
        className="relative p-2 rounded-lg hover:bg-white/10 transition-colors" aria-label="Reminders">
        <svg className="w-5 h-5 text-blue-100" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {count > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[#e63946] text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-[#1a3c5e]">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-xl border border-gray-100 z-50 w-[340px] max-h-[70vh] overflow-y-auto">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white">
            <p className="text-sm font-bold text-gray-800">Reminders</p>
            <span className="text-xs text-gray-400">{count} active</span>
          </div>

          {count === 0 && (
            <div className="px-4 py-8 text-center text-sm text-gray-400">No upcoming or overdue deadlines 🎉</div>
          )}

          {overdue.length > 0 && (
            <div>
              <p className="px-4 pt-3 pb-1 text-[11px] font-bold text-red-500 uppercase tracking-wider">Overdue ({overdue.length})</p>
              {overdue.map(e => <Row key={e.id} e={e} label={fmtShort(e.deadline)} labelColor="text-red-600" />)}
            </div>
          )}
          {upcoming.length > 0 && (
            <div>
              <p className="px-4 pt-3 pb-1 text-[11px] font-bold text-amber-600 uppercase tracking-wider">Next 14 days ({upcoming.length})</p>
              {upcoming.map(e => <Row key={e.id} e={e} label={fmtShort(e.deadline)} labelColor="text-amber-600" />)}
            </div>
          )}

          <button onClick={go} className="w-full px-4 py-3 border-t border-gray-100 text-sm font-semibold text-[#1a3c5e] hover:bg-gray-50 transition-colors sticky bottom-0 bg-white">
            Open ESG Calendar →
          </button>
        </div>
      )}
    </div>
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
        className={`flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
          isActive ? 'bg-white/15 text-white shadow-inner ring-1 ring-white/10' : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
        }`}
      >
        {label}
        <svg className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-gray-100 z-50 min-w-[200px] py-1.5 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-gray-100 mb-1">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">{label}</p>
          </div>
          {items.map(item => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm transition-colors ${
                location.pathname === item.path
                  ? 'bg-blue-50 text-[#1a3c5e] font-semibold'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-[#1a3c5e]'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${location.pathname === item.path ? 'bg-[#1a3c5e]' : 'bg-gray-300'}`} />
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const OWNER = 'rudy.choufani@skykapital.com';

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
        className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-xl hover:bg-white/10 transition-colors">
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#FFD700] to-[#e6b800] flex items-center justify-center shadow-sm ring-1 ring-white/20">
          <span className="text-[#1a3c5e] text-xs font-black">{initials}</span>
        </div>
        <div className="hidden sm:block text-right">
          <div className="text-white text-xs font-semibold leading-tight truncate max-w-[160px]">{user?.username}</div>
          <div className="text-blue-300/90 text-[10px] leading-tight">{roleLabel}</div>
        </div>
        <svg className={`hidden sm:block w-3.5 h-3.5 text-blue-200 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-xl border border-gray-100 z-50 min-w-[220px] py-1.5 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-gray-100 mb-1">
            <p className="text-sm font-bold text-gray-800 truncate">{user?.username}</p>
            <p className="text-xs text-gray-400">{roleLabel}</p>
          </div>
          <button onClick={() => go('/settings')}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#1a3c5e] transition-colors">
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Settings
          </button>
          {isOwner && (
            <button onClick={() => go('/user-access')}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#1a3c5e] transition-colors">
              <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              User Access
            </button>
          )}
          {isOwner && (
            <button onClick={() => go('/admin')}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#1a3c5e] transition-colors">
              <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              Admin panel
            </button>
          )}
          <div className="border-t border-gray-100 my-1" />
          <button onClick={() => { setOpen(false); onLogout(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors">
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

  function handleLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    onLogout();
    navigate('/login');
  }

  const navLink = (path, label) => (
    <Link
      to={path}
      className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
        location.pathname === path
          ? 'bg-white/15 text-white shadow-inner ring-1 ring-white/10'
          : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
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
    : user?.role === 'consultant' ? 'Consultant'
    : CONSULTANT_LABEL[user?.role] || 'Viewer';

  return (
    <nav className="bg-gradient-to-r from-[#15304c] via-[#1a3c5e] to-[#15304c] shadow-lg sticky top-0 z-40 border-b-2 border-[#FFD700]/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between py-3">
          {/* Logo + nav */}
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5 flex-shrink-0 group">
              <svg viewBox="0 0 100 100" className="w-8 h-8 flex-shrink-0" aria-hidden="true">
                <path d="M0.64 0.00 L1.91 0.00 L12.10 10.19 L19.75 15.29 L33.76 21.02 L43.95 22.93 L60.51 22.29 L75.16 17.83 L85.99 11.46 L98.09 0.00 L99.36 0.00 L100.00 1.91 L88.54 14.01 L84.08 21.02 L80.89 28.03 L78.34 36.31 L77.71 43.31 L77.07 43.95 L77.07 56.05 L78.98 66.24 L84.71 80.25 L89.81 87.90 L100.00 98.73 L98.09 100.00 L88.54 90.45 L83.44 86.62 L68.79 79.62 L56.69 77.07 L43.31 77.07 L31.21 79.62 L18.47 85.35 L8.28 92.99 L1.91 100.00 L0.00 99.36 L0.00 98.09 L9.55 88.54 L16.56 77.71 L20.38 68.15 L22.93 54.78 L22.29 40.13 L18.47 26.75 L12.74 15.92 L8.92 10.83 L0.00 1.91 L0.00 0.64 Z" fill="white" />
              </svg>
              <div>
                <div className="text-white font-bold text-base leading-tight tracking-tight">Skykapital</div>
                <div className="text-blue-300/90 text-[10px] leading-tight tracking-wide">E&amp;S Due Diligence Tracker</div>
              </div>
            </Link>

            <div className="hidden sm:block w-px h-8 bg-white/15" />

            <div className="hidden sm:flex items-center gap-1">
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
                  <ChatNavLink user={user} />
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
                  {user?.role === 'admin' && navLink('/construction', 'Construction Progress')}
                  <DropdownMenu
                    label="ESG Check-list"
                    items={[
                      { path: '/',             label: 'Check-list' },
                      { path: '/esg-calendar', label: 'ESG Calendar' },
                      { path: '/timeline',     label: 'Timeline' },
                      { path: '/monitoring',   label: 'Env. Monitoring' },
                    ]}
                  />
                  <DropdownMenu
                    label="External Grievances"
                    items={[
                      { path: '/grv/grievances',           label: 'Grievances Dashboard' },
                      { path: '/grv/settings',             label: 'Project Settings' },
                      { path: '/grv/resolving-solutions',  label: 'Resolving Solutions' },
                      { path: '/grv/submit',               label: 'Submit Grievance' },
                    ]}
                  />
                  {navLink('/map', 'Site Map')}
                </>
              )}
            </div>
          </div>

          {/* Reminders + Profile dropdown */}
          <div className="flex items-center gap-1.5">
            {['admin','viewer','esg_officer'].includes(user?.role) && <NotificationBell />}
            <ProfileMenu user={user} initials={initials} roleLabel={roleLabel} onLogout={handleLogout} />
          </div>
        </div>
      </div>
    </nav>
  );
}
