// ---------------------------------------------------------------------------
// Data for the Global ESG Dashboard.
//
// The dashboard is a static page under /esg-dashboard that reads a global
// `SK_DATA` object. Everything it ships with is invented sample data; this
// route replaces the one dataset this app actually owns -- community
// grievances -- with the real register, in the shape the dashboard's own
// calculations expect (see client/public/esg-dash/README.md).
//
// Owner-only while the dashboard is being built, and read-only: it never
// writes anything.
// ---------------------------------------------------------------------------
const express = require('express');
const { requireAuth } = require('../auth');
const { canSeeDashboard, workspaceSlug } = require('../workspace');
const { LEVEL_VALUES, toCanonicalLevel } = require('../config/escalationLevels');
const { toCanonical, NATURE_GROUPS } = require('../config/grievanceNatures');
const HITECH = require('../config/hitechSites');
const OHS = require('../config/ohsOctober2026');
const OHS_NOV = require('../config/ohsNovember2026');
const WG = require('../config/workerGrievances');
const HR = require('../config/hrMonthly');
const ROADREG = require('../config/roadRegister');
const HSE = require('../config/hseMonthly');
const YARD = require('../config/yardPlaces');

const { geometryProblem } = require('../geometry');
const router = express.Router();

router.use(requireAuth);
// The owner, the ESG Global accounts this dashboard exists for, and any account
// named in DASHBOARD_GUESTS. 404 rather than 403 for everyone else, as before: a
// role that is not meant to know this screen exists should not be told that it
// does.
router.use((req, res, next) => {
  if (!canSeeDashboard(req)) {
    return res.status(404).json({ error: 'Not found' });
  }
  next();
});

// Tout ce que cette route sert au-dela des reclamations -- effectifs, HSE,
// OHS, registre routier -- vient encore de fichiers transcrits a la main
// depuis les rapports de Hitech (config/*), qui ignorent les espaces. Ces
// chiffres n appartiennent qu a l espace hitech : pilote ailleurs
// (Infiouest...), la reponse est 204 et la page montre "rien de branche",
// plutot que les chiffres d un autre client pris pour les siens. Quand le
// flux es_feed_* nourrira d autres espaces, ce verrou cedera la place a une
// lecture de ces tables. En doute (espace illisible) : vide aussi.
router.use(async (req, res, next) => {
  try {
    if (await workspaceSlug(req) !== 'hitech') return res.status(204).end();
  } catch {
    return res.status(204).end();
  }
  next();
});

// 'level_3_senior_management' -> 3. The dashboard counts 3 and above as
// escalated, which is the same rung the grievance pages treat as escalated.
const levelNumber = value => {
  const i = LEVEL_VALUES.indexOf(toCanonicalLevel(value) || '');
  return i >= 0 ? i + 1 : 1;
};

