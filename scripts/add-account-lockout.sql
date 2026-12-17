-- =============================================================================
-- Account lockout after failed sign-ins.     Run once in the Supabase SQL Editor.
--
-- Safe to run more than once. Until it is run the app keeps its earlier
-- protection (a 15-minute pause per username); after it, an account that gets
-- 5 wrong passwords is locked, for longer each time:
--   1st lock 15 minutes, 2nd 1 hour, 3rd and after 24 hours.
-- A lock level fades after a day without a new lock. The owner sees locked
-- accounts in Admin panel > Locked accounts, and can unlock them there.
--
-- Reached only by the server's service-role key: RLS on with no policy, and
-- the function is not executable by the anon or authenticated roles.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.account_locks (
  username        text        PRIMARY KEY,
  failures        integer     NOT NULL DEFAULT 0,   -- in the current window
  first_failed_at timestamptz,                      -- start of that window
  last_failed_at  timestamptz,
  last_ip         text,
  lock_level      integer     NOT NULL DEFAULT 0,   -- how many locks in a row
  locked_at       timestamptz,
  locked_until    timestamptz,
  notified_at     timestamptz                       -- last alert e-mail
);
ALTER TABLE public.account_locks ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS account_locks_locked_until_idx ON public.account_locks (locked_until);

-- Record one failed sign-in for an existing account, and lock it when the
-- threshold is reached. Atomic (the row is locked while it is read and
-- written), so failures arriving at once on several servers all count.
--   p_lock_minutes: the lock length for each level, e.g. '{15,60,1440}'.
-- Returns whether this failure locked the account, until when, and whether
-- an alert should go out (at most one per account per hour).
CREATE OR REPLACE FUNCTION public.register_login_failure(
  p_username       text,
  p_ip             text,
  p_threshold      integer,
  p_window_seconds integer,
  p_lock_minutes   integer[]
)
RETURNS TABLE (failures integer, lock_level integer, locked_until timestamptz,
               just_locked boolean, notify boolean)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  r       public.account_locks%ROWTYPE;
  t       timestamptz := now();
  locked  boolean := false;
  alert   boolean := false;
  levels  integer := GREATEST(COALESCE(array_length(p_lock_minutes, 1), 0), 1);
BEGIN
  INSERT INTO public.account_locks (username) VALUES (p_username)
  ON CONFLICT (username) DO NOTHING;
  SELECT * INTO r FROM public.account_locks a WHERE a.username = p_username FOR UPDATE;

  -- A day without a new lock: start the ladder again.
  IF r.locked_at IS NOT NULL AND r.locked_at < t - interval '24 hours' THEN
    r.lock_level := 0;
  END IF;
  -- Failures count inside one window; an old window starts over.
  IF r.first_failed_at IS NULL OR r.first_failed_at < t - make_interval(secs => p_window_seconds) THEN
    r.failures := 0;
    r.first_failed_at := t;
  END IF;

  r.failures := r.failures + 1;
  r.last_failed_at := t;
  r.last_ip := left(COALESCE(p_ip, ''), 64);

  IF r.failures >= p_threshold THEN
    r.lock_level := LEAST(r.lock_level + 1, levels);
    r.locked_until := t + make_interval(mins => COALESCE(p_lock_minutes[r.lock_level], 15));
    r.locked_at := t;
    r.failures := 0;
    r.first_failed_at := NULL;
    locked := true;
    IF r.notified_at IS NULL OR r.notified_at < t - interval '1 hour' THEN
      alert := true;
      r.notified_at := t;
    END IF;
  END IF;

  UPDATE public.account_locks a
     SET failures = r.failures, first_failed_at = r.first_failed_at,
         last_failed_at = r.last_failed_at, last_ip = r.last_ip,
         lock_level = r.lock_level, locked_at = r.locked_at,
         locked_until = r.locked_until, notified_at = r.notified_at
   WHERE a.username = p_username;

  RETURN QUERY SELECT r.failures, r.lock_level, r.locked_until, locked, alert;
END;
$$;

REVOKE ALL ON FUNCTION public.register_login_failure(text, text, integer, integer, integer[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.register_login_failure(text, text, integer, integer, integer[]) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_login_failure(text, text, integer, integer, integer[]) TO service_role;
REVOKE ALL ON public.account_locks FROM anon, authenticated;

-- Check: expect lockout_function = 1 and account_locks_rls = true.
SELECT
  (SELECT count(*) FROM pg_proc WHERE proname = 'register_login_failure')        AS lockout_function,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.account_locks'::regclass) AS account_locks_rls;
