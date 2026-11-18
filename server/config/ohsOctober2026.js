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


// Where the clinic's cases came from, company-wide. 63 departments totalling
// 3,959, which reconciles exactly with the consultations on the rows above.
// The report gives no per-yard split for this, so it is a company figure and
// is labelled as one wherever it is shown.
const OHS_DEPARTMENTS = [
  {
    name: "CRCP",
    cases: 185
  },
  {
    name: "Construction",
    cases: 232
  },
  {
    name: "Recycler",
    cases: 18
  },
  {
    name: "Laboratory",
    cases: 186
  },
  {
    name: "Batching Plant",
    cases: 246
  },
  {
    name: "Administration",
    cases: 164
  },
  {
    name: "Quantity Survey",
    cases: 28
  },
  {
    name: "Light Vehicle",
    cases: 111
  },
  {
    name: "Electrical",
    cases: 78
  },
  {
    name: "Plant",
    cases: 337
  },
  {
    name: "Survey",
    cases: 129
  },
  {
    name: "Safety",
    cases: 215
  },
  {
    name: "Earth Moving",
    cases: 153
  },
  {
    name: "Store",
    cases: 132
  },
  {
    name: "Steel/Rebar",
    cases: 173
  },
  {
    name: "Security",
    cases: 99
  },
  {
    name: "Welding/Fabrication",
    cases: 265
  },
  {
    name: "Dredging",
    cases: 172
  },
  {
    name: "Carpenter",
    cases: 137
  },
  {
    name: "Iron bender",
    cases: 109
  },
  {
    name: "Bridge",
    cases: 93
  },
  {
    name: "Mason",
    cases: 88
  },
  {
    name: "Concrete/Precast",
    cases: 83
  },
  {
    name: "Driver",
    cases: 76
  },
  {
    name: "Labour",
    cases: 73
  },
  {
    name: "Workshop",
    cases: 54
  },
  {
    name: "Pipe factory",
    cases: 51
  },
  {
    name: "Engineer",
    cases: 37
  },
  {
    name: "operator",
    cases: 26
  },
  {
    name: "ITB",
    cases: 20
  },
  {
    name: "Painting",
    cases: 16
  },
  {
    name: "Asphalt",
    cases: 15
  },
  {
    name: "Shinning Light Contractor workers",
    cases: 12
  },
  {
    name: "Cleaner",
    cases: 12
  },
  {
    name: "Iron bending",
    cases: 12
  },
  {
    name: "Time Keeper",
    cases: 11
  },
  {
    name: "Scalfolding",
    cases: 11
  },
  {
    name: "Nigerian Police Force",
    cases: 8
  },
  {
    name: "Painter",
    cases: 7
  },
  {
    name: "Federal Ministry Staffs",
    cases: 6
  },
  {
    name: "Piling Yard",
    cases: 6
  },
  {
    name: "Jack Hammer",
    cases: 6
  },
  {
    name: "Sub-Contractor",
    cases: 6
  },
  {
    name: "Checker",
    cases: 6
  },
  {
    name: "Peekaim Contractor Workers",
    cases: 5
  },
  {
    name: "OLUAE Contractor Workers",
    cases: 5
  },
  {
    name: "Contractor",
    cases: 5
  },
  {
    name: "Sub Contractors- Jel Jubril",
    cases: 5
  },
  {
    name: "New JCB",
    cases: 5
  },
  {
    name: "Plumber",
    cases: 5
  },
  {
    name: "Community",
    cases: 4
  },
  {
    name: "Subcontractor",
    cases: 3
  },
  {
    name: "Ministry",
    cases: 3
  },
  {
    name: "Tower crane",
    cases: 3
  },
  {
    name: "Office Assistant",
    cases: 3
  },
  {
    name: "Cost controlll",
    cases: 2
  },
  {
    name: "Police",
    cases: 1
  },
  {
    name: "Architect",
    cases: 1
  },
  {
    name: "Contech",
    cases: 1
  },
  {
    name: "Soil Test",
    cases: 1
  },
  {
    name: "Geo Tech",
    cases: 1
  },
  {
    name: "Paver",
    cases: 1
  },
  {
    name: "Plumbing",
    cases: 1
  }
];

