-- ============================================================================
-- Workspaces: one deployment, many clients
--
-- The app was built for one borrower on one highway. The same machinery --
-- grievances under a GRM, an ESAP/RFI/SMR check-list, deadlines per person,
-- lender scoping -- is what every IFC PS borrower needs, whatever the sector.
-- A workspace is one client in one sector: its own projects, grievances,
-- check-list, users and branding, inside the same deployment.
--
-- This script only puts the structure in place and files everything that
-- exists today under the first workspace. Nothing is deleted, nothing moves,
-- and the app keeps behaving exactly as it does now.
--
-- Run the whole script with nothing selected.
-- ============================================================================

-- ------------------------------------------------------------ workspaces --
CREATE TABLE IF NOT EXISTS workspaces (
  id             SERIAL PRIMARY KEY,
  name           TEXT NOT NULL,                       -- "Hitech - LCCH & SBS"
  slug           TEXT UNIQUE NOT NULL,                -- "hitech"
  sector         TEXT,                                -- highway / mining / power ...
  client_name    TEXT,                                -- shown on forms and exports
  primary_color  TEXT NOT NULL DEFAULT '#1a3c5e',
  logo_url       TEXT,
  -- Which tabs this client sees. A mining client has no use for a highway
  -- field-capture screen, and an early-stage borrower has no progress to show.
  modules        TEXT[] NOT NULL DEFAULT
                 ARRAY['grievances','checklist','progress','calendar','map','chat','capture'],
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);

-- The client that exists today. Guarded so re-running changes nothing.
INSERT INTO workspaces (name, slug, sector, client_name)
SELECT 'Hitech - LCCH & SBS', 'hitech', 'highway', 'Hitech Construction Company Limited'
WHERE NOT EXISTS (SELECT 1 FROM workspaces);

-- -------------------------------------------------------- sector templates --
-- What "progress" means depends on the sector: a highway is earthworks and
-- pavement, a mine is overburden and processing. The components live here so a
-- new sector is configuration rather than code.
CREATE TABLE IF NOT EXISTS sector_templates (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  sector      TEXT NOT NULL,
  description TEXT,
  created_by  TEXT,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sector_components (
  id             SERIAL PRIMARY KEY,
  template_id    INT NOT NULL REFERENCES sector_templates(id) ON DELETE CASCADE,
  sort_order     INT NOT NULL DEFAULT 0,
  name           TEXT NOT NULL,
  key_activities TEXT
);
CREATE INDEX IF NOT EXISTS idx_sector_components_template ON sector_components(template_id);

-- The highway template, taken from the ten components already in use.
INSERT INTO sector_templates (name, sector, description, created_by)
SELECT 'Highway construction', 'highway',
       'Road corridor works as reported monthly by the contractor.', 'system'
WHERE NOT EXISTS (SELECT 1 FROM sector_templates WHERE sector = 'highway');

INSERT INTO sector_components (template_id, sort_order, name, key_activities)
SELECT t.id, c.ord, c.name, c.act
  FROM sector_templates t
  JOIN (VALUES
    (1,  'Earthworks',                              'Fill placement, shaping, grading, compaction'),
    (2,  'Pavement Formation',                      'Stone base placement and trimming'),
    (3,  'Ground and pavement layer stabilization', 'Treatment/improvement of subgrade and designated layers'),
    (4,  'Stormwater drainage works',               'Installation of stormwater conveyance and associated drainage elements'),
    (5,  'Rigid pavement works',                    'CRCP - continuously reinforced concrete pavement - preparation and placement'),
    (6,  'Structural and slope support works',      'Retaining wall construction at required locations; road edge and finishing works'),
    (7,  'Kerb installation',                       'Supply and installation of kerb units along road edges and medians'),
    (8,  'Road safety works',                       'NJB - New Jersey barrier installation'),
    (9,  'Pedestrian works',                        'Walkway construction'),
    (10, 'Solar Panels',                            'Solar panel installation, mounting structures and grid connection')
  ) AS c(ord, name, act) ON TRUE
 WHERE t.sector = 'highway'
   AND NOT EXISTS (SELECT 1 FROM sector_components sc WHERE sc.template_id = t.id);

-- Point the first workspace at it.
UPDATE workspaces SET sector = 'highway' WHERE sector IS NULL;

-- ------------------------------------------- workspace_id on the tenant data --
-- Nullable on purpose: every existing row is filed under the first workspace
-- just below, and the API treats a missing workspace as the first one, so
-- nothing breaks between running this and deploying the code.
ALTER TABLE users                 ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE grv_projects          ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE grv_sub_sections      ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE grievances            ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE construction_progress ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE esg_registers         ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE esg_checklist_items   ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE esg_categories        ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE esg_parties           ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE esg_calendar          ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE files                 ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE map_features          ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE feature_comments      ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE sections              ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE deliverables          ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE campaigns             ADD COLUMN IF NOT EXISTS workspace_id INT;
ALTER TABLE messages              ADD COLUMN IF NOT EXISTS workspace_id INT;

-- Everything that exists today belongs to the first workspace.
UPDATE users                 SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE grv_projects          SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE grv_sub_sections      SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE grievances            SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE construction_progress SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE esg_registers         SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE esg_checklist_items   SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE esg_categories        SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE esg_parties           SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE esg_calendar          SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE files                 SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE map_features          SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE feature_comments      SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE sections              SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE deliverables          SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE campaigns             SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;
UPDATE messages              SET workspace_id = (SELECT MIN(id) FROM workspaces) WHERE workspace_id IS NULL;

-- The filter every read goes through, so it has to be indexed.
CREATE INDEX IF NOT EXISTS idx_users_ws        ON users(workspace_id);
CREATE INDEX IF NOT EXISTS idx_grv_projects_ws ON grv_projects(workspace_id);
CREATE INDEX IF NOT EXISTS idx_grv_subs_ws     ON grv_sub_sections(workspace_id);
CREATE INDEX IF NOT EXISTS idx_grievances_ws   ON grievances(workspace_id);
CREATE INDEX IF NOT EXISTS idx_construction_ws ON construction_progress(workspace_id);
CREATE INDEX IF NOT EXISTS idx_registers_ws    ON esg_registers(workspace_id);
CREATE INDEX IF NOT EXISTS idx_items_ws        ON esg_checklist_items(workspace_id);
CREATE INDEX IF NOT EXISTS idx_files_ws        ON files(workspace_id);
CREATE INDEX IF NOT EXISTS idx_map_features_ws ON map_features(workspace_id);
CREATE INDEX IF NOT EXISTS idx_messages_ws     ON messages(workspace_id);

-- ---------------------------------------------------------------- check it --
-- Expect: one workspace, one template with 10 components, and every table
-- below reporting 0 rows left unassigned.
SELECT (SELECT count(*) FROM workspaces)                      AS workspaces,
       (SELECT count(*) FROM sector_templates)                AS templates,
       (SELECT count(*) FROM sector_components)               AS components,
       (SELECT count(*) FROM grievances WHERE workspace_id IS NULL)            AS grievances_unassigned,
       (SELECT count(*) FROM construction_progress WHERE workspace_id IS NULL) AS construction_unassigned,
       (SELECT count(*) FROM esg_checklist_items WHERE workspace_id IS NULL)   AS items_unassigned,
       (SELECT count(*) FROM users WHERE workspace_id IS NULL)                 AS users_unassigned;
