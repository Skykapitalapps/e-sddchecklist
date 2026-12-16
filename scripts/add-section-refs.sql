-- ============================================================================
-- Références de doléances par section
--
-- Jusqu'ici le registre comptait GRV-001 à GRV-305 toutes sections confondues,
-- pendant que les formulaires papier portaient un numéro local par section --
-- le formulaire de clôture de GRV-183 dit « Grievance No: Three ». Deux
-- numérotations qui ne se parlent pas, et un rapprochement à faire à la main
-- chaque fois qu'un classeur arrive du terrain.
--
-- Ce script ajoute une seconde référence, par section, du type GRV-KEB2-016.
-- reference_no ne bouge pas : il est déjà sorti sur des registres transmis,
-- sur les noms de fichiers des formulaires classés et dans les archives.
-- L'une est l'identifiant permanent, l'autre est celle qu'on lit sur le terrain.
--
-- Purement additif. Deux colonnes, un index, et un remplissage de l'existant.
-- À exécuter d'un bloc dans l'éditeur SQL Supabase, rien de sélectionné.
-- ============================================================================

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
