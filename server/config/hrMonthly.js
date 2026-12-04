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
 *
 * NOVEMBER 2026 CAME FROM SOMEWHERE ELSE
 * October was transcribed from the HR dashboard, which truncates its lists.
 * November was built from a full employee register export -- one row per
 * employee, 15,510 of them -- so its splits are complete rather than the top
 * of a scrolling panel, and `sites` adds up to `active` exactly. Three things
 * follow from that, and none of them should be smoothed away later:
 *
 * a. A register export has no exit date and no weekly report behind it. The
 *    movement and attendance figures are therefore null for November, not 0.
 * b. The two sources do not agree. The HR panel read on 18 Nov printed 14,404
 *    active; the register holds 15,488 on the books by 30 Nov. That is about
 *    1,100 people, and only 19 register rows carry a November join date, so
 *    the gap is not new hires. Nothing here reconciles it -- the figures are
 *    filed under the source each came from and the difference is left visible.
 * c. The basis is stated rather than assumed: a November row is someone the
 *    register still showed as active on 4 December who had joined on or
 *    before 30 November. Anyone it cannot place that way is counted in
 *    `active_without_join_date` and `exited_without_exit_date` instead of
 *    being quietly included or quietly dropped.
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

    // All 65 active sites, read off the ERP screen recording of 18 Nov 2026.
    // Ranks 1-65 with no gaps, strictly non-increasing, and the top eight
    // match the still screenshot independently.
    //
    // They sum to 14,186 against 14,404 on the register: 218 employees have no
    // site recorded. That is not a transcription error -- no single row below
    // rank 9 has 218 of headroom without breaking the descending order, and
    // ranks 1-8 were read twice. The dashboard shows the 218 as its own bar.
    //
    // The last 16 sites have nobody assigned at all, which is why the ERP
    // falls back to alphabetical order from "Agerige Yard" down.
    sites: [
      { name: 'Maruwa Plant Yard', headcount: 2353 },
      { name: 'Bridges & Structures 1', headcount: 1343 },
      { name: 'Siriwon Yard', headcount: 1031 },
      { name: 'Siriwon Dredging Yard', headcount: 835 },
      { name: 'Lagga Yard', headcount: 673 },
      { name: 'Eleko Yard', headcount: 568 },
      { name: 'Agbara Yard', headcount: 516 },
      { name: 'Awi Yard', headcount: 498 },
      { name: 'Ikot Asua Yard', headcount: 460 },
      { name: 'Igbokoda Yard', headcount: 433 },
      { name: 'Katami Yard', headcount: 431 },
      { name: 'Akure Yard', headcount: 413 },
      { name: 'Bridges & Structures 2 - Eleko', headcount: 348 },
      { name: 'Eko Akete Seaside Yard', headcount: 347 },
      { name: 'Maruwa Yard', headcount: 295 },
      { name: 'Geotechnical (Architecture)', headcount: 290 },
      { name: 'Bridges & Structures 2', headcount: 280 },
      { name: 'Eko Akete Piling Yard', headcount: 277 },
      { name: 'Refinery Yard', headcount: 265 },
      { name: 'Eko Akete Geotechnical Store', headcount: 254 },
      { name: 'Iro Town Yard', headcount: 213 },
      { name: 'Akaeze Yard', headcount: 199 },
      { name: 'Ode-Omi Yard', headcount: 183 },
      { name: 'Jere Yard', headcount: 174 },
      { name: 'Agric-Isawo Yard', headcount: 150 },
      { name: 'Bridges & Structures 3', headcount: 147 },
      { name: 'Igbogbo Yard', headcount: 135 },
      { name: 'Ala Village Yard', headcount: 132 },
      { name: 'Calabar Quarry', headcount: 131 },
      { name: 'Jere Quarry', headcount: 108 },
      { name: 'Afaha Aket Yard', headcount: 95 },
      { name: 'Maruwa Auto Workshop', headcount: 83 },
      { name: 'Azuri Tower Head Office', headcount: 74 },
      { name: 'Gombe Yard', headcount: 71 },
      { name: 'Eko Akete Tower Crane Yard', headcount: 66 },
      { name: 'Abuja Quarry', headcount: 49 },
      { name: 'Abuja Yard', headcount: 44 },
      { name: 'Ayetoro Yard', headcount: 41 },
      { name: 'Eket Yard', headcount: 41 },
      { name: 'V.G.C. Yard', headcount: 33 },
      { name: 'Odukpani Yard', headcount: 28 },
      { name: 'Okrikang Yard', headcount: 20 },
      { name: 'Asphalt Plant - Ibadan', headcount: 14 },
      { name: 'Asphalt Plant - Agbara', headcount: 12 },
      { name: 'Nwaniba Dredging Yard', headcount: 12 },
      { name: 'Abuja Office', headcount: 8 },
      { name: 'Ore Quarry', headcount: 7 },
      { name: 'Atan Yard', headcount: 4 },
      { name: 'Sagamu Yard', headcount: 2 },
      { name: 'Agerige Yard', headcount: 0 },
      { name: 'Asphalt Laying', headcount: 0 },
      { name: 'Benin Yard', headcount: 0 },
      { name: 'Binji Yard', headcount: 0 },
      { name: 'Concrete Batching Plant - Eko Atlantic', headcount: 0 },
      { name: 'Daliyan Yard', headcount: 0 },
      { name: 'Eko Atlantic Plant Yard', headcount: 0 },
      { name: 'Electrical', headcount: 0 },
      { name: 'Eleko/Refinery Yard', headcount: 0 },
      { name: 'Gamde Yard', headcount: 0 },
      { name: 'Ikot Inyang Esuk Yard', headcount: 0 },
      { name: 'Okobo Yard', headcount: 0 },
      { name: 'Siriwon Batching Plant', headcount: 0 },
      { name: 'Urua Okok Yard', headcount: 0 },
      { name: 'Wali Yard', headcount: 0 },
      { name: 'Welding & Fabrication Yard', headcount: 0 },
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
  {
    month: '2026-11',
    // The register was exported on 4 December 2026. Everyone below was on it
    // that day AND had joined on or before 30 November, so this is November's
    // workforce as the register can still see it -- see the note at the top.
    snapshot_on: '2026-12-04',
    source: 'Hitech ERP — employee register export (employee_register_20261204.xlsx)',

    // Headline
    active: 15488,
    // 50 places, plus the register's "Needs Site Review" placeholder, which
    // is not one. It keeps its row in `sites` and its own entry in the
    // attention list; it does not count as somewhere people work.
    active_sites: 50,
    employees_without_site: 215,
    subcontractors: 87,
    // Not settled by this source: 191 people carry a non-Nigerian
    // nationality, but 1445 carry none at all, so the real figure is
    // somewhere between 191 and 1636. October's HR panel printed 526.
    expatriates: null,

    // No weekly HR report was supplied for November, so nothing that depends
    // on one is filled in. A zero here would read as "nobody moved".
    week_ending: null,
    sites_reported: null,
    sites_expected: null,
    new_hires: null,
    exits: null,
    terminations: null,
    transfers: null,
    internal_grievances: null,

    // Not in a register export.
    attendance_clocked: null,
    attendance_expected: null,
    unmatched_punches: null,

    // What the register itself is missing.
    employees_without_division: 21,
    nationality_not_recorded: 1445,
    department_not_recorded: 3295,

    // Only this export can say these, and only on this export's own terms.
    register_rows: 15510,
    // NOT a hiring figure, which is why it is not called one. 19 rows carry a
    // November join date; the fourteen months before it (2025-09 to 2026-10)
    // carry 721 on average, and October alone carries 541. A 96% drop in one
    // month is far more likely to be joiners not yet entered than hiring
    // stopping dead, so this is recorded as the row count it is and nothing
    // is derived from it.
    //
    // The 721 is a mean of the Join Date column of this same export, counted
    // by month -- reproducible from the file, unlike the 812 written here
    // first, which matched no window of it.
    rows_with_november_join_date: 19,
    active_without_join_date: 9,
    exited_without_exit_date: 13,

    // Every site on the register, so these sum to `active` exactly rather
    // than being the top rows of a screen that scrolls.
    sites: [
      { name: "Maruwa Plant Yard", headcount: 2336 },
      { name: "Bridges & Structures 1", headcount: 1369 },
      { name: "Siriwon Yard", headcount: 1144 },
      { name: "Siriwon Dredging Yard", headcount: 874 },
      { name: "Lagga Yard", headcount: 788 },
      { name: "Eleko Yard", headcount: 606 },
      { name: "Agbara Yard", headcount: 532 },
      { name: "Bridges & Structures 2", headcount: 509 },
      { name: "Awi Yard", headcount: 503 },
      { name: "Katami Yard", headcount: 498 },
      { name: "Ikot Asua Yard", headcount: 467 },
      { name: "Akure Yard", headcount: 438 },
      { name: "Igbokoda Yard", headcount: 435 },
      { name: "Geotechnical (Architecture)", headcount: 423 },
      { name: "Eko Akete Seaside Yard", headcount: 365 },
      { name: "Bridges & Structures 2 - Eleko", headcount: 348 },
      { name: "Maruwa Yard", headcount: 305 },
      { name: "Eko Akete Piling Yard", headcount: 274 },
      { name: "Refinery Yard", headcount: 268 },
      { name: "Iro Town Yard", headcount: 215 },
      { name: "Needs Site Review", headcount: 215 },
      { name: "Akaeze Yard", headcount: 200 },
      { name: "Ode-Omi Yard", headcount: 200 },
      { name: "Ala Village Yard", headcount: 185 },
      { name: "Azuri Tower Head Office", headcount: 185 },
      { name: "Agric-Isawo Yard", headcount: 183 },
      { name: "Jere Yard", headcount: 174 },
      { name: "Afaha Aket Yard", headcount: 165 },
      { name: "Eko Akete Geotechnical Store", headcount: 157 },
      { name: "Bridges & Structures 3", headcount: 146 },
      { name: "Calabar Quarry", headcount: 140 },
      { name: "Igbogbo Yard", headcount: 137 },
      { name: "Gombe Yard", headcount: 121 },
      { name: "Jere Quarry", headcount: 111 },
      { name: "Maruwa Auto Workshop", headcount: 83 },
      { name: "Eko Akete Tower Crane Yard", headcount: 66 },
      { name: "Abuja Quarry", headcount: 48 },
      { name: "Abuja Yard", headcount: 44 },
      { name: "Ayetoro Yard", headcount: 41 },
      { name: "Eket Yard", headcount: 36 },
      { name: "V.G.C. Yard", headcount: 33 },
      { name: "Odukpani Yard", headcount: 29 },
      { name: "Nwaniba Dredging Yard", headcount: 23 },
      { name: "Okrikang Yard", headcount: 20 },
      { name: "Asphalt Plant - Ibadan", headcount: 14 },
      { name: "Asphalt Plant - Agbara", headcount: 12 },
      { name: "Abuja Office", headcount: 8 },
      { name: "Ore Quarry", headcount: 7 },
      { name: "Atan Yard", headcount: 4 },
      { name: "Benin Yard", headcount: 2 },
      { name: "Sagamu Yard", headcount: 2 },
    ],

    departments: [
      { name: "Concrete Works", headcount: 3367 },
      { name: "Unassigned", headcount: 3295 },
      { name: "Driver", headcount: 1336 },
      { name: "Plant Operator", headcount: 1233 },
      { name: "Workshop", headcount: 898 },
      { name: "Dredging & Fabrication", headcount: 802 },
      { name: "Safety", headcount: 553 },
      { name: "Survey / Quantity Survey", headcount: 543 },
      { name: "Laboratory", headcount: 497 },
      { name: "Earthmoving", headcount: 442 },
      { name: "Administration", headcount: 395 },
      { name: "Store", headcount: 390 },
      { name: "Piling", headcount: 372 },
      { name: "Engineering", headcount: 188 },
      { name: "Security", headcount: 111 },
      { name: "Batching Plant", headcount: 93 },
      { name: "Asphalt", headcount: 79 },
      { name: "Tower Crane", headcount: 78 },
      { name: "Bridges & Structures 2", headcount: 61 },
      { name: "Checker", headcount: 58 },
      { name: "Concrete Pipe Factory", headcount: 58 },
      { name: "Procurement", headcount: 57 },
      { name: "Precast", headcount: 56 },
      { name: "Bridges & Structures 1", headcount: 55 },
      { name: "Geotechnical", headcount: 54 },
      { name: "Labour", headcount: 48 },
      { name: "Electrical", headcount: 33 },
      { name: "Quarry", headcount: 29 },
      { name: "Pedestrian Bridge", headcount: 26 },
      { name: "Sap/Williams", headcount: 24 },
      { name: "Medical / Clinic", headcount: 22 },
      { name: "Bridges & Structures 3", headcount: 16 },
      { name: "Media", headcount: 16 },
      { name: "Iron Bending", headcount: 15 },
      { name: "Kerb Laying", headcount: 15 },
      { name: "Maintenance", headcount: 14 },
      { name: "Msewall", headcount: 14 },
      { name: "Plumbing", headcount: 14 },
      { name: "Foreman", headcount: 13 },
      { name: "Weighbridge", headcount: 13 },
      { name: "Community Liaison Officer", headcount: 10 },
      { name: "Accropode", headcount: 9 },
      { name: "Supervision", headcount: 9 },
      { name: "IT", headcount: 8 },
      { name: "Chainman", headcount: 7 },
      { name: "Masonry", headcount: 7 },
      { name: "Crusher", headcount: 6 },
      { name: "Design", headcount: 6 },
      { name: "Landscaping", headcount: 6 },
      { name: "Blasting", headcount: 5 },
      { name: "Project Control", headcount: 5 },
      { name: "Walkway", headcount: 5 },
      { name: "Breakwater", headcount: 4 },
      { name: "Quality Control", headcount: 4 },
      { name: "Union", headcount: 4 },
      { name: "Carpentry", headcount: 3 },
      { name: "Driller", headcount: 2 },
      { name: "Telecom", headcount: 2 },
      { name: "Welding", headcount: 2 },
      { name: "Rigging", headcount: 1 },
    ],

    // The register holds 1307 distinct job titles. The largest 20 are
    // itemised and the rest are left to the dashboard's own remainder row.
    roles: [
      { name: "Labour", headcount: 2415 },
      { name: "Iron Bender", headcount: 999 },
      { name: "Carpenter", headcount: 996 },
      { name: "Mason", headcount: 880 },
      { name: "Driver", headcount: 651 },
      { name: "Safety Flagman", headcount: 520 },
      { name: "Truck Driver", headcount: 362 },
      { name: "Chainman", headcount: 335 },
      { name: "Store Keeper", headcount: 268 },
      { name: "Welder", headcount: 258 },
      { name: "Mechanic", headcount: 248 },
      // Active employees whose Designation cell is empty. Counted here
      // rather than dropped: leaving them out made a "top 20 roles" that
      // silently excluded its twelfth-largest group.
      { name: "Not recorded", headcount: 232 },
      { name: "Tipper Driver", headcount: 224 },
      { name: "Surveyor", headcount: 186 },
      { name: "Electrician", headcount: 181 },
      { name: "Excavator Operator", headcount: 174 },
      { name: "Laboratory Assistant", headcount: 166 },
      { name: "Civil Engineer", headcount: 143 },
      { name: "Roller Operator", headcount: 118 },
      { name: "Level Checker", headcount: 103 },
      { name: "Batching Plant Labour", headcount: 102 },
    ],

    divisions: [
      { name: "Construction", headcount: 12723 },
      { name: "Plant", headcount: 2426 },
      { name: "Quarry", headcount: 305 },
      { name: "Unassigned", headcount: 21 },
      { name: "NICC", headcount: 13 },
    ],

    employment: [
      { name: "Hitech employee", headcount: 15401 },
      { name: "Subcontractor", headcount: 87 },
    ],

    gender: [
      { name: "Male", headcount: 14984 },
      { name: "Female", headcount: 500 },
      { name: "Not recorded", headcount: 4 },
    ],

    // Lebanon 123, India 31, South Africa 27, Palestine 3, Syria 2, Italy 1, Namibia 1, Philippines 1, Sri Lanka 1, United States 1
    nationality: [
      { name: 'Nigerian', headcount: 13852 },
      { name: 'Non-Nigerian', headcount: 191 },
      { name: 'Not recorded', headcount: 1445 },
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
