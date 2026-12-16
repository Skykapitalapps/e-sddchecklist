-- ============================================================================
-- ESG Check-list v3 -- ESAP / RFI registers on ONE shared project registry
--
-- Run this whole script in the Supabase SQL Editor (no selection -- select
-- nothing so it runs top to bottom).
--
-- Two changes:
--   1. There is now a single list of projects and sub-sections for the whole
--      app. grv_projects / grv_sub_sections already hold the real list (272
--      grievances hang off them), so they ARE the master registry and the
--      duplicate esg_projects / esg_sub_sections tables are dropped.
--   2. An ESAP is a container, not a label: you create an ESAP (or an ESDD RFI
--      round) and the items live inside it, each with an owner and a deadline.
--
-- This rebuilds the check-list tables. They are empty today, and the guard
-- below refuses to run if that ever stops being true, so nothing can be lost.
-- Nothing here touches grievances, construction or the map.
-- ============================================================================

-- ------------------------------------------------------------------ guard --
DO $$
DECLARE n INT := 0;
BEGIN
  IF to_regclass('public.esg_checklist_items') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM esg_checklist_items' INTO n;
  END IF;
  IF n > 0 THEN
    RAISE EXCEPTION
      'Stopping: esg_checklist_items already holds % item(s) and this script rebuilds that table. Ask before running.', n;
  END IF;
END $$;

-- --------------------------------------------------------------- clean-up --
-- Foreign keys that point AT the tables being replaced: Postgres refuses to
-- drop a table while they exist, and that is what made the earlier version of
-- this script fail. Found by lookup rather than by name, so an unexpected
-- constraint name cannot block it again.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_class tgt ON tgt.oid = con.confrelid
     WHERE con.contype = 'f'
       AND rel.relname = 'files'
       AND tgt.relname IN ('esg_projects', 'esg_sub_sections', 'esg_checklist_items', 'esg_registers')
  LOOP
    EXECUTE format('ALTER TABLE files DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

DROP TABLE IF EXISTS esg_checklist_items CASCADE;
DROP TABLE IF EXISTS esg_registers       CASCADE;
DROP TABLE IF EXISTS esg_sub_sections    CASCADE;  -- duplicate of grv_sub_sections
DROP TABLE IF EXISTS esg_projects        CASCADE;  -- duplicate of grv_projects

-- ------------------------------------------------------- ESAPs / RFI rounds --
CREATE TABLE esg_registers (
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
CREATE TABLE esg_checklist_items (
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

CREATE INDEX idx_esg_items_register ON esg_checklist_items(register_id);
CREATE INDEX idx_esg_items_project  ON esg_checklist_items(project_id);
CREATE INDEX idx_esg_items_sub      ON esg_checklist_items(sub_section_id);
CREATE INDEX idx_esg_items_assigned ON esg_checklist_items(assigned_to);
CREATE INDEX idx_esg_items_deadline ON esg_checklist_items(deadline);
CREATE INDEX idx_esg_registers_proj ON esg_registers(project_id);

-- --------------------------------------------------------------- documents --
-- Evidence hangs off the shared registry now. The foreign keys are what let
-- the API read a file together with its project and item names in one query.
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_project_id INT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS esg_item_id    INT;
ALTER TABLE files ALTER COLUMN section_id DROP NOT NULL;

ALTER TABLE files ADD CONSTRAINT files_esg_project_fk
  FOREIGN KEY (esg_project_id) REFERENCES grv_projects(id) ON DELETE CASCADE;
ALTER TABLE files ADD CONSTRAINT files_esg_item_fk
  FOREIGN KEY (esg_item_id) REFERENCES esg_checklist_items(id) ON DELETE SET NULL;

-- Register types, editable in the app
INSERT INTO esg_categories (name, sort_order) VALUES
  ('ESAP', 1),
  ('ESDD RFI', 2),
  ('Management Plan / Policy', 3),
  ('ESIA / Study / Permit', 4),
  ('Other', 9)
ON CONFLICT DO NOTHING;  -- no target: the unique index is per workspace since add-session-security.sql

-- ---------------------------------------------------------------- check it --
-- Should list: register_id, project_id, sub_section_id, title, assigned_to,
-- deadline ... If register_id is missing, the script did not finish.
SELECT column_name
  FROM information_schema.columns
 WHERE table_name = 'esg_checklist_items'
 ORDER BY ordinal_position;
