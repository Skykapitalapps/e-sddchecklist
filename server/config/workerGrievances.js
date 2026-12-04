// ---------------------------------------------------------------------------
// The online worker grievance channel, to November 2026.
//
// Parsed from sky-capital-grievances-2026-12-all-sites.xlsx, exported from the
// Hitech ERP on 4 December 2026.
//
// THIS IS NOT THE COMMUNITY GRIEVANCE REGISTER
// That register is this app's own, lives in Supabase, and records complaints
// from people living along the highway. This is the channel WORKERS use, and
// it is the PS2 worker grievance mechanism. The two are counted separately and
// must never be added together.
//
// IT IS ALSO NOT THE "internal grievances" FIGURE ON THE HR SNAPSHOT
// That one is whatever the weekly HR reports say was logged in the HR system,
// and for November no weekly HR report was filed at all. This is a different
// mechanism with a different denominator, so it is kept in its own file rather
// than written into hrMonthly.js where it would inherit that field's meaning.
//
// IT IS THE SAME REGISTER AS erp_worker_grievances, COUNTED NOT LISTED
// The dashboard already has worker_grievances, worker_grievance_months and
// worker_grievance_sites, all reading `erp_worker_grievances` -- one row per
// grievance, with a site, a status and the day it was recorded. That dataset
// is empty because the ERP is not connected. THIS file is the same register
// seen through an aggregate export: weekly counts, no site, no status, no
// per-record date. It cannot feed those calcs without inventing a site and a
// status for each of the 13, so it feeds its own datasets instead.
//
// WHEN THE ERP IS CONNECTED, DELETE THIS FILE. Do not keep both: the two
// describe the same grievances, and a dashboard reading both would report
// 26 where there were 13.
//
// WHICH MONTH THE LAST WEEK BELONGS TO
// The workbook is weekly, and the week of 2026-11-30 to 2026-12-06
// straddles the two months. Its 10 grievances are counted as November's
// because the workbook's own December total is 0 -- the export was
// taken on 4 December, so December had already begun and had recorded
// nothing, which leaves 2026-11-30 as the only day in that week they
// can have arrived on. It is an inference, which is why it is written down
// here rather than buried in a total.
//
// WHAT NOVEMBER ACTUALLY SAYS, AND WHY IT IS NOT A QUIET MONTH
// 13 grievances. 3 about pay, overtime or deductions in the week to 2026-11-15,
// and then 10 about bullying or unfair treatment on a single day --
// every one of those 10 flagged as urgent danger, every one asking to
// be contacted. 10 of 13 urgent, in a channel that had recorded nothing
// at all for the 10 other weeks in this export, is a cluster and not a
// baseline. Nothing here should be averaged, and a month-on-month line drawn
// through two data points would say nothing true.
//
// The channel records no site, so none of this can be put on a yard.
// ---------------------------------------------------------------------------

// Every week the export covers, exactly as given.
const WG_WEEKS = [
  { week_ending: "2026-09-20", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-09-27", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-10-04", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-10-11", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-10-18", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-10-25", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-11-01", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-11-08", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-11-15", reports: 3, received: 3, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-11-22", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-11-29", reports: 0, received: 0, urgent: 0, asked_contact: 0 },
  { week_ending: "2026-12-06", reports: 10, received: 10, urgent: 10, asked_contact: 10 }
];

// November, assembled from the weeks above by the rule in the header.
const WG_MONTHS = [
  {
    month: "2026-11",
    snapshot_on: "2026-12-04",
    source: "Hitech ERP — online worker grievance channel",
    received: 13,
    urgent: 10,
    asked_contact: 10,
    // Of the 13, how many weeks recorded anything at all.
    weeks_with_any: 2,
    weeks_covered: 5,
    // No site is recorded against an online grievance, so this is company-wide.
    site: null,
  },
];

const WG_CONCERNS = [
  { month: "2026-11", name: "Bullying or unfair treatment", count: 10 },
  { month: "2026-11", name: "Pay, overtime or deductions", count: 3 }
];

function checkWorkerGrievances(months = WG_MONTHS, concerns = WG_CONCERNS) {
  const problems = [];
  months.forEach((m) => {
    const split = concerns.filter((c) => c.month === m.month).reduce((t, c) => t + c.count, 0);
    if (split !== m.received) problems.push(`${m.month}: concerns sum to ${split}, not ${m.received}`);
    if (m.urgent > m.received) problems.push(`${m.month}: ${m.urgent} urgent of only ${m.received} received`);
    if (m.asked_contact > m.received) problems.push(`${m.month}: ${m.asked_contact} contact requests of only ${m.received} received`);
  });
  return problems;
}

module.exports = { WG_WEEKS, WG_MONTHS, WG_CONCERNS, checkWorkerGrievances };
