/**
 * Monthly workforce figures, read off Hitech's own HR dashboard in the ERP and
 * typed in here.
 *
 * WHY THIS FILE EXISTS
 * The ERP is not connected to this app. Until it is, the Workforce tab of the
 * Global ESG Dashboard is fed from here: one block per month, sent in as a
 * screenshot and transcribed. Nothing is derived or estimated -- every number
 * below is printed on the HR dashboard, and anything the HR dashboard does not
 * print is left out rather than filled in.
 *
 * TO ADD A MONTH
 * Copy the last block, change `month` and `snapshot_on`, and overwrite the
 * figures. Nothing else in the codebase needs to change: the route flattens
 * whatever is in this array, the dashboard reads the latest month, and the
 * headcount-by-month chart grows a bar.
 *
 * THREE THINGS TO KEEP STRAIGHT WHEN TRANSCRIBING
 * 1. `month` is the reporting month the figures are filed under. `snapshot_on`
 *    is the day the ERP screen was actually read. They are usually different,
 *    because a headcount is a snapshot, not a monthly average, and the
 *    dashboard says so on the card.
 * 2. The three breakdowns (sites, departments, roles) are TRUNCATED on the ERP
 *    screen -- it shows its largest rows and scrolls the rest. Transcribe only
 *    the rows you can actually see. The dashboard works out the remainder from
 *    `active` and shows it as its own bar, so a short list is honest; a padded
 *    one is not.
 * 3. The movement figures (new_hires, exits, terminations, transfers) come
 *    from submitted weekly HR reports only. Record `sites_reported` and
 *    `sites_expected` alongside them every time: without that denominator a
 *    zero reads as "nobody left", when it usually means "almost nobody filed".
 */

const HR_MONTHS = [
  {
    month: '2026-10',
    // The ERP screen was read on 18 November 2026. The register is live, so
    // this is the state of it that day, filed under October.
    snapshot_on: '2026-11-18',
    source: 'Hitech ERP — HR dashboard',

    // Headline
    active: 14404,
    active_sites: 65,
    subcontractors: 86,
    expatriates: 526,

    // Weekly reporting, and the movements that depend on it
    week_ending: '2026-11-15',
    sites_reported: 1,
    sites_expected: 63,
    new_hires: 0,
    exits: 0,
    terminations: 0,
    transfers: 0,
    internal_grievances: 0,

    // Today's attendance, and what the register itself is flagging
    attendance_clocked: 1586,
    attendance_expected: 1586,
    unmatched_punches: 18,
    employees_without_division: 22,

    // Complete splits: each of these adds up to `active`.
    divisions: [
      { name: 'Construction', headcount: 11735 },
      { name: 'Plant', headcount: 2340 },
      { name: 'Quarry', headcount: 294 },
      { name: 'NICC', headcount: 13 },
      { name: 'Unassigned', headcount: 22 },
    ],
    employment: [
      { name: 'Hitech employee', headcount: 14318 },
      { name: 'Subcontractor', headcount: 86 },
    ],
    gender: [
      { name: 'Male', headcount: 13945 },
      { name: 'Female', headcount: 455 },
      { name: 'Not recorded', headcount: 4 },
    ],
    nationality: [
      { name: 'Nigerian', headcount: 13878 },
      { name: 'Non-Nigerian', headcount: 526 },
    ],

    // Truncated on the ERP screen: these are the rows it showed, not the whole
    // register. The dashboard adds a final bar for everyone they leave out.
    sites: [
      { name: 'Maruwa Plant Yard', headcount: 2353 },
      { name: 'Bridges & Structures 1', headcount: 1343 },
      { name: 'Siriwon Yard', headcount: 1031 },
      { name: 'Siriwon Dredging Yard', headcount: 835 },
      { name: 'Lagga Yard', headcount: 673 },
      { name: 'Eleko Yard', headcount: 568 },
      { name: 'Agbara Yard', headcount: 516 },
      { name: 'Awi Yard', headcount: 498 },
    ],
    departments: [
      { name: 'Concrete Works', headcount: 3104 },
      { name: 'Unassigned', headcount: 2986 },
      { name: 'Driver', headcount: 1272 },
      { name: 'Plant Operator', headcount: 1167 },
      { name: 'Workshop', headcount: 830 },
      { name: 'Dredging & Fabrication', headcount: 753 },
      { name: 'Safety', headcount: 520 },
      { name: 'Survey / Quantity Survey', headcount: 509 },
      { name: 'Laboratory', headcount: 468 },
      { name: 'Earthmoving', headcount: 436 },
    ],
    roles: [
      { name: 'Labour', headcount: 2229 },
      { name: 'Iron Bender', headcount: 919 },
      { name: 'Carpenter', headcount: 916 },
      { name: 'Mason', headcount: 826 },
      { name: 'Driver', headcount: 612 },
      { name: 'Safety Flagman', headcount: 491 },
      { name: 'Truck Driver', headcount: 351 },
      { name: 'Chainman', headcount: 321 },
      { name: 'Store Keeper', headcount: 239 },
      { name: 'Welder', headcount: 239 },
    ],
  },
];

