// ---------------------------------------------------------------------------
// Data for the Global ESG Dashboard.
//
// The dashboard is a static page under /esg-dashboard that reads a global
// `SK_DATA` object. Everything it ships with is invented sample data; this
// route replaces the one dataset this app actually owns -- community
// grievances -- with the real register, in the shape the dashboard's own
// calculations expect (see client/public/esg-dashboard/README.md).
//
// Owner-only while the dashboard is being built, and read-only: it never
// writes anything.
// ---------------------------------------------------------------------------
const express = require('express');
const { requireAuth } = require('../auth');
const { isOwner } = require('../workspace');
const { LEVEL_VALUES, toCanonicalLevel } = require('../config/escalationLevels');
const { toCanonical } = require('../config/grievanceNatures');
const HITECH = require('../config/hitechSites');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  if (!isOwner(req)) return res.status(404).json({ error: 'Not found' });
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

// The columns the mapping needs, named once so the query and the test script
// cannot drift apart.
const GRIEVANCE_COLS = 'id, reference_no, status, risk_significance, escalation_level,'
  + ' nature_of_grievance, date_of_receipt, date_of_registration, created_at, deadline,'
  + ' closed_at, project_id, sub_section_id';

// Pure, so it can be run against the real rows from a script without a server
// or a login. Returns exactly what the dashboard reads.
function buildFeed(grievances, projects, asOf) {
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
        risk: RISKS.includes(g.risk_significance) ? g.risk_significance : 'low',
      };
    }).filter(r => r.received_on);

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

    return {
      // "Now" on the dashboard -- open, overdue and escalated -- is counted
      // against this date.
      as_of: asOf,
      generated_at: new Date().toISOString(),
      dd_grievances: rows,
      dd_sites: sites.sort((a, b) => a.org.localeCompare(b.org) || a.site.localeCompare(b.site)),
      dropped_without_date: grievances.length - rows.length,
      erp_sites: erpSites,
      sites_complete: HITECH.COMPLETE,
      sites_estimated_total: HITECH.ESTIMATED_TOTAL,
    };
}

router.get('/', async (req, res) => {
  try {
    const [gRes, pRes] = await Promise.all([
      req.db.from('grievances').select(GRIEVANCE_COLS),
      req.db.from('grv_projects').select('id, name, grv_sub_sections(id, name)'),
    ]);
    if (gRes.error) throw gRes.error;
    if (pRes.error) throw pRes.error;

    const today = new Date().toISOString().slice(0, 10);
    res.json(buildFeed(gRes.data || [], pRes.data || [], today));
  } catch (err) {
    console.error('esg-dashboard data:', err.message);
    res.status(500).json({ error: 'Could not load the dashboard data.' });
  }
});

module.exports = router;
module.exports.buildFeed = buildFeed;
module.exports.GRIEVANCE_COLS = GRIEVANCE_COLS;
