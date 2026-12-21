import { useEffect, useState } from 'react';
import api from './api';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import ResetPassword from './pages/ResetPassword';
import EsgChecklist from './pages/EsgChecklist';
import ConstructionProgress from './pages/ConstructionProgress';
import ExternalGrievances from './pages/grv/ExternalGrievances';
import SubmitGrievance from './pages/grv/SubmitGrievance';
import GrvSettings from './pages/grv/GrvSettings';
import ResolvingSolutions from './pages/grv/ResolvingSolutions';
import EnvMonitoring from './pages/EnvMonitoring';
import CorridorMonitoring from './pages/CorridorMonitoring';
import Settings from './pages/Settings';
import UserAccess from './pages/UserAccess';
import MapPage from './pages/MapPage';
import FieldCapture from './pages/FieldCapture';
import ChatPage from './pages/ChatPage';
import AdminPanel from './pages/AdminPanel';
import GlobalDashboard from './pages/GlobalDashboard';
import CalendarPage from './pages/CalendarPage';
import NavBar, { PilotBanner } from './components/NavBar';
import ErrorBoundary from './components/ErrorBoundary';
import { canSeeDashboard } from './owner';

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  // The cached profile paints the shell at once; the server then confirms the
  // session cookie is still valid and returns the account as it is now, so a
  // changed role or scope applies on the next visit. An ended session answers
  // 401 and the api module sends the browser to the login screen.
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api.get('/auth/me').then(({ data }) => {
      if (cancelled || !data?.username) return;
      const fresh = {
        username: data.username,
        role: data.role,
        scope_project_ids: data.scope_project_ids ?? [],
        scope_sub_section_ids: data.scope_sub_section_ids ?? [],
        scope_project_id: data.scope_project_id ?? null,
        scope_sub_section_id: data.scope_sub_section_id ?? null,
      };
      localStorage.setItem('user', JSON.stringify(fresh));
      setUser(prev => (JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh));
    }).catch(() => { /* 401 handled by the api module; other errors keep the cache */ });
    return () => { cancelled = true; };
  }, [signedIn]);

  function handleLogin(userData) { setUser(userData); }
  function handleLogout() { setUser(null); }

  // The "forgot password" link from the e-mail opens this page whether or not
  // someone is signed in on this browser.
  if (window.location.pathname === '/reset-password') return <ResetPassword />;

  if (!user) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<Login onLogin={handleLogin} />} />
        </Routes>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#fff9ec]">
        <NavBar user={user} onLogout={handleLogout} />
        <PilotBanner user={user} />
        <main>
          {/* One page throwing while it renders used to unmount the whole app. */}
          <ErrorBoundary>
          <Routes>
            {user.role?.startsWith('consultant_') ? (
              <>
                <Route path="/capture"  element={<FieldCapture user={user} />} />
                <Route path="/chat"     element={<ChatPage user={user} />} />
                <Route path="/settings" element={<Settings user={user} />} />
                <Route path="*"         element={<Navigate to="/capture" />} />
              </>
            ) : user.role === 'consultant' ? (
              <>
                <Route path="/map"      element={<MapPage user={user} />} />
                <Route path="/chat"     element={<ChatPage user={user} />} />
                <Route path="/settings" element={<Settings user={user} />} />
                <Route path="*"         element={<Navigate to="/map" />} />
              </>
            ) : user.role === 'construction' ? (
              <>
                <Route path="/construction" element={<ConstructionProgress />} />
                <Route path="/map"          element={<MapPage user={user} />} />
                <Route path="/chat"         element={<ChatPage user={user} />} />
                <Route path="/settings"     element={<Settings user={user} />} />
                <Route path="*"             element={<Navigate to="/construction" />} />
              </>
            ) : user.role === 'auditor' ? (
              <>
                <Route path="/grv/grievances" element={<ExternalGrievances user={user} />} />
                <Route path="/chat"           element={<ChatPage user={user} />} />
                <Route path="/settings"       element={<Settings user={user} />} />
                <Route path="*"               element={<Navigate to="/grv/grievances" />} />
              </>
            ) : user.role === 'esg_officer' ? (
              <>
                <Route path="/"         element={<EsgChecklist user={user} />} />
                <Route path="/calendar" element={<CalendarPage user={user} />} />
                <Route path="/chat"     element={<ChatPage user={user} />} />
                <Route path="/settings" element={<Settings user={user} />} />
                <Route path="*"         element={<Navigate to="/" />} />
              </>
            ) : user.role === 'esg_global' ? (
              /* The Global ESG Dashboard and nothing else. No chat either: this
                 is a reading account, and the API refuses it everywhere else,
                 so offering a menu item that 403s would only mislead. */
              <>
                <Route path="/esg-dashboard" element={<GlobalDashboard user={user} />} />
                <Route path="/settings"      element={<Settings user={user} />} />
                <Route path="*"              element={<Navigate to="/esg-dashboard" />} />
              </>
            ) : user.role === 'submitter' ? (
              <>
                <Route path="/grv/submit"     element={<SubmitGrievance />} />
                <Route path="/grv/grievances" element={<ExternalGrievances user={user} />} />
                <Route path="/chat"           element={<ChatPage user={user} />} />
                <Route path="/settings"       element={<Settings user={user} />} />
                <Route path="*"               element={<Navigate to="/grv/grievances" />} />
              </>
            ) : (
              <>
                {/* Home goes to Monitoring. The check-list page is kept only for
                    the ESG Officer accounts; admins can still open it by URL. */}
                <Route path="/"                element={<Navigate to="/monitoring" />} />
                <Route path="/esg-checklist"   element={<EsgChecklist user={user} />} />
                <Route path="/calendar"              element={<CalendarPage user={user} />} />
                <Route path="/monitoring"            element={<EnvMonitoring user={user} />} />
                <Route path="/corridor-monitoring"   element={<CorridorMonitoring />} />
                <Route path="/construction"         element={<ConstructionProgress />} />
                <Route path="/map"                  element={<MapPage user={user} />} />
                <Route path="/chat"                 element={<ChatPage user={user} />} />
                <Route path="/grv/grievances"  element={<ExternalGrievances user={user} />} />
                <Route path="/grv/submit"      element={<SubmitGrievance />} />
                <Route path="/grv/settings"          element={<GrvSettings user={user} />} />
                <Route path="/grv/resolving-solutions" element={<ResolvingSolutions user={user} />} />
                <Route path="/settings"              element={<Settings user={user} />} />
                <Route path="/user-access"           element={<UserAccess user={user} />} />
                <Route path="/admin"                 element={<AdminPanel user={user} />} />
                {/* The owner and the accounts granted it in owner.js. Anyone
                    else who types the URL is sent home rather than shown a page
                    the API will refuse them anyway. */}
                <Route path="/esg-dashboard"
                  element={canSeeDashboard(user) ? <GlobalDashboard user={user} /> : <Navigate to="/" />} />
                <Route path="/login"           element={<Navigate to="/" />} />
                <Route path="*"               element={<Navigate to="/" />} />
              </>
            )}
          </Routes>
          </ErrorBoundary>
        </main>
      </div>
    </BrowserRouter>
  );
}
