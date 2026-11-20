# Skykapital · Operational ESG Dashboard

Open `index.html` in a browser. Everything is local (d3 is included), so no server or internet connection is needed.

> **Sample data.** The figures in `data/` are invented to show how the dashboard works. Replace them with your own rows (same columns) and every KPI, chart and table recomputes.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page: header, filters, the five tabs (Overview, HSE, Environment, Workforce, Communities) |
| `css/sk.css` | The look, in the E&S DD Tracker palette |
| `css/runtime.css` | Base design tokens, the select box and loading placeholders |
| `js/sk-calcs.js` | Every KPI formula, one `dash.calc` per group. Plain functions over rows; filters come from `dash.params()` |
| `js/sk-charts.js` | The chart definitions (which data, which series, which view switches) |
| `js/sk-lib.js` | Rendering: KPI values, tables, filters, tabs, charts (bars, lines, horizontal, diverging), heatmap, tooltips |
| `js/sk-icons.js` | Line icons |
| `js/dash-shim.js` | The small runtime (`dash` API) that ties data, calculations and drawings together |
| `js/d3.min.js` | d3 v7.9.0 (ISC licence, see `js/d3-LICENSE.txt`) |
| `data/sample-data.js` | The sample data, loaded as `window.SK_DATA` |
| `data/json/*.json` | The same sample data, one file per dataset |

## Datasets

Each dataset mirrors the platform tables named in the KPI catalogue.

| Dataset | One row per | Columns | Catalogue source |
|---|---|---|---|
| `erp_site_month` | site and month | `org, site, month (YYYY-MM), manhours, fatalities, lti, rwdc, mtc, tri, near_misses, hpi, trainings, persons_trained, inspections, diesel_l, electricity_kwh, water_l, haz_waste_kg, haz_recycled_kg, haz_reused_kg, haz_landfill_kg, nonhaz_waste_kg, effluent_m3, vegetation_m2, noise_db, dust_pm, ohs_status (approved / submitted / missing), ohs_consultations, ohs_referrals, ohs_minor_injuries, ohs_major_injuries, ohs_fatalities, ohs_lost_working_days, ohs_occupational_diseases, ohs_ambulance_items_nok, hr_new_hires, hr_resignations, hr_terminations` | `hse_weekly_reports` (snapshot and ESG rows), `hse_incidents`, `hse_trainings`, `ohs_medical_reports`, `ohs_ambulance_inspections`, `employees.date_of_employment`, `hr_requests` |
| `erp_sites` | site | `as_of (YYYY-MM-DD), org, org_name, sector, site, site_name, site_type, site_start, last_lti_date, open_high_risk, grade_a_to_notify, ca_open, ca_overdue` (+ coordinator counts, unused) | sites, `hse_incidents` (open, grade A, `lenders_notified_at`), `hse_corrective_actions` |
| `erp_workforce` | site, department and staff category | `org, site, site_type, department, staff_category (Direct / Subcontractor / Expatriate), headcount` | `employees` (active) |
| `erp_worker_grievances` | worker grievance | `id, org, site, recorded_on, nature, status (open / in_progress / closed), closed_on` | `hr_grievances` |
| `dd_grievances` | community grievance | `id, org, site, received_on, nature, status (open / closed), deadline, closed_on, escalation_level (1–5), risk (low / medium / high)` | `grievances` (E&S DD Tracker) |
| `dd_env_monitoring` | reading | `org, site, campaign_date, station, parameter, unit, value, limit_min, limit_max` | `env_values` vs `env_parameters.limit_value` |
| `hr_month` | month | `month (YYYY-MM), snapshot_on (YYYY-MM-DD), source, active, active_sites, subcontractors, expatriates, week_ending, sites_reported, sites_expected, new_hires, exits, terminations, transfers, internal_grievances, attendance_clocked, attendance_expected, unmatched_punches, employees_without_division` | Hitech ERP HR dashboard, transcribed monthly into `server/config/hrMonthly.js` |
| `hr_divisions`, `hr_employment`, `hr_gender`, `hr_nationality` | month and category | `month, name, headcount` — each of these four adds up to `hr_month.active` | same |
| `hr_sites`, `hr_departments`, `hr_roles` | month and category | `month, name, headcount` — **truncated at source**: only the rows the ERP screen itemises. The dashboard works the remainder out from `active` and draws it as its own bar | same |
| `targets_factors` | reference | `key, kind, label, value, unit, note` (80% closure target, diesel and grid emission factors) | KPI catalogue |

`site` must be the same code in every dataset: the site filter works across platforms through it.

## Connecting your data

**Export:** produce `data/sample-data.js` (or the JSON files) from one reporting view per dataset, with the columns above.

**API:** in `index.html`, remove the `data/sample-data.js` script and the `dash.start();` line, and load the data instead:

```html
<script>
  fetch('/api/esg-dashboard')               // returns { erp_site_month: [...], erp_sites: [...], ... }
    .then((r) => r.json())
    .then((data) => { window.SK_DATA = data; dash.start(); });
</script>
```

## Filters, clicks and links

- Organisation, site and period (YTD, last 12 months, last full quarter, last full month) apply to every tab.
- Clicking a site in a site chart or in the heatmap filters everything; clicking it again clears the filter.
- Chart buttons switch the view; clicking a legend item hides or shows a series.
- Tabs can be linked directly: `index.html#esg-hse`, `#esg-environment`, `#esg-workforce`, `#esg-communities`.

## Rules applied

- **Comparison window:** YTD vs the same months last year, 12 months vs the 12 before, quarter vs the previous quarter, month vs the previous month. The latest month is the last month in `erp_site_month`.
- **Rates:** LTIFR = LTI × 1,000,000 ÷ manhours, TRIR = TRI × 200,000 ÷ manhours. The safety trajectory is the rolling 12-month rate.
- **Clinic KPIs:** count approved medical reports only.
- **Fatalities:** two registers record deaths — the weekly HSE reports and the monthly medical
  reports — and they do not agree. The card shows the **higher of the two, never the sum**: one
  death recorded in both places is still one death, and adding them would invent a second.
  It is null only when neither register carries the column, so an unreported month reads as
  unknown rather than as a clean record. The card prints what each register said underneath it.
- **Injuries:** counted on two ladders that are never added together. The HSE report classifies
  incidents (recordable, medical-treatment, first-aid); the clinics count every person treated.
  Neither is a subset of the other, which is why 282 treated can sit beside 0 classified.
- **Grievances:** overdue = open past the deadline; escalated = open at level 3 or above (L3–L5); closure rate = closed ÷ received in the period.
- **Carbon:** diesel litres × 0.00268 and grid kWh × 0.000431 tCO₂e (from `targets_factors`).
- **Colours:** red or amber only when the KPI itself calls for it: a fatality, an open risk or overdue item above zero, readings over limits, or a closure rate below the 80% target.

## Embedding in your platform

The simplest route is to host this folder and show `index.html` in an iframe. To build it into a React or Next.js app, port the functions in `js/sk-calcs.js` (plain JavaScript over rows) to TypeScript or to SQL views, and reuse `index.html` and `css/sk.css` for the layout.
