-- Le flux E&S : ce que le tracker recoit d'une source de collecte
-- (l'ERP Skykapital, ou l'ERP propre d'un client comme Hitech).
-- Contrat : skykapital-es/1 -- docs/ES-FEED.md dans le depot de l'ERP Skykapital.
--
-- A executer une fois dans Supabase (SQL editor), comme les autres scripts de
-- ce dossier. Aucune donnee personnelle ne transite ni ne se range ici : des
-- comptes par chantier et par mois, c'est tout. Importation :
-- scripts/pull-es-feed.js.

-- Ou aller chercher les chiffres d'un espace de travail. Le jeton est un
-- secret : il reste dans cette table et ne sort par aucune route.
CREATE TABLE IF NOT EXISTS es_feed_sources (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL,          -- workspaces.id : l'espace client qui recoit
  label VARCHAR(120) NOT NULL,            -- ex. "ERP Skykapital - Demo Construction"
  base_url TEXT NOT NULL,                 -- ex. https://skykapital-erp.vercel.app
  token TEXT NOT NULL,                    -- emis cote source par scripts/es-feed-token.mjs
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_pulled_at TIMESTAMPTZ,
  last_status TEXT,                       -- "ok: 12 chantiers, 34 mois" ou le message d'erreur
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Les chantiers tels que la source les connait. headcount_now est l'effectif
-- actif compte par la source au moment de la lecture : un nombre, pas des
-- lignes. UNIQUE (workspace_id, code) : relire un flux met a jour, sans doublon.
CREATE TABLE IF NOT EXISTS es_feed_sites (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL,
  code VARCHAR(60) NOT NULL,
  name VARCHAR(200),
  project VARCHAR(120),
  section VARCHAR(120),                   -- null tant que la source n'a pas le champ
  state VARCHAR(120),
  segment VARCHAR(60),
  active BOOLEAN,
  headcount_now INTEGER,
  pulled_at TIMESTAMPTZ,
  UNIQUE (workspace_id, code)
);

-- Un chantier x un mois : la couverture (semaines approuvees / attendues) et
-- les totaux approuves. hse et hr sont des objets JSON de NOMBRES (ou null) ;
-- une valeur absente est absente, jamais 0 -- le tableau de bord affiche un
-- tiret. Les taux (derived) se recalculent a l'agregation.
CREATE TABLE IF NOT EXISTS es_feed_site_months (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL,
  site_code VARCHAR(60) NOT NULL,
  month VARCHAR(7) NOT NULL,              -- 'YYYY-MM' (mois du lundi de la semaine)
  weeks_expected INTEGER,
  weeks_approved_hse INTEGER,
  weeks_approved_hr INTEGER,
  hse JSONB,                              -- sortie summarise() de la source, null si rien d'approuve
  hr JSONB,                               -- {headcount, transfers_in, ...}, null si rien d'approuve
  pulled_at TIMESTAMPTZ,
  UNIQUE (workspace_id, site_code, month)
);

CREATE INDEX IF NOT EXISTS es_feed_site_months_ws_month
  ON es_feed_site_months (workspace_id, month);

-- Meme defense en profondeur que les autres tables : le serveur passe par la
-- cle service (qui ignore RLS) ; activer RLS sans aucune policy ferme la porte
-- PostgREST a la cle anon. Indispensable ici : es_feed_sources porte le jeton.
ALTER TABLE es_feed_sources     ENABLE ROW LEVEL SECURITY;
ALTER TABLE es_feed_sites       ENABLE ROW LEVEL SECURITY;
ALTER TABLE es_feed_site_months ENABLE ROW LEVEL SECURITY;

-- Et la meme ceinture-bretelles que add-account-lockout.sql : meme si RLS
-- sautait un jour, les cles publiques n'ont aucun droit sur ces tables.
REVOKE ALL ON es_feed_sources     FROM anon, authenticated;
REVOKE ALL ON es_feed_sites       FROM anon, authenticated;
REVOKE ALL ON es_feed_site_months FROM anon, authenticated;