// The dashboard compares dates as plain YYYY-MM-DD strings, so everything has
// to be trimmed to a date -- a timestamp would sort and compare wrongly.
const asDate = v => {
  if (!v) return null;
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

const RISKS = ['low', 'medium', 'high'];

// Category -> the IFC heading it sits under, so the dashboard can group by the
// vocabulary the lenders read without re-deriving it on the client.
const GROUP_OF = Object.fromEntries(
  NATURE_GROUPS.flatMap(g => g.options.map(o => [o, g.label])),
);

// The columns the mapping needs, named once so the query and the test script
// cannot drift apart.
const GRIEVANCE_COLS = 'id, reference_no, status, risk_significance, escalation_level,'
  + ' nature_of_grievance, date_of_receipt, date_of_registration, created_at, updated_at,'
  + ' deadline, closed_at, project_id, sub_section_id';

// The obligations side: the ESAP / RFI / SMR items this app already tracks.
const REGISTER_COLS = 'id, name, type, revision, archived, status, project_id, sub_section_id,'
  + ' lenders, iesc, issued_date, due_date, fc_target_date, period_end, supersedes_id';
const CHECKLIST_COLS = 'id, register_id, status, deadline, ifc_ps, reference, topic,'
  + ' evidence_sent_date, lender_comment_ref, project_id, sub_section_id';

// The environmental monitoring chain: the parameter template with its limits,
// the samples taken against it, and the readings themselves.
const ENV_PARAM_COLS = 'id, domain, name, unit, limit_value, sort_order,'
  + ' limit_min, limit_max, baseline_min, baseline_avg, baseline_max, baseline_confidence,'
  // Ces trois colonnes existaient en base depuis add-env-baselines.sql et
  // n'etaient selectionnees nulle part, donc elles n'atteignaient jamais
  // l'ecran. Sans baseline_note, un verdict "pire que la reference" s'affiche
  // sur un parametre dont le fichier ESIA dit lui-meme que sa reference est
  // fausse, et le lecteur n'a aucun moyen de le savoir: 22 des 64 parametres
  // sont notes Doubtful et 8 sont notes No. baseline_stations dit sur combien
  // de points l'etendue repose, limit_source de quel referentiel vient la
  // borne -- donc d'ou vient le sens qu'on en deduit.
  + ' baseline_note, baseline_stations, limit_source';
const ENV_SAMPLE_COLS = 'id, domain, period, campaign_date, project_id, sub_section_id, station,'
  + ' latitude, longitude, created_at';
const ENV_VALUE_COLS = 'id, sample_id, parameter_id, value, value_text';

// The one period label that is pre-existing chemistry rather than anything the
// project did.
const BASELINE_PERIOD = 'ESIA Baseline';
// Parameters whose limit is a floor rather than a ceiling.
const FLOOR_PARAMS = new Set(['DO', 'DISSOLVED OXYGEN']);
// Le filet ci-dessus comparait param.name.trim().toUpperCase() a ce Set, et il
// ne pouvait pas marcher: l'importeur recopie l'EN-TETE BRUT du classeur dans
// env_parameters.name, unite entre parentheses comprise -- "Dissolved Oxygen
// (mg/L)" ne vaut pas "DISSOLVED OXYGEN". L'oxygene dissous etait donc note
// comme un plafond, c'est-a-dire a l'envers: une eau asphyxiee passait pour
// conforme et une eau saine pour un depassement.
const nomNu = (nom) => String(nom || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toUpperCase();
const estPlancher = (nom) => FLOOR_PARAMS.has(nomNu(nom));

// PostgREST caps a select at 1000 rows and says nothing about having done it.
// env_values is already at 950, so a plain select is one import away from
// silently dropping readings -- and a dropped reading is a missed exceedance,
// the one direction this figure must never be wrong in. Ordered by id so the
// pages cannot overlap or skip.
const PAGE = 1000;
async function selectAll(db, table, cols) {
  const out = [];
  for (let from = 0; from < 200000; from += PAGE) {
    const { data, error } = await db.from(table).select(cols)
      .order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    out.push(...(data || []));
    if ((data || []).length < PAGE) break;
  }
  return { data: out, error: null };
}

// The readings of the caller's own samples only. env_values has no workspace
// column, so reading it whole paged through every client's readings on each
// load, and they all counted against the 200,000-row cap above. Fetched in
// chunks of sample ids, ordered so nothing is skipped.
async function valuesForSamples(db, sampleIds) {
  const out = [];
  for (let i = 0; i < sampleIds.length; i += 200) {
    const chunk = sampleIds.slice(i, i + 200);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('env_values').select(ENV_VALUE_COLS)
        .in('sample_id', chunk).order('id', { ascending: true }).range(from, from + PAGE - 1);
      if (error) return { data: null, error };
      out.push(...(data || []));
      if ((data || []).length < PAGE) break;
    }
  }
  return { data: out, error: null };
}

// The document types, normalised to the short label the dashboard shows.
const REGISTER_KIND = {
  'esap': 'ESAP',
  'esdd rfi': 'RFI',
  'rfi': 'RFI',
  'smr': 'SMR',
  'management plan / policy': 'Plan',
  'esia / study / permit': 'Study',
};
const kindOf = t => REGISTER_KIND[String(t || '').toLowerCase().trim()] || 'Other';

// Pure, so it can be run against the real rows from a script without a server
// or a login. Returns exactly what the dashboard reads.
function buildFeed(grievances, projects, asOf, registers = [], items = [], checklistFeed = false, env = {}) {
    const { parameters: envParameters = [], samples: envSamples = [], values: envValues = [] } = env;
    const projectById = new Map(projects.map(p => [p.id, p]));
    const subById = new Map();
    projects.forEach(p => (p.grv_sub_sections || []).forEach(s => subById.set(s.id, { ...s, project: p })));

    // The dashboard's two levels are organisation and site. Here that is the
    // project and the section inside it, which is also how the grievance
    // register itself is organised.
    const UNASSIGNED = 'Unassigned';
    const rows = grievances.map(g => {
      const project = projectById.get(g.project_id);
      const sub = subById.get(g.sub_section_id);
      const org = project?.name || sub?.project?.name || UNASSIGNED;
      const site = sub?.name || org;
      return {
        id: g.reference_no || `GRV-${g.id}`,
        org,
        site,
        // Received, registered, created: the first one that is actually set.
        // Every KPI on the Communities tab is counted by date of receipt, so a
        // row without one would silently drop out of every period.
        received_on: asDate(g.date_of_receipt) || asDate(g.date_of_registration) || asDate(g.created_at),
        nature: toCanonical(g.nature_of_grievance) || 'Other',
        status: g.status === 'closed' ? 'closed' : 'open',
        deadline: asDate(g.deadline),
        closed_on: asDate(g.closed_at),
        escalation_level: levelNumber(g.escalation_level),
        // An unrecognised significance is unknown, NOT low. Coercing it to the
        // mildest value under-reports severity, which is the one direction a
        // compliance figure must never be wrong in.
        risk: RISKS.includes(g.risk_significance) ? g.risk_significance : null,
        // The IFC heading the category sits under, so the dashboard can group
        // by the vocabulary a lender reads without re-deriving it.
        nature_group: GROUP_OF[toCanonical(g.nature_of_grievance) || 'Other'] || 'Project and governance',
        // Full timestamp, not a date: "untouched for 14 days" is measured from
        // the last time anyone changed the row.
        last_touched_at: g.updated_at || g.created_at || null,
      };
    }).filter(r => r.received_on);

    const riskUnknown = rows.filter(r => r.risk === null).length;

    // The organisations and sites the real grievances belong to, so the
    // dashboard's filters can offer them beside the ERP's own sites.
    const sites = [];
    const seen = new Set();
    rows.forEach(r => {
      const key = `${r.org}|${r.site}`;
      if (seen.has(key)) return;
      seen.add(key);
      sites.push({ org: r.org, org_name: r.org, site: r.site, site_name: r.site, site_type: 'Project section' });
    });

    // Whole sections, above their own sub-sections.
    //
    // The register numbers a road 1A, 1B, 1C, 2, 2B and so on, and until now
    // only a sub-section could be picked: asking for Section 1 of the coastal
    // road meant reading Victoria Island, Eko Akete and Eleko separately and
    // adding them up by hand. These rows are the parent of each group, so the
    // filter can roll up to it -- one option per road per leading number, and
    // only where that number actually exists in the yard register.
    //
    // Built from the yard register rather than from the grievance sections,
    // because that register is the one thing that knows which yard sits on
    // which section, and a rollup that disagreed with it would total a
    // different set of yards than the sub-sections it claims to sum.
    const rollups = [];
    const seenRollup = new Set();
    HITECH.SITES.forEach(y => {
      if (!y.project || !y.section) return;
      const digit = String(y.section).match(/^\s*(\d+)/);
      if (!digit) return;
      const key = y.project + ":" + digit[1];
      if (seenRollup.has(key)) return;
      seenRollup.add(key);
      rollups.push({
        org: y.project_name,
        org_name: y.project_name,
        site: "ROLLUP:" + key,
        site_name: "Section " + digit[1] + " (whole section)",
        site_type: "Section rollup",
        rollup_project: y.project,
        rollup_digit: digit[1],
      });
    });
    // A rollup over a single sub-section would just duplicate it in the menu.
    const groupCount = {};
    HITECH.SITES.forEach(y => {
      if (!y.project || !y.section) return;
      const d = String(y.section).match(/^\s*(\d+)/);
      if (!d) return;
      const k = y.project + ":" + d[1];
      groupCount[k] = groupCount[k] || new Set();
      groupCount[k].add(y.section);
    });
    const usefulRollups = rollups.filter(r => (groupCount[r.rollup_project + ":" + r.rollup_digit] || new Set()).size > 1);
    // Hitech's yards, as the dashboard's own site register. The ERP columns it
    // would otherwise read -- the last lost-time injury, open high risks, open
    // corrective actions -- are left null rather than zeroed: a zero is a
    // measurement, and nothing here has been measured. `days_since_lti` falls
    // out as NaN, which d3.min skips, so a yard cannot quietly become the best
    // safety record in the company by having no data.
    const erpSites = HITECH.SITES.map(s => ({
      ...s,
      as_of: asOf,
      sector: 'Construction & Civil Works',
      site_start: null,
      last_lti_date: null,
      open_high_risk: null,
      grade_a_to_notify: null,
      ca_open: null,
      ca_overdue: null,
    }));

    // ── The obligations register ────────────────────────────────────────
    // A register is LIVE when it is neither archived nor superseded. An item
    // on a superseded Rev1 stays readable for an auditor, but the Rev2 item
    // that carried it forward is the same obligation: counting both would
    // inflate every figure here.
    const supersededIds = new Set(registers.map(r => r.supersedes_id).filter(Boolean));
    const liveRegisters = registers.filter(r => !r.archived && !supersededIds.has(r.id));
    const liveIds = new Set(liveRegisters.map(r => r.id));
    // register_id NULL is the deliberate "Unfiled" bucket, and it is live.
    const isLive = i => i.register_id === null || liveIds.has(i.register_id);

    const liveItems = items.filter(isLive);
    const counted = liveItems.filter(i => i.status !== 'na');
    const openItem = i => i.status !== 'complete' && i.status !== 'na';
    const plus30 = new Date(Date.parse(asOf + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);

    const overdueItems = counted.filter(i => openItem(i) && i.deadline && i.deadline < asOf);
    const dueSoonItems = counted.filter(i => openItem(i) && i.deadline && i.deadline >= asOf && i.deadline <= plus30);

    // The paper trail the IESC audits: an ESAP item called done or submitted
    // with no date recorded for when the evidence went to the lenders. ESAP
    // only -- it is the one document type whose importer carries that date, so
    // counting the others would invent a gap rather than find one.
    const kindById = new Map(registers.map(r => [r.id, kindOf(r.type)]));
    const esapItems = liveItems.filter(i => kindById.get(i.register_id) === 'ESAP');
    const evidenceGap = esapItems
      .filter(i => ['complete', 'submitted'].includes(i.status) && !i.evidence_sent_date)
      .sort((a, b) => String(a.reference || '').localeCompare(String(b.reference || ''), undefined, { numeric: true }));
    const smrExcluded = liveItems.filter(i =>
      kindById.get(i.register_id) === 'SMR' && ['complete', 'submitted'].includes(i.status)).length;

    const itemsOf = id => liveItems.filter(i => i.register_id === id);
    const registerRows = liveRegisters.map(r => {
      const own = itemsOf(r.id);
      const ownCounted = own.filter(i => i.status !== 'na');
      const project = projectById.get(r.project_id);
      const sub = subById.get(r.sub_section_id);
      return {
        id: r.id,
        name: r.name,
        kind: kindOf(r.type),
        revision: r.revision || null,
        org: project?.name || sub?.project?.name || UNASSIGNED,
        site: sub?.name || project?.name || UNASSIGNED,
        lenders: Array.isArray(r.lenders) ? r.lenders : [],
        iesc: r.iesc || null,
        items: own.length,
        pct: ownCounted.length
          ? Math.round((ownCounted.filter(i => i.status === 'complete').length / ownCounted.length) * 100)
          : null,
        overdue: ownCounted.filter(i => openItem(i) && i.deadline && i.deadline < asOf).length,
        due_30d: ownCounted.filter(i => openItem(i) && i.deadline && i.deadline >= asOf && i.deadline <= plus30).length,
        next_date: asDate(r.fc_target_date) || asDate(r.period_end) || asDate(r.due_date),
      };
    }).sort((a, b) => b.overdue - a.overdue || b.due_30d - a.due_30d);

    const unfiled = liveItems.filter(i => i.register_id === null);

    // Overdue obligations by Performance Standard: the vocabulary every ESAP,
    // RFI and SMR is structured by, and the one subject axis the two registers
    // can both be read along.
    const byPs = new Map();
    overdueItems.forEach(i => {
      const ps = i.ifc_ps || null;
      if (!ps) return;
      byPs.set(ps, (byPs.get(ps) || 0) + 1);
    });

    // ── Environmental monitoring ────────────────────────────────────────
    // One row per reading that can actually be scored: it has a value, and its
    // parameter carries a limit. A reading with no limit is neither inside nor
    // outside one, and counting it would dilute the exceedance rate.
    //
    // env_samples has no sampling date. It has `period`, a text label, and
    // `created_at`, which is when the spreadsheet was imported -- not when
    // anyone went to a station. created_at is never passed off as a sampling
    // date, so the period label is the campaign identity and `campaign_date`
    // is set only when that label already is a date.
    const paramById = new Map(envParameters.map(p => [p.id, p]));
    const sampleById = new Map(envSamples.map(s => [s.id, s]));

    // Les non-detections ("<0,01", "ND") sortent de l'importeur avec value a
    // null et le qualificatif dans value_text, et la ligne est jetee deux
    // lignes plus bas. Jetee, elle disparait du numerateur ET du denominateur:
    // la moyenne d'un parametre n'est plus faite que sur les stations qui ont
    // QUANTIFIE, c'est-a-dire les plus hautes. Un "pire que la reference" peut
    // alors n'etre que la disparition silencieuse des stations propres.
    //
    // Les garder avec value a null casserait les huit calculs qui lisent ce
    // jeu, dont le comptage des depassements -- le seul chiffre qui n'a pas le
    // droit de se tromper. On les compte donc a part, par parametre et par
    // campagne, et l'ecran dira sur combien de stations la moyenne repose.
    const nonDetections = new Map();
    for (const v of envValues) {
      if (v.value !== null && v.value !== undefined) continue;
      if (!v.value_text) continue;            // vraie case vide, pas une non-detection
      const sample = sampleById.get(v.sample_id);
      if (!sample) continue;
      const cle = v.parameter_id + '|' + (sample.period || '');
      nonDetections.set(cle, (nonDetections.get(cle) || 0) + 1);
    }

    const envRows = envValues.map(v => {
      const sample = sampleById.get(v.sample_id);
      const param = paramById.get(v.parameter_id);
      if (!sample || !param) return null;
      if (v.value === null || v.value === undefined) return null;
      // Scorable when any limit applies: the baseline file's ceiling or floor
      // takes precedence over limit_value, which carries older references that
      // do not always agree (NO2: 40 here, 75 FMEnv in the file).
      const ceil  = param.limit_max ?? null;
      const floor = param.limit_min ?? null;
      const legacy = param.limit_value ?? null;
      // Une mesure sans limite n'est ni conforme ni non conforme, donc elle ne
      // compte pas dans les depassements. Elle reste pourtant une mesure : la
      // jeter ici privait les cartes baseline de 459 des 950 relevés, et les
      // deux sols affichaient "non credible : 0" alors que le fichier ESIA en
      // signale un dans chacun. On la marque au lieu de la supprimer.
      const scorable = ceil !== null || floor !== null || legacy !== null;
      // Same org/site derivation as the grievances above, so one site filter
      // covers both registers.
      const project = projectById.get(sample.project_id);
      const sub = subById.get(sample.sub_section_id);
      const org = project?.name || sub?.project?.name || UNASSIGNED;
      const isBaseline = sample.period === BASELINE_PERIOD;
      return {
        org,
        site: sub?.name || org,
        campaign: sample.period || null,
        // Baseline readings are the environment as it was found -- Sokoto's
        // own groundwater chemistry -- not construction performance. Carried
        // through so the data is there, but with no campaign_date, which is
        // what keeps them out of the period window the exceedance KPI counts.
        is_baseline: isBaseline,
        scorable,
        campaign_date: isBaseline ? null : (sample.campaign_date || asDate(sample.period)),
        domain: sample.domain || null,
        station: sample.station || null,
        parameter: param.name,
        unit: param.unit || null,
        value: Number(v.value),
        // env_parameters stores one limit_value per parameter with no sense
        // column, so which side fails has to be known here. Every parameter is
        // a ceiling except dissolved oxygen, which is a floor: water below
        // 5 mg/L is the failure. Scored as a ceiling it would mark healthy
        // water as an exceedance and starved water as compliant.
        limit_max: ceil !== null ? Number(ceil)
          : (estPlancher(param.name) ? null : (legacy === null ? null : Number(legacy))),
        limit_min: floor !== null ? Number(floor)
          : (estPlancher(param.name) && legacy !== null ? Number(legacy) : null),
        // Huit paramètres portent une baseline que le fichier juge non crédible.
        baseline_confidence: param.baseline_confidence || null,
        // L'etendue mesuree a l'ESIA, pour comparer le suivi a l'etat initial
        // et pas seulement a la limite reglementaire.
        baseline_min: param.baseline_min === null || param.baseline_min === undefined ? null : Number(param.baseline_min),
        baseline_avg: param.baseline_avg === null || param.baseline_avg === undefined ? null : Number(param.baseline_avg),
        baseline_max: param.baseline_max === null || param.baseline_max === undefined ? null : Number(param.baseline_max),
        // Le motif que le fichier ESIA donne lui-meme quand il juge sa propre
        // reference douteuse ou fausse: etiquetage d'unite errone, appareil non
        // calibre, moyenne de decibels faite arithmetiquement. Sans lui, la
        // mention "doubtful" est un mot sans explication dans la derniere
        // colonne, et le lecteur ne peut pas savoir que le changement affiche
        // n'a pas eu lieu.
        baseline_note: param.baseline_note || null,
        baseline_stations: param.baseline_stations === null || param.baseline_stations === undefined
          ? null : Number(param.baseline_stations),
        limit_source: param.limit_source || null,
        // Grouper sur le NOM fusionne deux series homonymes du meme milieu en
        // une ligne qui prend la reference de l'une et les mesures des deux.
        // L'identifiant ne ment pas.
        parameter_id: v.parameter_id,
        // Combien de stations de cette campagne ont rendu "sous le seuil de
        // detection" pour ce parametre -- donc combien manquent a la moyenne
        // ci-dessus.
        nondetect: nonDetections.get(v.parameter_id + '|' + (sample.period || '')) || 0,
      };
    }).filter(Boolean);

    return {
      // "Now" on the dashboard -- open, overdue and escalated -- is counted
      // against this date.
      as_of: asOf,
      dd_asof: [{ as_of: asOf }],
      dd_registers: registerRows,
      dd_obligations: [{
        items: liveItems.length,
        overdue: overdueItems.length,
        due_30d: dueSoonItems.length,
        pct_complete: counted.length
          ? Math.round((counted.filter(i => i.status === 'complete').length / counted.length) * 100)
          : null,
        evidence_gap: evidenceGap.length,
        evidence_oldest_ref: evidenceGap[0]?.reference || null,
        evidence_oldest_topic: evidenceGap[0]?.topic || null,
        evidence_smr_excluded: smrExcluded,
        esap_registers: liveRegisters.filter(r => kindOf(r.type) === 'ESAP').length,
        unfiled_items: unfiled.length,
        unfiled_overdue: unfiled.filter(i => openItem(i) && i.deadline && i.deadline < asOf).length,
        registers_live: liveRegisters.length,
        registers_total: registers.length,
        // Set by the server from whether the query actually ran, never guessed
        // from a length: "no register in this selection" and "the plumbing is
        // broken" must not look the same.
        feed_wired: checklistFeed,
      }],
      dd_ps_overdue: [...byPs.entries()]
        .map(([ps, overdue]) => ({ ps, overdue }))
        .sort((a, b) => b.overdue - a.overdue || a.ps.localeCompare(b.ps)),
      ps_unset_overdue: overdueItems.filter(i => !i.ifc_ps).length,
      checklist_feed: checklistFeed,
      risk_unknown_count: riskUnknown,
      // Occupational health per yard, October 2026, from the two ERP reports
      // handed over as PDFs. It is deliberately NOT folded into
      // erp_site_month: that dataset is what Safety, Environment and Workforce
      // are judged connected by, and these reports say nothing about any of
      // them. Only Health reads this.
      ohs_month: [...OHS.OHS_MONTH, ...OHS_NOV.OHS_MONTH].map(r => {
        const site = HITECH.SITES.find(s => s.site === r.site);
        return { ...r, org: HITECH.ORG, site_name: site ? site.site_name : r.site_name };
      }),
      ohs_totals: [OHS.OHS_MONTH_TOTALS, OHS_NOV.OHS_MONTH_TOTALS],
      // Company-wide in both reports, with no per-yard split. October's rows
      // predate the month column and are stamped with it here, so the clinic
      // charts can tell the two months apart instead of adding them together.
      ohs_departments: [
        ...OHS.OHS_DEPARTMENTS.map(r => ({ ...r, month: r.month || '2026-10' })),
        ...OHS_NOV.OHS_DEPARTMENTS,
      ],
      ohs_conditions: [
        ...OHS.OHS_CONDITIONS.map(r => ({ ...r, month: r.month || '2026-10' })),
        ...OHS_NOV.OHS_CONDITIONS,
      ],
      // The online worker grievance channel. Kept apart from dd_grievances,
      // which is the COMMUNITY register, and apart from the HR snapshot's
      // internal_grievances, which counts what the weekly HR reports logged.
      // Three mechanisms, three denominators; adding any two together would
      // report a number no source stands behind.
      wg_weeks: WG.WG_WEEKS,
      wg_months: WG.WG_MONTHS,
      wg_concerns: WG.WG_CONCERNS,
      wg_problems: WG.checkWorkerGrievances(),
      // The monthly workforce snapshot, typed in from the ERP's HR dashboard.
      // Like the OHS reports it is kept out of erp_site_month: Safety and
      // Environment are judged connected by that dataset, and an HR headcount
      // says nothing about either.
      ...HR.buildHrDatasets(),
      // Le registre nominatif des deux routes, en agregats par chantier. Il
      // porte ce que le releve mensuel ne ventile pas : genre, nationalite,
      // division et metier par chantier, donc par section.
      ...ROADREG.buildRoadDatasets(),
      hr_problems: HR.checkHrMonths(),
      // The weekly HSE reports, aggregated by month. Company totals, kept out
      // of erp_site_month for the same reason as the OHS and HR figures: that
      // dataset is what "the ERP is connected" means on this dashboard.
      ...HSE.buildHseDatasets(),
      hse_problems: HSE.checkHseMonths(),
      generated_at: new Date().toISOString(),
      dd_env_monitoring: envRows,
      dd_grievances: rows,
      dd_sites: sites.concat(usefulRollups).sort((a, b) => a.org.localeCompare(b.org) || a.site.localeCompare(b.site)),
      dropped_without_date: grievances.length - rows.length,
      erp_sites: erpSites,
      sites_complete: HITECH.COMPLETE,
      sites_estimated_total: HITECH.ESTIMATED_TOTAL,
    };
}

// ---------------------------------------------------------------------------
// Geography for the Places tab: where the yards are, and how well we know.
//
// Separate from the feed above because the alignment geometry is heavy -- the
// twelve road features carry about 5,400 vertices between them -- and the main
// dashboard does not need a byte of it. Fetched only when the tab is opened.
//
// Everything about provenance lives in config/yardPlaces.js, including why a
// section centroid is never returned as a yard position.
// ---------------------------------------------------------------------------
router.get('/places', async (req, res) => {
  try {
    const [aRes, sRes] = await Promise.all([
      req.db.from('map_features').select('id, name, coordinates').in('id', YARD.ALIGNMENT_IDS),
      // The monitoring stations are the only other surveyed geography in the
      // system. Failing soft: without them the roads and yards still draw.
      req.db.from('env_samples').select('id, domain, period, station, latitude, longitude'),
    ]);
    if (aRes.error) throw aRes.error;

    // Skip any alignment whose stored shape is not a drawable line: one bad row
    // used to blank the whole dashboard (PlacesMap iterates every coordinate).
    const rows = (aRes.data || []).filter(r => !YARD.FOREIGN_IDS.has(r.id)
      && !geometryProblem('road', r.coordinates));
    const alignments = rows.map(r => {
      const meta = YARD.ALIGNMENTS.find(a => a.id === r.id);
      const c = r.coordinates;
      const multi = Array.isArray(c) && Array.isArray(c[0]) && Array.isArray(c[0][0]);
      return {
        type: 'Feature',
        id: r.id,
        geometry: multi
          ? { type: 'MultiLineString', coordinates: c }
          : { type: 'LineString', coordinates: c },
        properties: {
          id: r.id,
          road: meta ? meta.road : null,
          label: meta ? meta.label : r.name,
          // The imported name, kept visible so the misspelling in id 38
          // ("SECTTION 1 LCCH") is auditable rather than quietly corrected.
          source_name: r.name,
          // The {org, site} pairs the global filter takes for this stretch.
          // Empty means the road is surveyed but carries no register entry, so
          // clicking it must say that rather than filter to nothing.
          sections: YARD.ALIGNMENT_SECTIONS[r.id] || [],
        },
      };
    });

    // One row per distinct station: env_samples repeats a station per campaign.
    const seen = new Set();
    const stations = [];
    (sRes.data || []).forEach(r => {
      if (r.latitude == null || r.longitude == null) return;
      const k = r.station + '|' + r.latitude + '|' + r.longitude;
      if (seen.has(k)) return;
      seen.add(k);
      stations.push({ station: r.station, domain: r.domain, lng: +r.longitude, lat: +r.latitude });
    });

    const places = YARD.resolvePlaces(rows).map(p => ({
      ...p,
      section_yards: YARD.yardsOnSection(p.project, p.section),
    }));

    const tiers = {};
    places.forEach(p => { tiers[p.tier] = (tiers[p.tier] || 0) + 1; });

    res.json({
      alignments: { type: 'FeatureCollection', features: alignments },
      places,
      stations,
      tiers,
      stations_available: !sRes.error,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('esg-dashboard places:', err.message);
    res.status(500).json({ error: 'Could not load the places data.' });
  }
});

router.get('/', async (req, res) => {
  try {
    const [gRes, pRes, rRes, iRes, epRes, esRes] = await Promise.all([
      req.db.from('grievances').select(GRIEVANCE_COLS),
      req.db.from('grv_projects').select('id, name, grv_sub_sections(id, name)'),
      // The obligations register. It fails soft: if the check-list migration
      // has not been run, the dashboard says the feed is not wired rather than
      // reporting zero obligations, which would read as "nothing outstanding".
      req.db.from('esg_registers').select(REGISTER_COLS),
      req.db.from('esg_checklist_items').select(CHECKLIST_COLS),
      // Environmental monitoring, failing soft the same way: without these
      // tables the rest of the dashboard still renders.
      selectAll(req.db, 'env_parameters', ENV_PARAM_COLS),
      selectAll(req.db, 'env_samples', ENV_SAMPLE_COLS),
    ]);
    const evRes = esRes.error ? { data: null, error: esRes.error }
      : await valuesForSamples(req.db, (esRes.data || []).map(s => s.id));
    if (gRes.error) throw gRes.error;
    if (pRes.error) throw pRes.error;

    const checklistFeed = !rRes.error && !iRes.error;
    if (!checklistFeed) console.warn('esg-dashboard: obligations feed unavailable:', rRes.error?.message || iRes.error?.message);

    const envFeed = !epRes.error && !esRes.error && !evRes.error;
    if (!envFeed) console.warn('esg-dashboard: environmental monitoring feed unavailable:',
      epRes.error?.message || esRes.error?.message || evRes.error?.message);

    const today = new Date().toISOString().slice(0, 10);
    res.json(buildFeed(
      gRes.data || [], pRes.data || [], today,
      rRes.data || [], iRes.data || [], checklistFeed,
      { parameters: epRes.data || [], samples: esRes.data || [], values: evRes.data || [] },
    ));
  } catch (err) {
    console.error('esg-dashboard data:', err.message);
    res.status(500).json({ error: 'Could not load the dashboard data.' });
  }
});

module.exports = router;
module.exports.buildFeed = buildFeed;
module.exports.GRIEVANCE_COLS = GRIEVANCE_COLS;
