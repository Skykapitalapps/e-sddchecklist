-- ---------------------------------------------------------------------------
-- Keep a copy of every grievance that is deleted.
--
-- WHY
-- Deleting a grievance was permanent. The route read the attached files, removed
-- the stored objects from the bucket, deleted the row, and let the child rows go
-- by foreign-key cascade. Nothing was written anywhere first, and there is no
-- audit log in this database, so a deleted grievance left no trace at all except
-- a hole in the reference numbering.
--
-- That is the wrong default for a lender-facing evidence base. A grievance is a
-- record of something a community reported; whether it was deleted because it
-- was a duplicate, a test row or a mistake, the fact that it existed is itself
-- part of the record.
--
-- HOW TO RUN THIS
-- Paste it into the Supabase SQL editor for this project and run it. The app
-- cannot create tables: it connects with the service-role key through PostgREST,
-- which executes no DDL. Until this table exists the delete route REFUSES to
-- delete anything -- deliberately, because a delete that skips the archive while
-- telling you the evidence is kept is worse than one that fails.
--
-- WHAT IT DOES NOT DO
-- It cannot bring back the grievances already deleted. Nothing in the database
-- holds them. The only remaining chance for those is the Supabase project's own
-- backup or point-in-time recovery, from the dashboard, and that is time-limited.
-- ---------------------------------------------------------------------------

create table if not exists grievances_deleted (
  archive_id      bigserial primary key,

  -- The id the grievance had. Not a foreign key: the row it pointed at is gone
  -- by the time this one is read, which is the entire point.
  grievance_id    bigint not null,

  -- A few columns lifted out of the snapshot so the archive can be searched and
  -- listed without unpacking JSON on every row. Text rather than typed, so a
  -- malformed value in the original can never make archiving fail -- refusing to
  -- archive means refusing to delete, and a bad date is not a good reason to
  -- block an administrator.
  reference_no    text,
  community_name  text,
  status          text,
  date_of_receipt text,
  project_id      bigint,
  sub_section_id  bigint,

  -- The whole row as it stood, every column, whatever the schema was that day.
  -- JSONB on purpose: a column added to `grievances` later is captured here
  -- without a second migration, and an archive that silently stopped recording
  -- new fields would be the same class of failure as having no archive.
  snapshot        jsonb not null,

  -- The attachments, as metadata. The objects themselves are LEFT in the bucket
  -- by the delete route -- they are the evidence -- so stored_path still
  -- resolves. The `files` rows do not survive, hence this copy.
  files           jsonb not null default '[]'::jsonb,

  deleted_at      timestamptz not null default now(),
  deleted_by      text,

  -- Same tenancy rule as every other table in this database.
  workspace_id    bigint
);

create index if not exists grievances_deleted_ref_idx on grievances_deleted (reference_no);
create index if not exists grievances_deleted_at_idx  on grievances_deleted (deleted_at desc);
create index if not exists grievances_deleted_ws_idx  on grievances_deleted (workspace_id);
create index if not exists grievances_deleted_gid_idx on grievances_deleted (grievance_id);

-- Row-level security on, with no policy. The app reaches this table with the
-- service-role key, which bypasses RLS; anon and authenticated clients get
-- nothing. A table of deleted evidence should not be readable by a browser.
alter table grievances_deleted enable row level security;

comment on table grievances_deleted is
  'Every grievance deleted through the app, with its full row as JSONB, its attachment metadata, and who deleted it. Written before the delete; the delete is refused if this write fails.';
