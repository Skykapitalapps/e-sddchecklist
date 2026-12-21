# Security notes for contributors

The short version of what the code relies on. If a change has to break one of
these, talk about it in the pull request first.

## Run the tests

```
npm test
```

They need no database and no network (`test/helpers/harness.js` replaces
Supabase with an in-memory copy). GitHub runs them, plus `npm audit` and a
client build, on every pull request (`.github/workflows/ci.yml`). CodeQL code
scanning runs too, and its results are under the repository's Security tab.

## Front end

- **No inline script.** The page policy (CSP in `vercel.json`) runs only script
  files served by this site. `<script>…</script>` in an HTML page, `onclick="…"`
  attributes, `eval` and scripts from a CDN are refused **in production only**.
  Put code in a `.js` file next to the page. `test/frontend-policy.test.js`
  fails if one slips in.
- **Libraries come from npm, not from a CDN.** MapLibre is copied out of
  `node_modules` by `client/scripts/copy-vendor.js`. Tailwind is compiled at
  build time (`client/tailwind.config.js`). Write class names out in full,
  because `bg-${tone}` is never generated.
- **The session is an HttpOnly cookie.** The browser code never sees the token.
  Don't put tokens in `localStorage`, and don't send `Authorization` headers
  from the browser. `client/src/api.js` adds the anti-forgery header
  `X-Requested-With` that the server requires on every change, so always call
  the API through it.
- **Raw HTML (`innerHTML`, `setHTML`, `dangerouslySetInnerHTML`) escapes every
  value** with an `esc()` helper, or builds the DOM with `textContent` instead.
  The reviewed places are listed in `test/frontend-policy.test.js`. A new one
  needs the same care and a line there.

## Server

- **Every route that reads or writes client data uses `req.db`**, never the raw
  `supabase` client. `req.db` is limited to the caller's workspace. Ids that
  come from the browser (project, section, register…) are checked with
  `ownsRow` / `foreignRef` before they are stored.
- **Access comes from the account row, not from the token.** `requireAuth`
  re-reads the role, scope and workspace on every request.
- **Errors never reach the caller.** Log the detail with `console.error` and
  answer with a generic message.
- **Security events** (sign-ins, failures, account changes) go through
  `logEvent` in `server/audit.js`. Never log a password, token or hash.
- **Login and password-change limits** are counted in the database
  (`sharedLimiter`). They work per server instance until
  `scripts/add-security-log-and-limits.sql` has been run.
- **Account lockout** (`server/lockout.js`): 5 wrong passwords lock an
  account for 15 min, then 1 h, then 24 h (the owner's own account: 15 min
  at most). The owner and the account holder are e-mailed (at most once an
  hour per account), and the owner unlocks in Admin panel > Locked accounts.
  The sign-in answer never waits for e-mail, and a made-up address is
  refused at the same attempt as a real one, so neither timing nor wording
  tells which addresses have accounts. Needs `scripts/add-account-lockout.sql`;
  before it, a 15-minute pause per username applies.
- **Two-step sign-in** (`server/mfa.js`): an authenticator-app code after the
  password. Required for admin accounts (asked at the next sign-in), optional
  for everyone else (Settings). The right password alone gives only a
  10-minute challenge, signed with its own key, never a session; wrong codes
  count toward the same lock as wrong passwords, and the count is not cleared
  until the code is right. Secrets are encrypted (AES-256-GCM, key from
  `MFA_ENCRYPTION_KEY`, else derived from `JWT_SECRET`: changing that key
  makes existing setups unreadable, and those users must be reset). 10
  one-time backup codes, stored hashed. The owner resets a user's setup in
  User Access; the owner's own can only be reset in SQL (see
  `scripts/add-mfa-and-password-reset.sql`).
- **Forgot password** (`server/passwordReset.js`): a one-time link, 30
  minutes, only its hash stored, the token after `#` so it is never sent to a
  server. Same answer, given before any lookup, for every address; 3 links per
  address per hour. Using it signs out every session and ends a lock, but
  two-step sign-in still applies. Links are built from `FRONTEND_URL`, never
  from the request's Host. Needs e-mail on Vercel (`ALERT_FROM` + SMTP or
  Resend) and the SQL script; before both, the page says it is not available.

## Secrets

- `.env` is never committed. On Vercel the secrets are environment variables.
- Never paste a key or password into a chat, an issue or a commit. If one leaks,
  rotate it first and clean up after.
- **This repository is public.** Anything committed, including in the history,
  can be read by anyone.

## Reporting a problem

Tell the project owner directly rather than opening a public issue.