// What the clinic treated, company-wide. 57 conditions totalling 3,775
// against 3,959 consultations: the report's own list does not account for
// every visit, and the 184 it leaves out are shown as "not itemised" rather
// than quietly folded into the largest bar.
const OHS_CONDITIONS = [
  {
    name: "Upper respiratory tract infection (URTI)",
    cases: 527
  },
  {
    name: "Body pains",
    cases: 1005
  },
  {
    name: "Malaria / Enteric Fever",
    cases: 967
  },
  {
    name: "Gastroenteritis",
    cases: 177
  },
  {
    name: "Peptic ulcer disease",
    cases: 241
  },
  {
    name: "Hypertension",
    cases: 242
  },
  {
    name: "Minor injuries",
    cases: 86
  },
  {
    name: "Dermatitis",
    cases: 55
  },
  {
    name: "Headache/Stress",
    cases: 49
  },
  {
    name: "Eye Irritation",
    cases: 34
  },
  {
    name: "Allergic/skin Reaction Reactions",
    cases: 31
  },
  {
    name: "Malaise",
    cases: 28
  },
  {
    name: "Routine blood pressure check",
    cases: 27
  },
  {
    name: "Routine check up",
    cases: 23
  },
  {
    name: "sprain/strain",
    cases: 21
  },
  {
    name: "Occular irritation,puritis and pain",
    cases: 18
  },
  {
    name: "Skin allergy/skin rashes/skin reaction",
    cases: 16
  },
  {
    name: "Referral",
    cases: 14
  },
  {
    name: "Allergy",
    cases: 13
  },
  {
    name: "Otitis media",
    cases: 12
  },
  {
    name: "Furuncle/Boil",
    cases: 12
  },
  {
    name: "Insomnia",
    cases: 11
  },
  {
    name: "Skin infection",
    cases: 11
  },
  {
    name: "Routine FBS check",
    cases: 10
  },
  {
    name: "Headache",
    cases: 10
  },
  {
    name: "Stomatitis",
    cases: 10
  },
  {
    name: "Eye itching",
    cases: 9
  },
  {
    name: "Diabetes mellitus",
    cases: 9
  },
  {
    name: "Wound dressing",
    cases: 9
  },
  {
    name: "Allergy, Eye Irritation & Skin Infection",
    cases: 8
  },
  {
    name: "Drug refill ( Hypertension/Diabetes)",
    cases: 8
  },
  {
    name: "Toothache",
    cases: 8
  },
  {
    name: "High blood pressure",
    cases: 7
  },
  {
    name: "Skin conditions",
    cases: 6
  },
  {
    name: "Anti hypertensive drug refill",
    cases: 5
  },
  {
    name: "Boil",
    cases: 5
  },
  {
    name: "Conjunctivitis",
    cases: 5
  },
  {
    name: "Arthritis",
    cases: 5
  },
  {
    name: "Diabetes",
    cases: 4
  },
  {
    name: "Skin/Eye Irritations",
    cases: 4
  },
  {
    name: "Eye related issues",
    cases: 4
  },
  {
    name: "Vital Sign Check",
    cases: 4
  },
  {
    name: "Follow up care",
    cases: 4
  },
  {
    name: "Cellulitis",
    cases: 4
  },
  {
    name: "Hemorrhoid/Anal fissure",
    cases: 3
  },
  {
    name: "Foreign body in the eye",
    cases: 2
  },
  {
    name: "hernia",
    cases: 2
  },
  {
    name: "Wound Infection",
    cases: 1
  },
  {
    name: "Typhoid",
    cases: 1
  },
  {
    name: "Diabetic Mellitus",
    cases: 1
  },
  {
    name: "Fungal Infection",
    cases: 1
  },
  {
    name: "Photokeratitis",
    cases: 1
  },
  {
    name: "Witlow",
    cases: 1
  },
  {
    name: "Hypoglycemia",
    cases: 1
  },
  {
    name: "fracture",
    cases: 1
  },
  {
    name: "Paronychia",
    cases: 1
  },
  {
    name: "Furuncle",
    cases: 1
  }
];

module.exports = { OHS_MONTH, OHS_MONTH_TOTALS, OHS_DEPARTMENTS, OHS_CONDITIONS };
