-- Multi-scope auditor accounts: one login can cover several projects and/or
-- several individual sections (previously limited to one of each).
--
-- Run this once in the Supabase SQL Editor. Until it is run the app keeps
-- working with the old one-project-per-auditor behaviour.
--
-- IMPORTANT on the carry-over below: the OLD columns meant project AND
-- sub_section -- i.e. "that one section of that project". The NEW arrays are
-- combined with OR. So a row that had BOTH values must carry over as the
-- SECTION ONLY; copying both would silently widen a section-restricted auditor
-- to the whole project. Safe to re-run.

ALTER TABLE users ADD COLUMN IF NOT EXISTS scope_project_ids     INT[] DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS scope_sub_section_ids INT[] DEFAULT '{}';

-- Case 1: a section was set -> that section only, no whole-project grant.
UPDATE users
   SET scope_sub_section_ids = ARRAY[scope_sub_section_id],
       scope_project_ids     = '{}'
 WHERE scope_sub_section_id IS NOT NULL
   AND COALESCE(scope_project_ids, '{}') = '{}'
   AND COALESCE(scope_sub_section_ids, '{}') <> ARRAY[scope_sub_section_id];

-- Case 2: only a project was set -> the whole project.
UPDATE users
   SET scope_project_ids = ARRAY[scope_project_id]
 WHERE scope_project_id IS NOT NULL
   AND scope_sub_section_id IS NULL
   AND COALESCE(scope_project_ids, '{}') = '{}';
