const supabase = require('./db');

// ---------------------------------------------------------------------------
// First-run bootstrap, and nothing else.
//
// WHAT THIS USED TO DO, AND WHY IT WAS WRONG
// This file held three real accounts -- the platform owner and two contractor
// logins -- each with its bcrypt hash written into the source, and it ran on
// EVERY serverless cold start. Two separate problems came out of that:
//
//   * The hashes were committed. Anyone with repository access could take them
//     away and crack them offline at leisure, the owner's admin account
//     included, and nothing on the server would ever notice the attempt.
//
//   * Deleting an account did not stick. The upsert re-inserted any row that
//     was missing, so revoking a contractor's access lasted only until the next
//     request woke a cold instance, and the account came back with its original
//     password. Access that comes back by itself is not revoked.
//
// WHAT IT DOES NOW
// Nothing at all, unless the users table is completely empty -- a database that
// has ever had a user in it is never touched. The first account is read from
// the environment, so no credential lives in the repository.
//
// NOTE ON THE OLD HASHES: removing them here does not remove them from git
// history. The commit that introduced them still carries them, so the three
// passwords they belong to have to be changed, not just deleted from this file.
// ---------------------------------------------------------------------------

async function seedIfNeeded() {
  // Fail soft throughout: seeding must never be able to stop the API serving.
  let count;
  try {
    const res = await supabase.from('users').select('id', { count: 'exact', head: true });
    if (res.error) return;
    count = res.count;
  } catch {
    return;
  }
  if (count > 0) return;

  const username = String(process.env.BOOTSTRAP_ADMIN_USERNAME || '').trim().toLowerCase();
  const password = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || '');
  if (!username || !password) {
    console.warn('seed: the users table is empty, but BOOTSTRAP_ADMIN_USERNAME and '
      + 'BOOTSTRAP_ADMIN_PASSWORD are not set, so no account was created. Set both, '
      + 'start once, sign in, change the password, then remove them again.');
    return;
  }
  if (password.length < 12) {
    console.warn('seed: BOOTSTRAP_ADMIN_PASSWORD is shorter than 12 characters; refusing to create the account.');
    return;
  }

  try {
    const bcrypt = require('bcryptjs');
    // Cost 12, not the 10 the old hashes used: this is the one account that can
    // create every other, and it is created once, so the extra time is free.
    const password_hash = await bcrypt.hash(password, 12);
    const { error } = await supabase.from('users').insert({ username, password_hash, role: 'admin' });
    if (error) console.error('seed: could not create the bootstrap administrator:', error.message);
    else console.warn('seed: created the bootstrap administrator ' + username
      + '. Sign in, change the password, then remove BOOTSTRAP_ADMIN_PASSWORD from the environment.');
  } catch (e) {
    console.error('seed: could not create the bootstrap administrator:', e.message);
  }
}

module.exports = { seedIfNeeded };
