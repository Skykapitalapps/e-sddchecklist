// ---------------------------------------------------------------------------
// The escalation ladder, lowest rung first.
//
// One list, used by the submission form, the filters, the API that validates
// what they send, and the PDF and Excel reports — so a level added here shows
// up everywhere at once instead of in four places that drift apart.
//
// "Escalated" on the dashboard means the grievance has left the project and
// reached senior management or beyond; that is what a lender counts.
// ---------------------------------------------------------------------------

const LEVELS = [
  { value: 'level_1_site_team',               label: 'L1 — Site Team',                    short: 'L1 Site Team' },
  { value: 'level_2_project_manager',         label: 'L2 — Project Manager',              short: 'L2 Project Manager' },
  { value: 'level_3_senior_management',       label: 'L3 — Senior Management',            short: 'L3 Senior Mgmt' },
  { value: 'level_4_external_mediator',       label: 'L4 — External Mediator',            short: 'L4 External Mediator' },
  { value: 'level_5_federal_ministry_works',  label: 'L5 — Federal Ministry of Works',    short: 'L5 Federal Ministry of Works' },
];

const LEVEL_VALUES = LEVELS.map(l => l.value);

// Labels keyed by value, for the detail panel and the tables.
const LEVEL_LABELS = Object.fromEntries(LEVELS.map(l => [l.value, l.label]));
const LEVEL_SHORT  = Object.fromEntries(LEVELS.map(l => [l.value, l.short]));

// L3 and above: out of the project team's hands.
const ESCALATED_LEVELS = LEVELS.slice(2).map(l => l.value);
const isEscalated = value => ESCALATED_LEVELS.includes(value);

// Stored values came from two different generations of the form. The labels
// contain an em dash, and one version slugified it into the value, so
// "level_1___site_team" and "level_1_site_team" are the same rung sitting in
// the database as two. Collapse any run of underscores and match on that.
const levelKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const LEVEL_ALIASES = Object.fromEntries(LEVELS.map(l => [levelKey(l.value), l.value]));

function toCanonicalLevel(value) {
  if (!value) return null;
  return LEVEL_ALIASES[levelKey(value)] || null;
}

module.exports = {
  LEVELS, LEVEL_VALUES, LEVEL_LABELS, LEVEL_SHORT,
  ESCALATED_LEVELS, isEscalated, toCanonicalLevel,
};
