-- ---------------------------------------------------------------------------
-- Security hardening: run once in the Supabase SQL Editor.
--
-- The application code works before and after this script; each step turns on
-- a protection the code is already waiting for. It is safe to run twice.
--
--   1. users.tokens_valid_after  -- a password change or reset signs out every
--                                   earlier session (server/session.js)
--   2. accounts with no workspace -- filed under the only workspace, while there
--                                   is only one (server/workspace.js refuses them
--                                   once there are several)
--   3. esg_activities             -- created with a workspace_id, so the
--                                   engagement log is per client
--   4. per-client uniqueness      -- category and lender/IESC names are unique
--                                   within a workspace, not across all of them
--   5. storage size limit         -- the Data-room bucket refuses files over
--                                   25 MB at upload time
-- ---------------------------------------------------------------------------

-- 1. Session revocation -------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS tokens_valid_after TIMESTAMPTZ;

-- 2. Accounts without a workspace ----------------------------------------------
-- Only when there is exactly one workspace: with several, which client an
-- account belongs to is the operator's decision (Admin panel), not a guess.
UPDATE users SET workspace_id = (SELECT MIN(id) FROM workspaces)
 WHERE workspace_id IS NULL AND (SELECT count(*) FROM workspaces) = 1;

-- 3. The community engagement log, per client -----------------------------------
CREATE TABLE IF NOT EXISTS public.esg_activities (
  id              bigserial primary key,
  activity_date   date        not null,
  project_id      bigint      references public.grv_projects(id)      on delete set null,
  sub_section_id  bigint      references public.grv_sub_sections(id)  on delete set null,
  community_name  text,
  title           text        not null,
  description     text,
  participants    integer,
  conducted_by    text,
  category        text        check (category in (
                    'consultation', 'awareness', 'training', 'donation',
                    'disclosure', 'grievance_outreach', 'other')),
  created_by      text,
  workspace_id    int,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz
);
-- If the table was created earlier without the column:
ALTER TABLE public.esg_activities ADD COLUMN IF NOT EXISTS workspace_id INT;
UPDATE public.esg_activities a SET workspace_id = p.workspace_id
  FROM grv_projects p WHERE a.workspace_id IS NULL AND a.project_id = p.id;
UPDATE public.esg_activities SET workspace_id = (SELECT MIN(id) FROM workspaces)
 WHERE workspace_id IS NULL;
CREATE INDEX IF NOT EXISTS esg_activities_date_idx    ON public.esg_activities (activity_date desc);
CREATE INDEX IF NOT EXISTS esg_activities_project_idx ON public.esg_activities (project_id);
CREATE INDEX IF NOT EXISTS esg_activities_ws_idx      ON public.esg_activities (workspace_id);
ALTER TABLE public.esg_activities ENABLE ROW LEVEL SECURITY;

-- 4. Names unique per workspace -------------------------------------------------
-- esg_categories was unique on (name) and esg_parties on (kind, name) across
-- every client: a 409 told one client which names another used, one client
-- could take a name from all the others, and a new workspace's default types
-- could not be created at all. Drop whichever unique constraint or index holds
-- exactly those columns, then add the same rule within a workspace.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT t.relname AS tbl, con.conname
      FROM pg_constraint con JOIN pg_class t ON t.oid = con.conrelid
     WHERE con.contype = 'u' AND (
           (t.relname = 'esg_categories' AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = ANY(con.conkey)) = ARRAY['name'])
        OR (t.relname = 'esg_parties' AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = ANY(con.conkey)) = ARRAY['kind','name']))
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;

  FOR r IN
    SELECT i.relname AS idx
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
     WHERE x.indisunique AND NOT x.indisprimary
       AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = x.indexrelid)
       AND (
           (t.relname = 'esg_categories' AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = ANY(x.indkey::int2[])) = ARRAY['name'])
        OR (t.relname = 'esg_parties' AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = ANY(x.indkey::int2[])) = ARRAY['kind','name']))
  LOOP
    EXECUTE format('DROP INDEX %I', r.idx);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS esg_categories_ws_name_key ON esg_categories (workspace_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS esg_parties_ws_kind_name_key ON esg_parties (workspace_id, kind, name);

-- 5. Upload size limit ----------------------------------------------------------
-- A signed upload URL cannot carry a size cap, so the bucket setting is what
-- stops an oversized file at upload time (the API also checks at confirm).
UPDATE storage.buckets SET file_size_limit = 26214400  -- 25 MB
 WHERE id = 'Data-room';

-- ---------------------------------------------------------------- check it --
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'tokens_valid_after')       AS session_revocation_ready,
  (SELECT count(*) FROM users WHERE workspace_id IS NULL)                     AS users_without_workspace,
  (SELECT count(*) FROM information_schema.columns
    WHERE table_name = 'esg_activities' AND column_name = 'workspace_id')    AS activities_scoped,
  (SELECT file_size_limit FROM storage.buckets WHERE id = 'Data-room')        AS bucket_size_limit;
