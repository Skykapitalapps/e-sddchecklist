const supabase = require('./db');

const USERS = [
  { username: 'rudy.choufani@skykapital.com',  password_hash: '$2a$10$mcYxMyjOfltIciGHMXkF/OTeX3uGoABk2LVWTqCjd53BoAkBVq6qC', role: 'admin' },
  { username: 'joseph.mouzaya@hitech-company.com', password_hash: '$2a$10$c8KADt8u94hKbv3kaol/bOpeS/tTR525hPBtrZh2wgkT5Ivas.UGK', role: 'construction' },
  { username: 'raj.dubey@hitech-company.com',      password_hash: '$2a$10$PYqfpRe1x7ZlvzTJAPx/VOKT1DRvPA3h6OnQr1/0FI0lsYQZ8VtEe', role: 'construction' },
];

// Only the login accounts are seeded. The ESG check-list is built in the app
// itself (Projects -> Sub-sections -> Items), so nothing re-creates content
// here: a project deleted in the app must stay deleted across restarts.
async function seedIfNeeded() {
  // Insert seed users only if missing — never overwrite existing rows,
  // so password/role changes made via User Access are preserved across restarts.
  await supabase.from('users').upsert(USERS, { onConflict: 'username', ignoreDuplicates: true });
}

module.exports = { seedIfNeeded };
