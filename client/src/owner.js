// The one account that owns the platform. Kept in one place so the menu, the
// routes and any owner-only page can never disagree about who that is.
// The server has its own copy in server/workspace.js (OWNER / isOwner) -- the
// client check only hides things, it never grants anything.
export const OWNER = 'rudy.choufani@skykapital.com';

export const isOwner = user => user?.username === OWNER;
