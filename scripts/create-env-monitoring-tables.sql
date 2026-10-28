-- Environmental Monitoring: indicator readings per station and period
-- (Air Quality, Noise, Groundwater, Top Soil, Bottom Soil — more domains can be added later)

-- The list of measured parameters per domain, with their compliance limit.
-- New parameters can be added over time as the monitoring template evolves.
CREATE TABLE IF NOT EXISTS env_parameters (
  id SERIAL PRIMARY KEY,
  domain       VARCHAR(40) NOT NULL,   -- air_quality | noise | groundwater | top_soil | bottom_soil
  name         VARCHAR(150) NOT NULL,  -- e.g. "PM2.5 (µg/m³)"
  unit         VARCHAR(40),
  limit_value  NUMERIC,                -- IFC/NESREA limit; NULL = no limit defined
  sort_order   INTEGER DEFAULT 0,
  workspace_id INTEGER,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- One sampling event: a station measured during a period.
CREATE TABLE IF NOT EXISTS env_samples (
  id SERIAL PRIMARY KEY,
  domain         VARCHAR(40) NOT NULL,
  period         VARCHAR(60) NOT NULL,  -- "ESIA Baseline", "Q1 2026", ...
  project_id     INTEGER REFERENCES grv_projects(id),
  sub_section_id INTEGER REFERENCES grv_sub_sections(id),
  station        VARCHAR(200) NOT NULL,
  latitude       NUMERIC,
  longitude      NUMERIC,
  zone_type      VARCHAR(100),          -- noise
  texture        VARCHAR(100),          -- soils
  machines       VARCHAR(300),          -- air quality
  created_by     VARCHAR(200),
  workspace_id   INTEGER,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

-- The measured values of a sample, one row per parameter.
CREATE TABLE IF NOT EXISTS env_values (
  id SERIAL PRIMARY KEY,
  sample_id    INTEGER NOT NULL REFERENCES env_samples(id) ON DELETE CASCADE,
  parameter_id INTEGER NOT NULL REFERENCES env_parameters(id) ON DELETE CASCADE,
  value        NUMERIC,                -- numeric reading
  value_text   VARCHAR(120)            -- non-numeric readings, e.g. "5.12× 103"
);

CREATE INDEX IF NOT EXISTS idx_env_samples_domain  ON env_samples(domain);
CREATE INDEX IF NOT EXISTS idx_env_samples_project ON env_samples(project_id);
CREATE INDEX IF NOT EXISTS idx_env_values_sample   ON env_values(sample_id);
CREATE INDEX IF NOT EXISTS idx_env_params_domain   ON env_parameters(domain);

-- Same defense-in-depth as the other tables (server uses the service role key)
ALTER TABLE env_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE env_samples    ENABLE ROW LEVEL SECURITY;
ALTER TABLE env_values     ENABLE ROW LEVEL SECURITY;
