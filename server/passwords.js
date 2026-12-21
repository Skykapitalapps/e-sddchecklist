// The rule every new password must pass, wherever it is set: Settings, the
// owner's User Access page, or a "forgot password" link.
//
// At least 10 characters (existing shorter ones still sign in and are asked
// for nothing until they are next changed), and not the account's own address.
const MIN_PASSWORD = 10;

function passwordProblem(password, username) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 1024) {
    return `Password must be ${MIN_PASSWORD} to 1024 characters.`;
  }
  if (username && password.trim().toLowerCase() === String(username).toLowerCase()) {
    return 'Password must not be the account name.';
  }
  return null;
}

module.exports = { MIN_PASSWORD, passwordProblem };
