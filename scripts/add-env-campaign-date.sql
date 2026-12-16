-- ============================================================================
-- Date de campagne sur les prélèvements environnementaux
--
-- env_samples n'avait pas de date de terrain : seulement `period`, une
-- étiquette texte, et `created_at`, qui est la date d'import du tableur. Le
-- dashboard tentait donc de lire l'étiquette comme une date et n'acceptait
-- que le format AAAA-MM-JJ. Une campagne saisie « Q1 2027 » se retrouvait
-- sans date, donc hors de la fenêtre que compte l'indicateur de dépassement :
-- des mesures saisies pour rien.
--
-- Les mesures se font par trimestre. L'écran enregistre l'étiquette lisible
-- (« Q1 2027 ») et la date de fin de trimestre, et le dashboard lit la date.
--
-- Purement additif. La baseline ESIA reste sans date : c'est l'état des lieux
-- avant travaux, pas une campagne de suivi, et lui donner une date la ferait
-- compter comme de la performance de chantier.
-- ============================================================================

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
