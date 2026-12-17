import axios from 'axios';

// The session lives in an HttpOnly cookie that the server sets at login: this
// code never sees the token, so a script injected into the page cannot steal
// it. The browser attaches the cookie to every /api call by itself.
//
// X-Requested-With is the anti-forgery header the server requires on every
// cookie-authenticated change (see requireAuth): a form or a script on another
// site cannot send it.
const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

// Tokens used to be kept in localStorage. Remove any left over from before.
try { localStorage.removeItem('token'); } catch { /* storage disabled */ }

api.interceptors.response.use(
  (r) => r,
  (err) => {
    // A 401 means the session has ended: drop the cached profile and go to the
    // login screen. Not for the login request itself -- a wrong password must
    // show its message, not reload the page.
    const url = err.config?.url || '';
    if (err.response?.status === 401 && !url.startsWith('/auth/login')) {
      try { localStorage.removeItem('user'); } catch { /* storage disabled */ }
      if (window.location.pathname !== '/login') window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
