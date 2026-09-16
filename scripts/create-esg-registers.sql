-- ============================================================================
-- ESG Check-list v3 -- ESAP / RFI registers on ONE shared project registry
--
-- Supersedes scripts/create-esg-checklist.sql.
--
-- Two changes:
--   1. There is now a single list of projects and sub-sections for the whole
--      app. grv_projects / grv_sub_sections already hold the real list (272
--      grievances hang off them), so they ARE the master registry and the
--      duplicate esg_projects / esg_sub_sections tables are dropped.
--   2. An ESAP is a container, not a label: you create an ESAP (or an ESDD RFI
--      round) and the items live inside it, each with an owner and a deadline.
--
-- Safe: every table dropped below is empty. Run once in the Supabase SQL Editor.
-- ============================================================================

-- ---------------------------------------------------------------- clean-up --
-- Empty duplicates of the project list, created before the registry was unified
DROP TABLE IF EXISTS esg_checklist_items;   -- 0 rows, recreated below
DROP TABLE IF EXISTS esg_sub_sections;      -- 0 rows, replaced by grv_sub_sections
DROP TABLE IF EXISTS esg_projects;          -- 0 rows, replaced by grv_projects

-- ------------------------------------------------------- ESAPs / RFI rounds --
CREATE TABLE IF NOT EXISTS esg_registers (
  id             SERIAL PRIMARY KEY,
  project_id     INT NOT NULL REFERENCES grv_projects(id) ON DELETE CASCADE,
  -- NULL = covers the whole project rather than one sub-section
  sub_section_id INT REFERENCES grv_sub_sections(id) ON DELETE SET NULL,
  type           TEXT NOT NULL DEFAULT 'ESAP',   -- matches esg_categories.name
  name           TEXT NOT NULL,                  -- "ESAP 2026 - EBID"
  reference      TEXT,                           -- "ESAP-2026-01"
  source         TEXT,                           -- lender / consultant who issued it
  issued_date    DATE,
  due_date       DATE,                           -- overall deadline, if there is one
  description    TEXT,
  status         TEXT NOT NULL DEFAULT 'active', -- active / closed
  created_by     TEXT,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------------- items --
CREATE TABLE IF NOT EXISTS esg_checklist_items (
  id             SERIAL PRIMARY KEY,
  -- NULL = a loose item not attached to any ESAP ("Unfiled")
  register_id    INT REFERENCES esg_registers(id) ON DELETE CASCADE,
  project_id     INT NOT NULL REFERENCES grv_projects(id) ON DELETE CASCADE,
  sub_section_id INT REFERENCES grv_sub_sections(id) ON DELETE SET NULL,
  category       TEXT,
  reference      TEXT,                           -- "ESAP-03", "RFI-12"
  title          TEXT NOT NULL,
  description    TEXT,
  status         TEXT NOT NULL DEFAULT 'not_started',
  priority       TEXT NOT NULL DEFAULT 'medium',
  deadline       DATE,
  assigned_to    TEXT,                           -- username, or any typed name
  comments       TEXT,
  completed_at   TIMESTAMPTZ,
  created_by     TEXT,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_esg_items_register ON esg_checklist_items(register_id);
CREATE INDEX IF NOT EXISTS idx_esg_items_project  ON esg_checklist_items(project_id);
CREATE INDEX IF NOT EXISTS idx_esg_items_sub      ON esg_checklist_items(sub_section_id);
CREATE INDEX IF NOT EXISTS idx_esg_items_assigned ON esg_checklist_items(assigned_to);
CREATE INDEX IF NOT EXISTS idx_esg_items_deadline ON esg_checklist_items(deadline);
CREATE INDEX IF NOT EXISTS idx_esg_registers_proj ON esg_registers(project_id);

-- --------------------------------------------------------------- documents --
-- Evidence hangs off the shared registry now, not the deleted esg_projects.
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_project_id INT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_item_id    INT;
ALTER TABLE files ALTER COLUMN section_id DROP NOT NULL;

DO $$
BEGIN
  -- Point the file foreign keys at the master registry. They are what let the
  -- API read a file together with its project and item names in one query.
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'files_esg_project_fk') THEN
    ALTER TABLE files DROP CONSTRAINT files_esg_project_fk;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'files_esg_item_fk') THEN
    ALTER TABLE files DROP CONSTRAINT files_esg_item_fk;
  END IF;

  ALTER TABLE files ADD CONSTRAINT files_esg_project_fk
    FOREIGN KEY (esg_project_id) REFERENCES grv_projects(id) ON DELETE CASCADE;
  ALTER TABLE files ADD CONSTRAINT files_esg_item_fk
    FOREIGN KEY (esg_item_id) REFERENCES esg_checklist_items(id) ON DELETE SET NULL;
END $$;

-- Register types, editable in Settings
INSERT INTO esg_categories (name, sort_order) VALUES
  ('ESAP', 1),
  ('ESDD RFI', 2),
  ('Management Plan / Policy', 3),
  ('ESIA / Study / Permit', 4),
  ('Other', 9)
ON CONFLICT (name) DO NOTHING;
