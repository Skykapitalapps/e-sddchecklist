-- ============================================================================
-- Lenders, IESCs and document metadata
--
-- Taken from the three real documents:
--   * LCCH1_SMR-04_Jun-Aug2026_V0.docx
--       Report number SMR-04 | Construction Phase, reporting period
--       Jun-Aug 2026, borrower FMW, contractor Hitech, EIGHT lenders,
--       applicable standards, and a revision block (Rev / prepared /
--       reviewed / approved).
--   * Pre_FC_ESAP_Tracker_SBS_Kebbi_Section2_07Sep2026.xlsx
--       FC target date + "tracker as of" date; items carry IFC PS, Topic,
--       FC Status, evidence reference, date evidence sent to lenders and a
--       related lender comment reference (G-5, G-22 ...).
--   * Sokoto Section 2 ESDD Request for Information.xlsx
--       Items are document REQUESTS: date requested, received Y/N, date
--       received, lead ESDD reviewer, task owner and where the file lives.
--
-- Purely additive: new columns and one new table. Nothing is dropped and no
-- existing value changes. Run the whole script with nothing selected.
-- ============================================================================

-- ------------------------------------------------- document-level metadata --
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS report_number  TEXT;   -- "SMR-04"
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS revision       TEXT;   -- "V0", "Rev1"
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS phase          TEXT;   -- Pre-FC / Post-FC / Construction ...
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS period_start   DATE;   -- reporting period covered
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS period_end     DATE;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS lenders        TEXT[] DEFAULT '{}';  -- usually several
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS iesc           TEXT;   -- independent E&S consultant
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS borrower       TEXT;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS contractor     TEXT;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS standards      TEXT;   -- IFC PS 2012, EP IV, WB EHS ...
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS fc_target_date DATE;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS as_of_date     DATE;   -- "tracker as of"
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS prepared_by    TEXT;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS reviewed_by    TEXT;
ALTER TABLE esg_registers ADD COLUMN IF NOT EXISTS approved_by    TEXT;

-- ------------------------------------------------------- item-level fields --
-- Shared by ESAP and RFI
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS ifc_ps  TEXT;    -- PS1 ... PS8
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS topic   TEXT;    -- "Grievance Mechanism", "Water Supply"
-- ESAP
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS finding            TEXT;  -- finding / potential risk
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS fc_status          TEXT;  -- Pre-FC / New Pre-FC / Retained (Post-FC)
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS due_date_text      TEXT;  -- the ESAP's own wording, kept verbatim
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS evidence_reference TEXT;
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS evidence_sent_date DATE;  -- date evidence sent to lenders
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS lender_comment_ref TEXT;  -- "G-5, G-22"
-- RFI
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS date_requested    DATE;
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS date_received     DATE;
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS reviewer          TEXT;  -- lead ESDD team reviewer
ALTER TABLE esg_checklist_items ADD COLUMN IF NOT EXISTS document_location TEXT;  -- folder / file path

CREATE INDEX IF NOT EXISTS idx_esg_items_ps ON esg_checklist_items(ifc_ps);

-- ------------------------------------------------------- lenders and IESCs --
-- A managed list so the same lender is spelled the same way everywhere and can
-- be filtered on ("show me every open item for EBID").
CREATE TABLE IF NOT EXISTS esg_parties (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL,          -- 'lender' | 'iesc'
  name       TEXT NOT NULL,
  notes      TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (kind, name)
);

-- The eight lenders named on the LCCH SMR cover page
INSERT INTO esg_parties (kind, name) VALUES
  ('lender', 'Deutsche Bank'),
  ('lender', 'ICIEC'),
  ('lender', 'FAB'),
  ('lender', 'AFREXIM'),
  ('lender', 'ADEX'),
  ('lender', 'EBID'),
  ('lender', 'Nexent Bank N.V.'),
  ('lender', 'Zenith Bank')
ON CONFLICT DO NOTHING;  -- no target: the unique index is per workspace since add-session-security.sql

-- SMR joins ESAP and ESDD RFI as a document type
INSERT INTO esg_categories (name, sort_order) VALUES ('SMR', 0)
ON CONFLICT DO NOTHING;  -- no target: the unique index is per workspace since add-session-security.sql

-- ---------------------------------------------------------------- check it --
SELECT 'registers' AS table, count(*) AS new_columns FROM information_schema.columns
 WHERE table_name = 'esg_registers'
   AND column_name IN ('report_number','revision','phase','period_start','period_end',
                       'lenders','iesc','borrower','contractor','standards',
                       'fc_target_date','as_of_date','prepared_by','reviewed_by','approved_by')
UNION ALL
SELECT 'items', count(*) FROM information_schema.columns
 WHERE table_name = 'esg_checklist_items'
   AND column_name IN ('ifc_ps','topic','finding','fc_status','due_date_text','evidence_reference',
                       'evidence_sent_date','lender_comment_ref','date_requested','date_received',
                       'reviewer','document_location')
UNION ALL
SELECT 'lenders seeded', count(*) FROM esg_parties WHERE kind = 'lender';
-- Expect: registers 15, items 12, lenders seeded 8
