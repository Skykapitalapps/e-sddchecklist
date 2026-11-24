const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const token = header.slice(7);
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  req.user = payload;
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
const READ_ONLY = new Set(['auditor', 'esg_global']);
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

module.exports = { requireAuth, requireAdmin, denyAuditor, denyRoles, isReadOnly, READ_ONLY };
