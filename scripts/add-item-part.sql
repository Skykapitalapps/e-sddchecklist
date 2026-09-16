-- ============================================================================
-- One document, several parts.
--
-- The Sokoto Section 2 RFI arrived as one workbook with two sheets — a master
-- list and a post-site-visit list. They are one document, not two, so items
-- now record which part of the document they came from and the app shows them
-- as tabs inside a single entry.
--
-- One new column. Nothing is dropped and no existing value changes.
-- ============================================================================

ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS part TEXT;

CREATE INDEX IF NOT EXISTS idx_esg_items_part ON esg_checklist_items(part);

SELECT column_name FROM information_schema.columns
 WHERE table_name = 'esg_checklist_items' AND column_name = 'part';
-- Expect one row: "part"
