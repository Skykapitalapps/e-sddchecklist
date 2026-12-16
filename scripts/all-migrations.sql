-- ===== 1. add-section-refs.sql =====
-- ---------------------------------------------------------------- 1. codes --
-- Le code vit en base plutôt qu'en dur dans l'application : renommer une
-- section ou en ajouter une ne demande alors aucun déploiement.
ALTER TABLE grv_sub_sections ADD COLUMN IF NOT EXISTS code TEXT;

UPDATE grv_sub_sections SET code = v.code FROM (VALUES
  (1,  'LCCH1A'),
  (2,  'LCCH1B'),
  (3,  'LCCH1C'),
  (4,  'LCCH2'),
  (5,  'LCCH3A'),
  (8,  'LCCH3B'),
  -- 4A et 4B partagent une séquence : elles sont gérées ensemble sur le
  -- terrain, donc la référence ne les distingue pas. La fiche, elle, le dit.
  (11, 'LCCH4'),
  (12, 'LCCH4'),
  (7,  'LCCH5'),
  (6,  'SOK1'),
  (9,  'KEB2'),
  (15, 'SBS3'),     -- seule section SBS sans état dans son nom
  (17, 'OYO4')
) AS v(id, code) WHERE grv_sub_sections.id = v.id;

-- --------------------------------------------------------- 2. la référence --
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS section_ref TEXT;

-- --------------------------------------------- 3. remplissage de l'existant --
-- Numérotées dans l'ordre de création à l'intérieur de chaque code, pour que
-- la séquence suive la chronologie du registre. Trois chiffres : LCCH2 est
-- déjà à 102 dossiers.
WITH ranked AS (
  SELECT g.id,
         s.code,
         ROW_NUMBER() OVER (PARTITION BY g.workspace_id, s.code ORDER BY g.id) AS n
    FROM grievances g
    JOIN grv_sub_sections s ON s.id = g.sub_section_id
   WHERE s.code IS NOT NULL
)
UPDATE grievances g
   SET section_ref = 'GRV-' || r.code || '-' || LPAD(r.n::text, 3, '0')
  FROM ranked r
 WHERE g.id = r.id
   AND g.section_ref IS NULL;

-- ----------------------------------------------------------- 4. unicité ----
-- Par espace de travail : deux clients peuvent tenir chacun leur GRV-KEB2-001.
-- C'est aussi ce qui fait échouer proprement deux saisies simultanées, au lieu
-- de leur attribuer le même numéro en silence.
CREATE UNIQUE INDEX IF NOT EXISTS idx_grievances_section_ref
  ON grievances (workspace_id, section_ref)
  WHERE section_ref IS NOT NULL;

-- ------------------------------------------------------------- vérifier ----
-- Doit lister chaque code, son nombre de dossiers et la dernière référence
-- attribuée. Les deux lignes Section 4A / 4B doivent partager LCCH4 et se
-- suivre sans trou.
SELECT s.code,
       COUNT(g.id)            AS dossiers,
       MIN(g.section_ref)     AS premiere,
       MAX(g.section_ref)     AS derniere
  FROM grv_sub_sections s
  LEFT JOIN grievances g ON g.sub_section_id = s.id
 WHERE s.code IS NOT NULL
 GROUP BY s.code
 ORDER BY s.code;

-- ===== 2. add-env-baselines.sql =====
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_min        NUMERIC;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_avg        NUMERIC;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_max        NUMERIC;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_stations   INTEGER;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS limit_min           NUMERIC;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS limit_max           NUMERIC;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS limit_source        TEXT;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_confidence TEXT;
ALTER TABLE env_parameters ADD COLUMN IF NOT EXISTS baseline_note       TEXT;

UPDATE env_parameters p SET
  baseline_min        = v.bmin,
  baseline_avg        = v.bavg,
  baseline_max        = v.bmax,
  baseline_stations   = v.stations,
  limit_min           = v.lmin,
  limit_max           = v.lmax,
  limit_source        = v.lsrc,
  baseline_confidence = v.conf,
  baseline_note       = v.note
