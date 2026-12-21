const jwt = require('jsonwebtoken');
const { loadAccount, tokenRevoked, claimsFor, tokenFromRequest } = require('./session');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Cross-site request forgery. A session cookie is attached by the browser on
// its own, so a page on another site could try to make a signed-in user's
// browser POST here. SameSite=Strict already stops the browser attaching the
// cookie to such a request; this is the second lock, for any browser or
// redirect path that gets around it:
//  - the request must carry X-Requested-With, a header that an HTML form or a
//    plain cross-site fetch cannot set without the CORS preflight we refuse;
//  - and when the browser names the page that sent it (Origin), that page must
//    be this same site.
// A bearer token is never attached automatically, so header-authenticated
// calls (the alert job, scripts) are not subject to it.
function forgedRequest(req) {
  if (SAFE_METHODS.has(req.method)) return false;
  if (req.get('x-requested-with') !== 'XMLHttpRequest') return true;
  const origin = req.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.get('host');
  } catch {
    return true; // "null" and other unparseable origins
  }
}

async function requireAuth(req, res, next) {
  const { token, via } = tokenFromRequest(req);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (via === 'cookie' && forgedRequest(req)) {
    return res.status(403).json({ error: 'Request refused: it did not come from this site.' });
  }
  let payload;
  try {
    // Pin the algorithm: the secret is symmetric, so nothing but HS256 is ever
    // a token this server issued.
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  // Session tokens carry no `typ`. Anything that does (a two-step sign-in
  // challenge) is not a session, even if it were ever signed with this key.
  if (!payload || typeof payload !== 'object' || payload.typ !== undefined) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // The token says who is calling; the account row says what they may do.
  // A deleted account, or a token older than the last password change, is
  // refused here, and a role, scope or workspace change applies at once
  // instead of when the token runs out.
  let account;
  try {
    account = await loadAccount(payload?.username);
  } catch (err) {
    console.error('requireAuth: account lookup failed:', err && err.message);
    return res.status(503).json({ error: 'Could not verify your session. Try again.' });
  }
  if (!account || tokenRevoked(payload, account)) {
    return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
  req.user = claimsFor(payload, account);

  // Resolve the workspace at the one place every authenticated request passes
  // through, so a route can never read tenant data without knowing which
  // client it is acting for. Required lazily to avoid a circular require.
  const { withWorkspace, scopedDb } = require('./workspace');
  return withWorkspace(req, res, () => {
    // req.db is the client every route should use: identical to the raw one,
    // except it cannot see or write another client's rows.
    req.db = scopedDb(req);
    next();
  });
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: admin only' });
  }
  next();
}

// Roles that are confined to one part of the app are shut out of every other
// module at the API, not just hidden in the menu -- otherwise a hand-crafted
// request reaches data the screen never shows.
const CONFINED = {
  auditor:     'Forbidden: auditor accounts are limited to their assigned project grievances.',
  esg_officer: 'Forbidden: ESG officer accounts are limited to the ESG check-list.',
  esg_global:  'Forbidden: ESG Global accounts are limited to the Global ESG Dashboard.',
};

// Roles that may read but never write. Checked where a route's own gate is an
// exclusion rather than an allow-list: those let any new role through by
// default, which is the wrong direction for a reporting account.
// 'viewer' belongs here: the role guide calls it "Read-only ... cannot change
// anything. For stakeholders who should look, not edit." It was missing, which
// is how a viewer could file a grievance and attach documents to one.
const READ_ONLY = new Set(['auditor', 'esg_global', 'viewer']);
const isReadOnly = req => READ_ONLY.has(req.user?.role);

function denyRoles(...roles) {
  return function (req, res, next) {
    if (roles.includes(req.user?.role)) {
      return res.status(403).json({ error: CONFINED[req.user.role] || 'Forbidden' });
    }
    next();
  };
}

// Auditor (lender) accounts are confined to the grievance module for the
// project they are scoped to. Everything else — other projects' due-diligence
// status, map geometry, documents, internal chat — is off limits.
const denyAuditor = denyRoles('auditor');

// ---------------------------------------------------------------------------
// What each role may reach, as an ALLOW-list.
//
// Every confined router used to gate by exclusion -- denyRoles('auditor',
// 'esg_officer', 'esg_global') and so on. An exclusion list answers "who is
// shut out", which means every role it does not name is let in, including any
// role added afterwards. Measured against the app's own role guide, 57
// role/module pairs reached a module the guide does not grant: the contractor's
// own 'construction' login and all five field-consultant roles could read the
// whole community grievance register, the scanned grievance and closing forms,
// the lender ESAP/RFI findings, the data room, the environmental results and
// the internal staff chat. For a grievance mechanism that is precisely the
// retaliation exposure it exists to prevent.
//
// This map answers the other question -- "what may this role reach" -- so a
// role with no entry reaches nothing. That is the direction that cannot be
// forgotten: adding a role to users.js now grants it nothing until it is named
// here, instead of granting it everything until someone remembers to exclude it.
//
// Module names are the route FILES, not the mount paths: server/routes/map.js
// is 'map' wherever it is mounted, and projects.js is 'projects' even though it
// is also mounted at /api/grv-projects.
// ---------------------------------------------------------------------------
const ROLE_MODULES = {
  admin: ['calendar', 'grievances', 'esg-activities', 'esg-checklist', 'files', 'sections',
    'deliverables', 'env-monitoring', 'corridor', 'construction', 'map', 'chat', 'projects',
    'users', 'admin', 'esg-dashboard'],
  // Read-across account: the same screens as an admin, without user or platform
  // administration. Writing is refused per route, not here.
  viewer: ['calendar', 'grievances', 'esg-activities', 'esg-checklist', 'files', 'sections',
    'deliverables', 'env-monitoring', 'corridor', 'construction', 'map', 'chat', 'projects'],
  // Files and logs a grievance, and nothing else.
  submitter: ['grievances', 'esg-activities', 'chat', 'projects'],
  // Lender account, further confined to its granted projects by scope.js.
  auditor: ['grievances', 'esg-activities', 'projects'],
  // The ESG check-list, and the assignable-user list it needs to fill a field.
  esg_officer: ['calendar', 'esg-checklist', 'chat', 'projects', 'users'],
  // One screen. The dashboard's own gate narrows this further.
  esg_global: ['esg-dashboard'],
  // The contractor: its own progress matrix and the site map. NOT the register
  // of grievances filed against it.
  construction: ['construction', 'map', 'chat', 'projects'],
  // Field accounts: GPS capture on the map.
  consultant: ['map', 'chat', 'projects'],
  consultant_env: ['map', 'chat', 'projects'],
  consultant_social: ['map', 'chat', 'projects'],
  consultant_heritage: ['map', 'chat', 'projects'],
  consultant_hs: ['map', 'chat', 'projects'],
};

// Mounted on a router straight after requireAuth, so req.user is populated.
function requireModule(mod) {
  return function (req, res, next) {
    const allowed = ROLE_MODULES[req.user?.role];
    if (!allowed || allowed.indexOf(mod) < 0) {
      return res.status(403).json({ error: CONFINED[req.user?.role] || 'Forbidden' });
    }
    next();
  };
}

module.exports = { requireAuth, requireAdmin, denyAuditor, denyRoles, isReadOnly, READ_ONLY, requireModule, ROLE_MODULES };
