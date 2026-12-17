-- =============================================================================
-- Security log + shared rate limits.        Run once in the Supabase SQL Editor.
--
-- Safe to run more than once. The app works before it is run (it falls back to
-- per-instance limits and skips logging); after it, login limits are counted
-- across every server instance and security events are recorded.
--
-- Both tables are reached only by the server's service-role key: RLS is on
-- with no policy, and the functions are not executable by the anon or
-- authenticated roles, so the public (publishable) key can neither read the
-- log nor touch the counters.
-- =============================================================================

-- 1. Shared rate limits --------------------------------------------------------
-- One row per hashed key (the API stores SHA-256 of "<limiter>:<ip or user>",
-- never the address itself). A fixed window: the count restarts once
-- window_end has passed.
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key        text        PRIMARY KEY,
  count      integer     NOT NULL DEFAULT 0,
  window_end timestamptz NOT NULL
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Count one hit and return the count in the current window. Atomic: two
-- servers counting the same key at once both see the right number.
CREATE OR REPLACE FUNCTION public.hit_rate_limit(p_key text, p_window_seconds integer)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.rate_limits AS r (key, count, window_end)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE
    SET count      = CASE WHEN r.window_end <= now() THEN 1 ELSE r.count + 1 END,
        window_end = CASE WHEN r.window_end <= now()
                          THEN now() + make_interval(secs => p_window_seconds)
                          ELSE r.window_end END
  RETURNING r.count INTO n;

  -- Now and then, drop windows that ended over an hour ago.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE window_end < now() - interval '1 hour';
  END IF;
  RETURN n;
END;
$$;

-- The count in the current window, without adding to it.
CREATE OR REPLACE FUNCTION public.peek_rate_limit(p_key text)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE((SELECT count FROM public.rate_limits
                    WHERE key = p_key AND window_end > now()), 0);
$$;

CREATE OR REPLACE FUNCTION public.reset_rate_limit(p_key text)
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM public.rate_limits WHERE key = p_key;
$$;

REVOKE ALL ON FUNCTION public.hit_rate_limit(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.peek_rate_limit(text)         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_rate_limit(text)        FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.peek_rate_limit(text)         TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_rate_limit(text)        TO service_role;

-- 2. Security log ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.security_events (
  id           bigserial   PRIMARY KEY,
  at           timestamptz NOT NULL DEFAULT now(),
  event        text        NOT NULL,
  username     text,        -- whose account the event is about
  actor        text,        -- who was signed in when it happened
  workspace_id integer,
  ip           text,
  user_agent   text,
  detail       jsonb
);
CREATE INDEX IF NOT EXISTS security_events_at_idx       ON public.security_events (at DESC);
CREATE INDEX IF NOT EXISTS security_events_username_idx ON public.security_events (username, at DESC);
CREATE INDEX IF NOT EXISTS security_events_event_idx    ON public.security_events (event, at DESC);
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rate_limits, public.security_events FROM anon, authenticated;

-- ---------------------------------------------------------------- check it --
SELECT
  (SELECT count(*) FROM pg_proc WHERE proname IN ('hit_rate_limit', 'peek_rate_limit', 'reset_rate_limit')) AS limit_functions, -- expect 3
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.rate_limits'::regclass)     AS rate_limits_rls,                   -- expect true
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.security_events'::regclass) AS security_events_rls;               -- expect true
