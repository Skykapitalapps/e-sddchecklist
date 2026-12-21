-- =============================================================================
-- Two-step sign-in (MFA) and "forgot password".   Run once in the Supabase SQL Editor.
--
-- Safe to run more than once. Until it is run, sign-in works exactly as before
-- (password only) and the "Forgot password?" link answers that it is not
-- available yet.
--
-- After it:
--  - admin accounts (the owner included) are asked to set up an authenticator
--    app at their next sign-in; any other user can turn it on in Settings;
--  - "Forgot password?" e-mails a one-time link, once e-mail sending is set up
--    on Vercel (ALERT_FROM + SMTP_USER/SMTP_PASS or RESEND_API_KEY).
--
-- Reached only by the server's service-role key: RLS on with no policy, and
-- nothing granted to the anon or authenticated roles.
-- =============================================================================

-- One row per account that has set up (or is setting up) two-step sign-in.
CREATE TABLE IF NOT EXISTS public.user_mfa (
  username        text        PRIMARY KEY,
  secret          text        NOT NULL,           -- encrypted (AES-256-GCM) by the server
  enabled_at      timestamptz,                    -- null while the setup is not finished
  last_step       bigint,                         -- last code used: it cannot be used twice
  recovery_codes  text[]      NOT NULL DEFAULT '{}', -- SHA-256 of the unused backup codes
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_mfa ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_mfa FROM anon, authenticated;
GRANT ALL ON public.user_mfa TO service_role;

-- One row per "forgot password" link. Only a hash of the link is kept.
CREATE TABLE IF NOT EXISTS public.password_resets (
  token_hash      text        PRIMARY KEY,
  username        text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  used_at         timestamptz,
  requested_ip    text
);
CREATE INDEX IF NOT EXISTS password_resets_username_idx ON public.password_resets (username);
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.password_resets FROM anon, authenticated;
GRANT ALL ON public.password_resets TO service_role;

-- Old links are of no use after a day; keep the table small.
DELETE FROM public.password_resets WHERE expires_at < now() - interval '1 day';

-- If the OWNER ever loses both the phone and the backup codes, nobody can
-- reset it from the app (on purpose). Run this line, with the owner's e-mail,
-- then sign in with the password and set it up again:
--   DELETE FROM public.user_mfa WHERE username = 'owner@example.com';

-- Check: expect user_mfa_rls = true and password_resets_rls = true.
SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.user_mfa'::regclass)        AS user_mfa_rls,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.password_resets'::regclass) AS password_resets_rls;
