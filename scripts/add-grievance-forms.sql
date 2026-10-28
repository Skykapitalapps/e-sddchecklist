-- ============================================================================
-- Grievance forms
--
-- Every grievance has two signed papers behind it: the form filled in when the
-- complaint is received, and the form signed when it is resolved. Until now
-- they lived in people's inboxes, so a lender asking "show me the closure form
-- for GRV-118" had nowhere to look.
--
-- These two columns let the existing files table hold them: which grievance a
-- file belongs to, and which of the two forms it is. Check-list evidence keeps
-- using esg_project_id / esg_item_id and is unaffected -- both new columns are
-- simply NULL on those rows.
--
-- Purely additive: two columns and an index. Nothing is dropped and no
-- existing value changes. Run the whole script with nothing selected.
-- ============================================================================

ALTER TABLE files ADD COLUMN IF NOT EXISTS grievance_id INT;

-- 'grievance_form' = the intake form, 'closing_form' = the resolution form.
-- NULL on check-list evidence.
ALTER TABLE files ADD COLUMN IF NOT EXISTS doc_type TEXT;

CREATE INDEX IF NOT EXISTS idx_files_grievance ON files(grievance_id);

-- Deleting a grievance takes its forms' rows with it. The objects in storage
-- are removed by the API before the row goes, so nothing is orphaned.
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_grievance_fk;
ALTER TABLE files
  ADD CONSTRAINT files_grievance_fk
  FOREIGN KEY (grievance_id) REFERENCES grievances(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------- check it --
-- Should list grievance_id and doc_type.
SELECT column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'files'
   AND column_name IN ('grievance_id', 'doc_type')
 ORDER BY column_name;