FROM (VALUES
  (1, 0, 1.23, 8, 22, NULL, 20, 'IFC/WHO (24 h)', 'Doubtful', 'Low values are realistic, but 14 of 22 stations read 0. That means below the detection limit, which isn''t given.'),
  (2, 0, 3.57, 8, 22, NULL, 75, 'Nigeria FMEnv (24 h)', 'Yes', 'Typical of rural areas away from traffic.'),
  (3, 220, 830, 1300, 22, NULL, 11400, 'Nigeria FMEnv (8 h)', 'Yes', 'Realistic in mg/m³. The tracker labels it µg/m³, which would be impossibly low.'),
  (4, 0, 0, 0, 22, NULL, NULL, NULL, 'No', '0 at all 22 stations: below the detection limit (not given), so there is no usable baseline.'),
  (7, 2, 5.88, 12, 22, NULL, 100, 'IFC/WHO (8 h)', 'Doubtful', 'Very low. Daytime ozone in open rural areas is usually several times higher.'),
  (10, 0.5, 0.82, 1, 22, NULL, 100, 'Nigeria FMEnv/NESREA', 'Yes', 'Low but realistic for rural air.'),
  (16, 0.02, 0.22, 0.7, 22, NULL, 0.25, 'Nigeria FMEnv', 'Doubtful', 'Villages read as high as the Lagos refinery area in the LCCH 2 ESIA (0.35–0.71 ppm). Likely a handheld sensor effect.'),
  (5, 260, 319.95, 380, 22, NULL, NULL, NULL, 'No', 'Outdoor air is about 420 ppm everywhere. Readings below that are impossible: the meter wasn''t calibrated.'),
  (8, 2, 6.61, 12, 22, NULL, 25, 'IFC/WHO (24 h)', 'No', 'Far too low for northern Nigeria in the dry, dusty season.'),
  (9, 5, 10.41, 17, 22, NULL, 50, 'IFC/WHO (24 h)', 'No', 'Far too low for northern Nigeria in the dry season. The Lagos and Ogun/Ondo ESIAs record up to about 100.'),
  (17, 50.4, 52.77, 54.4, 12, NULL, 55, 'IFC, residential (07:00–22:00)', 'Yes', 'Realistic for villages. Measured over 5 days.'),
  (18, 42, 43.67, 45.8, 12, NULL, 45, 'IFC, residential (22:00–07:00)', 'Yes', 'Realistic. The 5 days should be averaged logarithmically, not as a simple average.'),
  (19, 26.7, 30.36, 33, 17, NULL, NULL, NULL, 'Yes', 'Normal for shallow wells in a hot climate.'),
  (20, 4.5, 6.58, 8.3, 17, 6.5, 8.5, 'Nigeria NSDWQ', 'Yes', 'Acidic shallow groundwater is common in sandy areas.'),
  (21, 4, 4.86, 5.8, 17, NULL, NULL, NULL, 'Yes', 'Normal range.'),
  (22, 41, 105.44, 274, 17, NULL, 1000, 'Nigeria NSDWQ', 'Doubtful', 'Doesn''t match TDS: TDS is higher than EC at 7 points and far lower at 2 (it should be about 0.5–0.8 × EC).'),
  (23, 29.7, 84.57, 243, 17, NULL, 500, 'Nigeria NSDWQ', 'Doubtful', 'Doesn''t match EC, and the ions listed add up to about 3 times the TDS.'),
  (24, 1.2, 15.25, 65.5, 17, NULL, 5, 'Nigeria NSDWQ', 'Yes', 'Normal for open wells and lakes.'),
  (25, 11.53, 32.36, 71.24, 17, NULL, NULL, NULL, 'Doubtful', 'The ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (26, 13.21, 26.91, 44.45, 17, NULL, NULL, NULL, 'Doubtful', 'The ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (27, 63.44, 104.36, 153.72, 17, NULL, NULL, NULL, 'No', 'Reported at 88 mg/L where pH is 4.5, and bicarbonate can''t exist at that pH. The ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (28, 10.23, 33.19, 125.33, 17, NULL, 250, 'Nigeria NSDWQ', 'Doubtful', 'The ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (29, 23.08, 67.38, 161.86, 17, NULL, 50, 'Nigeria NSDWQ / WHO', 'Doubtful', 'High values are possible near latrines and farms, but the ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (30, 11.39, 33.05, 120.52, 17, NULL, 100, 'Nigeria NSDWQ', 'Doubtful', 'The ions listed add up to about 3 times the TDS at 16 of 17 points, which is impossible.'),
  (31, 12.12, 27.44, 64.35, 17, NULL, 1.5, 'WHO', 'No', 'Sewage-level ammonium at every point, lakes included: lab or unit error.'),
  (32, 2220, 229813, 721000, 17, NULL, NULL, NULL, 'Doubtful', 'High but possible for open wells. Unit unclear: the ESIAs mix per mL and per 100 mL.'),
  (33, 0, 9.18, 25, 17, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (34, 1.93, 7.89, 53.85, 17, NULL, 0.3, 'Nigeria NSDWQ', 'Doubtful', 'About 2 mg/L is common in Nigerian groundwater, but 54 mg/L in a lake is extreme.'),
  (35, 1.2, 1.43, 3.97, 17, NULL, 3, 'Nigeria NSDWQ', 'Doubtful', 'Exactly 1.22 at 6 points. Natural water is usually far below 1 mg/L.'),
  (36, 0.48, 1.36, 2.41, 17, NULL, 1, 'Nigeria NSDWQ', 'Doubtful', 'Exactly 1.17 at 6 points. Natural water is usually far below 1 mg/L.'),
  (37, 25.2, 26.66, 27.5, 12, NULL, NULL, NULL, 'Yes', 'Normal.'),
  (38, 5.1, 5.77, 6.8, 12, NULL, NULL, NULL, 'Yes', 'Acidic sandy soils, common in the area.'),
  (39, 10.8, 29.12, 84.3, 12, NULL, NULL, NULL, 'Yes', 'Low salinity, normal.'),
  (40, 1.2, 1.44, 1.6, 12, NULL, NULL, NULL, 'Yes', 'Normal for sandy soils.'),
  (41, 2.6, 2.7, 2.83, 12, NULL, NULL, NULL, 'Yes', 'Normal for mineral soils.'),
  (42, 39.16, 46.54, 57.14, 12, NULL, NULL, NULL, 'Yes', 'Consistent with the two densities.'),
  (43, 26.84, 56.48, 129.61, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (44, 51.23, 79.23, 90.22, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (45, 20.42, 52.9, 89.53, 12, NULL, NULL, NULL, 'Yes', 'Plausible for farmland.'),
  (46, 13.36, 36.48, 66.87, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (47, 83.99, 109.87, 162.37, 12, NULL, NULL, NULL, 'Doubtful', 'Bicarbonate is unlikely in soils this acidic (pH 5.1–6.8).'),
  (48, 18.15, 30.48, 47.74, 12, NULL, NULL, NULL, 'No', 'Carbonate can''t exist in acidic soil (pH 5.1–6.8). It only appears above about pH 8.3.'),
  (49, 19.23, 27.45, 48.13, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (50, 11.7, 34.83, 83.3, 12, NULL, NULL, NULL, 'Yes', 'High but possible near settlements and farms.'),
  (51, 0.54, 14.35, 24.52, 12, NULL, NULL, NULL, 'Doubtful', 'Iron in soil is normally tens of thousands of mg/kg: this is the part plants can take up, not the total.'),
  (52, 0.12, 0.5, 0.92, 12, NULL, 140, 'Dutch target value', 'Doubtful', 'Far below what soil contains in total: this is the part plants can take up, so it can''t be compared with the Dutch limit (a total).'),
  (53, 0.02, 0.09, 0.43, 12, NULL, 36, 'Dutch target value', 'Doubtful', 'Far below what soil contains in total: this is the part plants can take up, so it can''t be compared with the Dutch limit (a total).'),
  (54, 26.6, 28.16, 31, 12, NULL, NULL, NULL, 'Yes', 'Normal.'),
  (55, 5.2, 5.79, 6.6, 12, NULL, NULL, NULL, 'Yes', 'Acidic sandy soils, common in the area.'),
  (56, 12.4, 66.89, 268.2, 12, NULL, NULL, NULL, 'Yes', 'Low salinity, normal.'),
  (57, 1.3, 1.5, 1.6, 12, NULL, NULL, NULL, 'Yes', 'Normal for sandy soils.'),
  (58, 2.6, 2.69, 2.83, 12, NULL, NULL, NULL, 'Yes', 'Normal for mineral soils.'),
  (59, 38.46, 44.16, 54.06, 12, NULL, NULL, NULL, 'Yes', 'Consistent with the two densities.'),
  (60, 18.84, 43.03, 83.84, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (61, 60.1, 82.05, 90.5, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (62, 32.61, 57.01, 86.09, 12, NULL, NULL, NULL, 'Yes', 'Plausible for farmland.'),
  (63, 12.37, 37.44, 76.65, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (64, 93.14, 131.02, 190.1, 12, NULL, NULL, NULL, 'Doubtful', 'Bicarbonate is unlikely in soils this acidic (pH 5.1–6.8).'),
  (65, 25.51, 36.1, 63.23, 12, NULL, NULL, NULL, 'No', 'Carbonate can''t exist in acidic soil (pH 5.1–6.8). It only appears above about pH 8.3.'),
  (66, 10.15, 34.7, 87, 12, NULL, NULL, NULL, 'Yes', 'Plausible.'),
  (67, 12.17, 37.19, 96.2, 12, NULL, NULL, NULL, 'Yes', 'High but possible near settlements and farms.'),
  (68, 10.4, 17.72, 32.5, 12, NULL, NULL, NULL, 'Doubtful', 'Iron in soil is normally tens of thousands of mg/kg: this is the part plants can take up, not the total.'),
  (69, 0.092, 0.47, 0.83, 12, NULL, 140, 'Dutch target value', 'Doubtful', 'Far below what soil contains in total: this is the part plants can take up, so it can''t be compared with the Dutch limit (a total).'),
  (70, 0.02, 0.11, 0.3, 12, NULL, 36, 'Dutch target value', 'Doubtful', 'Far below what soil contains in total: this is the part plants can take up, so it can''t be compared with the Dutch limit (a total).')
) AS v(id, bmin, bavg, bmax, stations, lmin, lmax, lsrc, conf, note)
WHERE p.id = v.id;

-- ------------------------------------------------------------- vérifier ----
SELECT domain,
       COUNT(*)                                        AS parametres,
       COUNT(baseline_avg)                             AS avec_baseline,
       COUNT(*) FILTER (WHERE baseline_confidence = 'No')       AS baseline_douteuse,
       COUNT(*) FILTER (WHERE baseline_confidence = 'Doubtful') AS a_verifier
  FROM env_parameters
 GROUP BY domain
 ORDER BY domain;

-- ===== 3. add-env-campaign-date.sql =====
ALTER TABLE env_samples ADD COLUMN IF NOT EXISTS campaign_date DATE;

-- Les campagnes déjà saisies au format date gardent leur date.
UPDATE env_samples
   SET campaign_date = period::date
 WHERE campaign_date IS NULL
   AND period ~ '^\d{4}-\d{2}-\d{2}$';

CREATE INDEX IF NOT EXISTS idx_env_samples_campaign_date
  ON env_samples (campaign_date);

-- ------------------------------------------------------------- vérifier ----
-- La baseline doit rester sans date ; toute campagne de suivi doit en avoir une.
SELECT period,
       COUNT(*)                                    AS prelevements,
       COUNT(campaign_date)                        AS avec_date,
       MIN(campaign_date)                          AS premiere
  FROM env_samples
 GROUP BY period
 ORDER BY period;

