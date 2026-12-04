/* Skykapital Operational ESG Dashboard — the page's starting state.
 *
 * This file replaces the 215kB of sample data the dashboard shipped with: 199
 * invented grievances, invented manhours, injuries, emissions and headcounts,
 * loaded unconditionally on every open. On a screen a lender reads as
 * evidence, an invented figure is worse than an empty one, so every dataset
 * starts EMPTY and the page says "no data" until something real is pushed in.
 *
 * The host page (client/src/pages/GlobalDashboard.jsx) fetches the real
 * registers from /api/esg-dashboard — behind the login — and writes them into
 * window.SK_DATA before asking the runtime to redraw. Opened on its own, with
 * nothing to push, this page correctly shows nothing.
 *
 * targets_factors is the one exception, and is not a measurement: the 80%
 * closure target and the two emission factors are constants from the KPI
 * catalogue, the same way a conversion rate is.
 */
window.SK_DATA = {
  // The DD Tracker's own registers, pushed in by the host page.
  dd_grievances: [],
  dd_sites: [],
  dd_asof: [],
  dd_obligations: [],
  dd_registers: [],
  dd_ps_overdue: [],
  dd_env_monitoring: [],
  ohs_month: [],
  ohs_totals: [],
  ohs_departments: [],
  ohs_conditions: [],

  // The monthly workforce snapshot, transcribed from the ERP's HR dashboard
  // (server/config/hrMonthly.js) and pushed in by the host page.
  hr_month: [],
  hr_divisions: [],
  hr_sites: [],
  hr_departments: [],
  hr_roles: [],
  hr_employment: [],
  hr_gender: [],
  hr_nationality: [],

  // The online worker grievance channel (server/config/workerGrievances.js).
  // Not the community grievance register, which is dd_grievances.
  wg_weeks: [],
  wg_months: [],
  wg_concerns: [],

  // The monthly HSE figures, transcribed from the ERP's weekly reports panel
  // (server/config/hseMonthly.js) and pushed in by the host page.
  hse_month: [],

  // The ERP's datasets. Empty until that system is connected; every tab that
  // reads them reports "No data" rather than summing nothing to zero.
  erp_sites: [],
  erp_site_month: [],
  erp_workforce: [],
  erp_worker_grievances: [],

  // Catalogue constants, not measurements.
  targets_factors: [
    { key: 'grievance_closure_rate', kind: 'target', label: 'Community grievance closure rate target', value: 80, unit: '%', note: 'From the KPI catalogue (KPI 104)' },
    { key: 'diesel_factor', kind: 'factor', label: 'Diesel emission factor (Scope 1)', value: 0.00268, unit: 'tCO2e per litre', note: 'From the KPI catalogue' },
    { key: 'grid_factor', kind: 'factor', label: 'Grid electricity emission factor (Scope 2, Nigerian grid)', value: 0.000431, unit: 'tCO2e per kWh', note: 'From the KPI catalogue' },
  ],
};
