/**
 * Monthly HSE figures, read off the "HSE weekly reports" panel of Hitech's ERP
 * and typed in here.
 *
 * WHY THIS FILE EXISTS
 * Same reason as hrMonthly.js: the ERP is not connected to this app. Until it
 * is, the Safety tab and the resource half of the Environment tab are fed from
 * here, one block per month, transcribed from a screenshot.
 *
 * TO ADD A MONTH
 * Copy the last block, change `month`, `snapshot_on` and the figures. The
 * route flattens whatever is in this array and the dashboard reads the latest
 * month; nothing else needs changing.
 *
 * THE SHAPE IS NOT ARBITRARY
 * `buildHseDatasets()` emits rows whose column names match `erp_site_month`
 * exactly — manhours, lti, tri, trainings, diesel_l, water_l and so on — so
 * the safety and environment calculations read them without a special case.
 * The difference is that these are COMPANY TOTALS with no site, where
 * erp_site_month is per site and month. Keep that in mind when the ERP is
 * finally wired: these rows should then be dropped, not merged.
 *
 * TWO THINGS THE SOURCE ITSELF GETS WRONG, RECORDED RATHER THAN SMOOTHED OVER
 * 1. "Manhours, all staff" (76,392.99) is SMALLER than "Manhours, HITECH
 *    staff" (110,708.99). All staff cannot be fewer hours than a subset of
 *    staff. Both are stored verbatim and `manhours` is left null, so no rate
 *    on the dashboard is divided by a denominator the source does not agree
 *    on. LTIFR and TRIR are taken from the report's own figures instead.
 * 2. The panel's coverage line reads "1 of 10 sites". The register holds 65
 *    sites and the HR panel counts 63, so this is a third denominator again.
 *    It is shown as given, next to the figures it governs.
 */

const ORG = 'Hitech Construction';

const HSE_MONTHS = [
  {
    month: '2026-11',
    // Read from the ERP screen on 18 November 2026.
    snapshot_on: '2026-11-18',
    source: 'Hitech ERP — HSE weekly reports',

    // Coverage. Everything below is the sum of the reports actually submitted.
    week_ending: '2026-11-15',
    sites_reported: 1,
    sites_expected: 10,
    // The panel also states how many weekly reports it aggregated for the
    // month, but the top of that line is cut off in the screenshot and the
    // digits cannot be read. Left null rather than guessed.
    weekly_reports_in_month: null,

    // Lagging
    fatalities: 0,
    lost_time_incidents: 0,
    recordable_incidents: 0,
    medical_treatment_cases: 0,
    first_aid_cases: 0,
    near_misses: 0,
    unsafe_acts: 22,
    unsafe_conditions: 19,

    // Leading
    trainings: 7,
    people_trained: 40,
    toolbox_talks: 17,
    pep_talks: 14,
    inspections: 30,
    emergency_drills: 0,

    // ESG. Scope 1 is the report's own figure; it reconciles exactly with
    // diesel × 0.00268, the catalogue factor this dashboard already uses
    // (675,987 × 0.00268 = 1,811.6), which corroborates both numbers.
    diesel_litres: 675987,
    water_litres: 1541965,
    scope1_tco2e: 1811.64,
    haz_waste_kg: 0,

    // Manpower and rates, as printed. See the note at the top of this file.
    manhours_all_staff: 76392.99,
    manhours_hitech_staff: 110708.99,
    ltifr: 0,
    trir: 0,
  },
];

/**
 * Flattens the blocks above into one row per month, named the way the
 * dashboard's safety and environment calculations already expect.
 */
function buildHseDatasets(months = HSE_MONTHS) {
  const hse_month = months.map((m) => ({
    org: ORG,
    // No site: these are company totals. Named so the site filter excludes
    // them rather than silently attributing them to whichever site is picked.
    site: null,
    site_name: null,
    month: m.month,
    snapshot_on: m.snapshot_on,
    source: m.source,

    // Columns shared with erp_site_month, so the existing calcs read them.
    manhours: null,            // deliberately null: see the header note
    lti: m.lost_time_incidents,
    tri: m.recordable_incidents,
    mtc: m.medical_treatment_cases,
    fatalities: m.fatalities,
    near_misses: m.near_misses,
    hpi: null,                 // not reported on this panel
    trainings: m.trainings,
    persons_trained: m.people_trained,
    inspections: m.inspections,
    diesel_l: m.diesel_litres,
    electricity_kwh: null,     // not reported on this panel
    water_l: m.water_litres,
    haz_waste_kg: m.haz_waste_kg,
    nonhaz_waste_kg: null,
    effluent_m3: null,
    vegetation_m2: null,
    noise_db: null,
    dust_pm: null,

    // Reported rates and the two manhours figures, kept apart from `manhours`.
    ltifr: m.ltifr,
    trir: m.trir,
    manhours_all_staff: m.manhours_all_staff,
    manhours_hitech_staff: m.manhours_hitech_staff,

    // Leading indicators the ERP groups under "LEADING".
    toolbox_talks: m.toolbox_talks,
    pep_talks: m.pep_talks,
    emergency_drills: m.emergency_drills,

    // Observations.
    first_aid_cases: m.first_aid_cases,
    unsafe_acts: m.unsafe_acts,
    unsafe_conditions: m.unsafe_conditions,

    // Coverage.
    week_ending: m.week_ending,
    sites_reported: m.sites_reported,
    sites_expected: m.sites_expected,
    weekly_reports_in_month: m.weekly_reports_in_month,

    scope1_reported: m.scope1_tco2e,
  }));
  return { hse_month };
}

/**
 * Checks each month against itself and against the catalogue, and returns the
 * problems. Transcription is the weak point of this arrangement, so the
 * figures are checked where they are entered rather than trusted downstream.
 */
function checkHseMonths(months = HSE_MONTHS, dieselFactor = 0.00268) {
  const problems = [];
  months.forEach((m) => {
    const at = `${m.month}:`;
    if (m.manhours_all_staff != null && m.manhours_hitech_staff != null
      && m.manhours_all_staff < m.manhours_hitech_staff) {
      problems.push(`${at} "all staff" manhours (${m.manhours_all_staff}) are fewer than "HITECH staff" `
        + `(${m.manhours_hitech_staff}) — the source contradicts itself, so no rate is derived from either`);
    }
    if (m.diesel_litres != null && m.scope1_tco2e != null) {
      const derived = m.diesel_litres * dieselFactor;
      if (Math.abs(derived - m.scope1_tco2e) > Math.max(1, m.scope1_tco2e * 0.01)) {
        problems.push(`${at} Scope 1 is ${m.scope1_tco2e} tCO2e but diesel × factor gives ${derived.toFixed(2)}`);
      }
    }
    if (m.lost_time_incidents === 0 && m.ltifr > 0) problems.push(`${at} LTIFR ${m.ltifr} with no lost time incidents`);
    if (m.recordable_incidents === 0 && m.trir > 0) problems.push(`${at} TRIR ${m.trir} with no recordable incidents`);
    if (m.recordable_incidents != null && m.lost_time_incidents != null
      && m.recordable_incidents < m.lost_time_incidents) {
      problems.push(`${at} fewer recordable incidents than lost time incidents`);
    }
    if (m.sites_reported > m.sites_expected) problems.push(`${at} ${m.sites_reported} sites reported of ${m.sites_expected} expected`);
  });
  return problems;
}

module.exports = { ORG, HSE_MONTHS, buildHseDatasets, checkHseMonths };
