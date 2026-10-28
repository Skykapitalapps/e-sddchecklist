-- ============================================================================
-- ESAP revisions
--
-- An ESAP is not written once. The IESC or the lender reissues it: items are
-- added, renumbered, merged, dropped. Until now the only way to record that
-- was to create a second document by hand, which lost both the progress
-- already made and any trace of what had changed.
--
-- These columns let a document say "I replace Rev1", and let each item say
-- "I am the continuation of that item in Rev1" -- which is what makes the
-- carried-over progress and the Rev1 -> Rev2 comparison possible.
--
-- Purely additive: new columns only. Nothing is dropped, no existing value
-- changes, and the check-list keeps working exactly as before until someone
-- actually creates a revision. Run the whole script with nothing selected.
-- ============================================================================

-- ------------------------------------------------------ document revisions --
-- The document this one replaces. NULL = a first issue.
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS supersedes_id INT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'esg_registers_supersedes_fk'
  ) THEN
    ALTER TABLE esg_registers
      ADD CONSTRAINT esg_registers_supersedes_fk
      FOREIGN KEY (supersedes_id) REFERENCES esg_registers(id) ON DELETE SET NULL;
  END IF;
END $$;

-- A superseded document stays fully readable -- that is the point, an auditor
-- must be able to open Rev1 -- but it is closed to editing.
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS archived    BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_esg_registers_supersedes ON esg_registers(supersedes_id);

-- ---------------------------------------------------------- item lineage --
-- The item in the previous revision that this one continues. This is what
-- carries the status, the owner and the evidence across a reissue.
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS carried_from_id INT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'esg_items_carried_from_fk'
  ) THEN
    ALTER TABLE esg_checklist_items
      ADD CONSTRAINT esg_items_carried_from_fk
      FOREIGN KEY (carried_from_id) REFERENCES esg_checklist_items(id) ON DELETE SET NULL;
  END IF;
END $$;

-- What happened to this item at the revision that created it:
--   'new'      -- it did not exist in the previous revision
--   'carried'  -- unchanged, progress brought forward
--   'changed'  -- same item, but the wording was revised
-- NULL on everything that predates revisions, which is correct: those items
-- were not created by one.
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS revision_change TEXT;

CREATE INDEX IF NOT EXISTS idx_esg_items_carried_from ON esg_checklist_items(carried_from_id);

-- ---------------------------------------------------------------- check it --
-- Should list supersedes_id, archived, archived_at for the documents and
-- carried_from_id, revision_change for the items.
SELECT table_name, column_name
  FROM information_schema.columns
 WHERE (table_name = 'esg_registers'
        AND column_name IN ('supersedes_id', 'archived', 'archived_at'))
    OR (table_name = 'esg_checklist_items'
        AND column_name IN ('carried_from_id', 'revision_change'))
 ORDER BY table_name, column_name;
