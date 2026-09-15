-- ============================================================================
-- ESG Check-list v2:  Projects -> Sub-sections -> Items
--
-- Items carry a category (ESAP, ESDD RFI, ...), a deadline, an assignee and a
-- status, so the check-list can be tracked as real actions rather than a flat
-- list of documents.
--
-- Run once in the Supabase SQL Editor. Purely additive and safe to re-run:
-- it creates new tables and does not touch existing data.
-- ============================================================================

CREATE TABLE IF NOT EXISTS esg_projects (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  sort_order  INT DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS esg_sub_sections (
  id         SERIAL PRIMARY KEY,
  project_id INT NOT NULL REFERENCES esg_projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Editable in the app (ESG Check-list -> Manage -> Categories)
CREATE TABLE IF NOT EXISTS esg_categories (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS esg_checklist_items (
  id             SERIAL PRIMARY KEY,
  project_id     INT NOT NULL REFERENCES esg_projects(id) ON DELETE CASCADE,
  -- NULL = the item belongs to the whole project rather than one sub-section
  sub_section_id INT REFERENCES esg_sub_sections(id) ON DELETE SET NULL,
  category       TEXT,
  reference      TEXT,
  title          TEXT NOT NULL,
  description    TEXT,
  status         TEXT NOT NULL DEFAULT 'not_started',
  priority       TEXT NOT NULL DEFAULT 'medium',
  deadline       DATE,
  assigned_to    TEXT,
  comments       TEXT,
  completed_at   TIMESTAMPTZ,
  created_by     TEXT,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_esg_items_project  ON esg_checklist_items(project_id);
CREATE INDEX IF NOT EXISTS idx_esg_items_sub      ON esg_checklist_items(sub_section_id);
CREATE INDEX IF NOT EXISTS idx_esg_items_deadline ON esg_checklist_items(deadline);

-- Document attachments hang off the new structure. The old section_id column
-- stays (unused) but must allow NULL now that files point at a project instead.
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_project_id INT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_item_id    INT;
ALTER TABLE files ALTER COLUMN section_id DROP NOT NULL;

-- The foreign keys are what let the API read a file together with its project
-- and item names in one query, so they are required, not decorative.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'files_esg_project_fk') THEN
    ALTER TABLE files ADD CONSTRAINT files_esg_project_fk
      FOREIGN KEY (esg_project_id) REFERENCES esg_projects(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'files_esg_item_fk') THEN
    ALTER TABLE files ADD CONSTRAINT files_esg_item_fk
      FOREIGN KEY (esg_item_id) REFERENCES esg_checklist_items(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Starting categories -- add, rename or remove them in the app afterwards
INSERT INTO esg_categories (name, sort_order) VALUES
  ('ESAP', 1),
  ('ESDD RFI', 2),
  ('Management Plan / Policy', 3),
  ('ESIA / Study / Permit', 4),
  ('Other', 9)
ON CONFLICT (name) DO NOTHING;
