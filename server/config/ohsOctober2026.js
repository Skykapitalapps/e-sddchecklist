// ---------------------------------------------------------------------------
// Occupational health, October 2026, per yard.
//
// Transcribed from the two reports printed out of the Hitech ERP on
// 18 Nov 2026 and handed over as PDFs:
//   medical-2026-10-all-sites.pdf    the consolidated monthly medical report
//   ambulance-2026-10-all-sites.pdf  the ten ambulance inspections
//
// Every column reconciles with the reports' own stated totals: 3,959
// consultations, 1 major injury, 280 minor injuries, 1 fatality, 139
// referrals, and 53 ambulance checklist items needing attention across the
// six yards the medical report names.
//
// The 28 suspected occupational disease cases are given as a company total
// only, with no per-yard split, so they are NOT carried on the rows -- see
// OHS_MONTH_TOTALS. Attributing them to a yard would be inventing a location
// the report does not give.
//
// This is a hand-off, not a connection. When the ERP is reachable from this
// app, read ohs_medical_reports and ohs_ambulance_inspections directly and
// delete this file rather than adding a second month to it by hand.
// ---------------------------------------------------------------------------

const OHS_MONTH = [
  {
    site: "AGBARA-YARD",
    site_name: "Agbara Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 168,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 6,
    ohs_fatalities: 0,
    ohs_referrals: 7,
    ohs_ambulance_items_nok: 8,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "GGE-303KJ"
  },
  {
    site: "AGRIC-ISAWO-YARD",
    site_name: "Agric-Isawo Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 144,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 5,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "AKAEZE-YARD",
    site_name: "Akaeze Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 241,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 23,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "AKURE-YARD",
    site_name: "Akure Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 249,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 4,
    ohs_fatalities: 0,
    ohs_referrals: 9,
    ohs_ambulance_items_nok: 12,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "GGE-305KJ"
  },
  {
    site: "ALA-VILLAGE-YARD",
    site_name: "Ala Village Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 135,
    ohs_major_injuries: 1,
    ohs_minor_injuries: 3,
    ohs_fatalities: 0,
    ohs_referrals: 1,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "BENIN-YARD",
    site_name: "Benin Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 75,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 4,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "EKET-YARD",
    site_name: "Eket Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 11,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 0,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "EKO-AKETE-GEOTECHNICAL-STORE",
    site_name: "Eko Akete Geotechnical Store",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 104,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 7,
    ohs_fatalities: 0,
    ohs_referrals: 6,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "ELEKO-YARD",
    site_name: "Eleko Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 263,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 22,
    ohs_fatalities: 1,
    ohs_referrals: 10,
    ohs_ambulance_items_nok: 1,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "EPE - 933JS"
  },
  {
    site: "ELEKO-REFINERY-YARD",
    site_name: "Eleko/Refinery Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 118,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 12,
    ohs_fatalities: 0,
    ohs_referrals: 14,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "IGBOGBO-YARD",
    site_name: "Igbogbo Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 88,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 8,
    ohs_fatalities: 0,
    ohs_referrals: 1,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "IGBOKODA-YARD",
    site_name: "Igbokoda Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 128,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 12,
    ohs_fatalities: 0,
    ohs_referrals: 10,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "IKOT-ASUA-YARD",
    site_name: "Ikot Asua Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 313,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 10,
    ohs_fatalities: 0,
    ohs_referrals: 1,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "GGE-304KJ"
  },
  {
    site: "IRO-TOWN-YARD",
    site_name: "Iro Town Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 198,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 21,
    ohs_fatalities: 0,
    ohs_referrals: 21,
    ohs_ambulance_items_nok: 4,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "GGE-399MB"
  },
  {
    site: "KATAMI-YARD",
    site_name: "Katami Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 121,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 10,
    ohs_fatalities: 0,
    ohs_referrals: 13,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "EPE-934 JS"
  },
  {
    site: "LAGGA-YARD",
    site_name: "Lagga Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 110,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 13,
    ohs_fatalities: 0,
    ohs_referrals: 2,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "EPE 931 JS"
  },
  {
    site: "MARUWA-PLANT-YARD",
    site_name: "Maruwa Plant Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 639,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 73,
    ohs_fatalities: 0,
    ohs_referrals: 14,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "EPE-932JS"
  },
  {
    site: "OKRIKANG-YARD",
    site_name: "Okrikang Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 175,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 4,
    ohs_fatalities: 0,
    ohs_referrals: 11,
    ohs_ambulance_items_nok: 18,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "EPE930JS"
  },
  {
    site: "SIRIWON-DREDGING-YARD",
    site_name: "Siriwon Dredging Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 639,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 41,
    ohs_fatalities: 0,
    ohs_referrals: 19,
    ohs_ambulance_items_nok: 10,
    ohs_ambulance_items_total: 51,
    ambulance_plate: "KRD 991 BK"
  },
  {
    site: "V-G-C-YARD",
    site_name: "V.G.C. Yard",
    month: "2026-10",
    ohs_status: "approved",
    ohs_consultations: 40,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 2,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  }
];

// Stated in the report with no breakdown behind them. Kept apart from the
// rows above so nothing can quietly attribute them to a yard.
const OHS_MONTH_TOTALS = {
  month: '2026-10',
  reporting_sites: 20,
  occupational_diseases: 28,
  source: 'October 2026 consolidated monthly medical report',
};

module.exports = { OHS_MONTH, OHS_MONTH_TOTALS };
