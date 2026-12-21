// The one account that owns the platform. Kept in one place so the menu, the
// routes and any owner-only page can never disagree about who that is.
// The server has its own copy in server/workspace.js (OWNER / isOwner) -- the
// client check only hides things, it never grants anything.
// Copie d affichage seulement : le serveur tranche avec SA constante (variable
// OWNER_USERNAME). Si elle change la-bas sans changer ici, le bouton Enter et
// le bandeau de pilotage se trompent de compte.
export const OWNER = 'rudy.choufani@skykapital.com';

export const isOwner = user => user?.username === OWNER;

// Accounts granted the Global ESG Dashboard beside the owner. Mirrors
// DASHBOARD_GUESTS in server/workspace.js, which is the copy that actually
// decides -- this one only keeps the menu item and the route from offering a
// page the API would 404. Keep the two in step.
const DASHBOARD_GUESTS = new Set(['placide.dougah@skykapital.com']);

export const canSeeDashboard = user => isOwner(user)
  || user?.role === 'esg_global'
  || DASHBOARD_GUESTS.has(String(user?.username || '').toLowerCase());
