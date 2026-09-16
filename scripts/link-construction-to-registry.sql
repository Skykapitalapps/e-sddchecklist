-- ============================================================================
-- Construction Progress -> the shared project registry
--
-- Construction stored its projects and sections as free text, with variants
-- that do not match anything else in the app ('SECTION 3' vs 'Section 3',
-- 'KEB-2A' used as both a section and a sub-section). This links every row to
-- the same projects and sub-sections the check-list, grievances and lender
-- access use, and tidies the section labels.
--
-- Checked first: no row is a duplicate of another (the two spellings cover
-- different reporting periods), so nothing is merged and no figure changes.
--
-- Run the whole script in the Supabase SQL Editor with nothing selected.
-- ============================================================================

ALTER TABLE construction_progress ADD COLUMN IF NOT EXISTS project_id     INT;
ALTER TABLE construction_progress ADD COLUMN IF NOT EXISTS sub_section_id INT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cp_project_fk') THEN
    ALTER TABLE construction_progress ADD CONSTRAINT cp_project_fk
      FOREIGN KEY (project_id) REFERENCES grv_projects(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cp_sub_section_fk') THEN
    ALTER TABLE construction_progress ADD CONSTRAINT cp_sub_section_fk
      FOREIGN KEY (sub_section_id) REFERENCES grv_sub_sections(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cp_project ON construction_progress(project_id);
CREATE INDEX IF NOT EXISTS idx_cp_sub     ON construction_progress(sub_section_id);

-- ------------------------------------------------------------- project link --
UPDATE construction_progress cp
   SET project_id = p.id
  FROM grv_projects p
 WHERE p.name = CASE upper(trim(cp.project))
                  WHEN 'LCCH' THEN 'LCCH'
                  WHEN 'SBS'  THEN 'Sokoto Badagry'
                END;

-- --------------------------------------------------------- sub-section link --
-- Matched inside the row's own project, so a code can never pick up a
-- same-named section from somewhere else.
UPDATE construction_progress cp
   SET sub_section_id = s.id
  FROM grv_sub_sections s
 WHERE s.project_id = cp.project_id
   AND s.name = CASE upper(trim(cp.sub_section))
                  WHEN '1A'     THEN 'Section 1a'
                  WHEN '1B'     THEN 'Section 1b'
                  WHEN '1C'     THEN 'Section 1c'
                  WHEN '2'      THEN 'Section 2'
                  WHEN '3A'     THEN 'Section 3a'
                  WHEN '3B'     THEN 'Section 3b'
                  WHEN '4A'     THEN 'Section 4A'
                  WHEN '4B'     THEN 'Section 4B'
                  WHEN 'SOK-1A' THEN 'Sokoto Section 1A'
                  WHEN 'SOK-1B' THEN 'Sokoto Section 1B'
                  WHEN 'KEB-2A' THEN 'Kebbi Section 2A'
                  WHEN 'KEB-2B' THEN 'Kebbi Section 2B'
                END;

-- ------------------------------------------------- tidy the section labels --
-- Collapses 'Section 3' / 'SECTION 3' and gives the SBS rows a real section
-- name instead of repeating the sub-section code.
UPDATE construction_progress
   SET section = CASE upper(trim(sub_section))
                   WHEN '1A'     THEN 'SECTION 1'
                   WHEN '1B'     THEN 'SECTION 1'
                   WHEN '1C'     THEN 'SECTION 1'
                   WHEN '2'      THEN 'SECTION 2'
                   WHEN '3A'     THEN 'SECTION 3'
                   WHEN '3B'     THEN 'SECTION 3'
                   WHEN '4A'     THEN 'SECTION 4'
                   WHEN '4B'     THEN 'SECTION 4'
                   WHEN 'SOK-1A' THEN 'SOKOTO SECTION 1'
                   WHEN 'SOK-1B' THEN 'SOKOTO SECTION 1'
                   WHEN 'KEB-2A' THEN 'KEBBI SECTION 2'
                   WHEN 'KEB-2B' THEN 'KEBBI SECTION 2'
                   ELSE upper(trim(section))
                 END;

-- ---------------------------------------------------------------- check it --
-- Every row should be linked. Any row listed below did NOT match and needs a
-- look; an empty result means the migration is complete.
SELECT project, section, sub_section, count(*) AS unlinked_rows
  FROM construction_progress
 WHERE project_id IS NULL OR sub_section_id IS NULL
 GROUP BY project, section, sub_section
 ORDER BY 1, 2, 3;