const LIST_KEYS = ['divisions', 'sites', 'departments', 'roles', 'employment', 'gender', 'nationality'];

/**
 * Flattens the blocks above into the datasets the dashboard reads: one row per
 * month of scalars, and one row per (month, name) for each breakdown.
 *
 * `sites_itemised` and friends are counted here rather than written by hand,
 * so the "and everyone else" bar can never disagree with the list above it.
 */
function buildHrDatasets(months = HR_MONTHS) {
  const scalars = months.map((m) => {
    const row = { ...m };
    LIST_KEYS.forEach((k) => delete row[k]);
    row.sites_itemised = (m.sites || []).length;
    row.departments_itemised = (m.departments || []).length;
    row.roles_itemised = (m.roles || []).length;
    return row;
  });
  const flat = (key) => months.flatMap((m) => (m[key] || []).map((r) => ({
    month: m.month, name: r.name, headcount: +r.headcount || 0,
  })));
  return {
    hr_month: scalars,
    hr_divisions: flat('divisions'),
    hr_sites: flat('sites'),
    hr_departments: flat('departments'),
    hr_roles: flat('roles'),
    hr_employment: flat('employment'),
    hr_gender: flat('gender'),
    hr_nationality: flat('nationality'),
  };
}

/**
 * Checks each month against itself: the splits that are meant to be complete
 * must add up to the headcount, and the truncated lists must not exceed it.
 * Returns a list of problems, empty when the month reconciles.
 *
 * Transcription is the weak point of this whole arrangement, so the figures
 * are checked where they are entered rather than trusted downstream.
 */
function checkHrMonths(months = HR_MONTHS) {
  const sum = (rows) => (rows || []).reduce((t, r) => t + (+r.headcount || 0), 0);
  const problems = [];
  months.forEach((m) => {
    const where = `${m.month}:`;
    ['divisions', 'employment', 'gender', 'nationality'].forEach((k) => {
      const t = sum(m[k]);
      if (t !== m.active) problems.push(`${where} ${k} sums to ${t}, not ${m.active}`);
    });
    ['sites', 'departments', 'roles'].forEach((k) => {
      const t = sum(m[k]);
      if (t > m.active) problems.push(`${where} ${k} sums to ${t}, more than the ${m.active} on the register`);
    });
    if (m.terminations > m.exits) problems.push(`${where} ${m.terminations} terminations but only ${m.exits} exits`);
    if (m.sites_reported > m.sites_expected) problems.push(`${where} ${m.sites_reported} sites reported of ${m.sites_expected} expected`);
    const exp = m.expatriates;
    const nonNg = sum((m.nationality || []).filter((r) => /^Non-?\s?Nigerian$/i.test(r.name)));
    if (exp != null && nonNg && exp !== nonNg) {
      problems.push(`${where} ${exp} expatriates but ${nonNg} non-Nigerian workers — one of the two is misread`);
    }
  });
  return problems;
}

module.exports = { HR_MONTHS, buildHrDatasets, checkHrMonths };
