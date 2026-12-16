// ---------------------------------------------------------------------------
// Occupational health, November 2026, per yard.
//
// Parsed from what the Hitech ERP produced for November and handed over:
//   medical-2026-11-all-sites.pdf       the consolidated monthly medical report
//   medical-2026-11-okrikang-yard.pdf   Okrikang Yard's own report
//   medical-2026-11-ikot-asua-yard.pdf  Ikot Asua Yard's own report
//   sky-capital-ambulance-2026-11-all-sites.xlsx  the ambulance inspections
//
// Nothing here was typed by hand, and the build refuses to write unless every
// source agrees with itself and with the others:
//
//   the medical rows reconcile with its stated 3485 consultations,
//   2 major injuries, 307 minor injuries, 0 fatalities and 185 referrals
//   across 17 reporting sites;
//
//   the 10 ambulance inspections sum to 27 items needing attention out
//   of 510 checked, which is what the workbook's own November row says
//   (10 inspections, 510 checked, 483 OK, 27 needing attention), and what
//   the medical report says in prose (27);
//
//   the yards the workbook flags are exactly the yards the medical report
//   names -- Akure Yard, Iro Town Yard, Okrikang Yard, Siriwon Dredging Yard -- so the
//   two agreeing on 27 is not a coincidence of arithmetic;
//
//   and both per-yard PDFs match the roll-up's rows for their own yard, down
//   to the ambulance sentence in their prose.
//
// ONE YARD IS HERE WITHOUT A MEDICAL REPORT
// Lagga Yard had its ambulance inspected in November but filed no
// medical report. Its medical columns are null and its status is
// "ambulance_only", so it is counted in the ambulance figures and in nothing
// else. Giving it zeros would have put a yard on the Health tab whose clinic
// appears to have seen nobody all month.
//
// WHAT IS STILL COMPANY-WIDE AND CARRIED ON NO ROW
// Departments and conditions are given company-wide in the report with no
// per-yard split, so they carry a month and nothing else. Suspected
// occupational disease is the same, and lives in OHS_MONTH_TOTALS.
//
// THE CONDITIONS ADD UP TO MORE THAN THE VISITS, AND THAT IS THE SOURCE
// The departmental breakdown sums to 3485, exactly the consultation count, so it
// is a complete split. The conditions sum to 3559, which is 74 MORE than
// the 3485 visits -- a visit can be logged against more than one condition,
// and the report also carries the same condition under several spellings
// ("Otitis media" and "? Otitis media", "Toothache" and "Tooth ache",
// "Minor injury" and "Minor injuries"). October ran the other way and was
// short of its consultations. Both are left exactly as the report has them:
// merging the spellings would be editing a clinical record from a spreadsheet.
//
// The chart does fold ONE kind of difference, and only in the drawing: a name
// that differs from another by capitalisation alone, which is how October's
// "Hypertension" and November's "HYPERTENSION" came to draw two half-height
// bars for one condition. That joins nothing the report distinguishes --
// "? Otitis media" still stands apart from "Otitis media", because the
// question mark is the clinician's and not a typing slip. The rows here are
// untouched either way.
//
// ONE YARD'S PROSE CONTRADICTS ITS OWN TABLE
// Of Siriwon Dredging Yard the report's narrative says "There is major
// injuries recorded within the period of this report, however, the rate of
// workers that visited clinic with the complaints of URTI and BURNS increased
// significantly". Its own site-by-site table gives that yard 0 major
// injuries, and the company roll-up of 2 is attributed entirely to Agbara
// Yard. The table is what is recorded here, because it is the structured
// figure the roll-up is built from and it agrees with the total.
//
// The sentence most likely dropped a "no" -- the neighbouring yard's line
// reads "Nil major injury in the month of November", and the "however" that
// follows only turns against a negative first clause. But that is a reading,
// not a source, so the contradiction is written down here rather than
// resolved silently. It is worth putting to the contractor: if the prose is
// right, two major injuries are missing from the table and from every figure
// on this dashboard that counts them.
//
// THE AMBULANCE PROGRAMME IS TWO MONTHS OLD
// The workbook's twelve-month trend shows 10 months with no inspection sent
// at all, then 10 in October and 10 in November. The same 10 yards
// both months. Read the month-on-month improvement (53 items down to 27)
// against that: it is two readings, not a trend, and it covers 10 of the
// 65 yards on the register.
//
// Plates are not in the ambulance workbook, which identifies vehicles by yard
// only, so they are null here. October's reports named them.
//
// This is a hand-off, not a connection. When the ERP is reachable from this
// app, read ohs_medical_reports and ohs_ambulance_inspections directly and
// delete this file rather than adding a third month to it by hand.
// ---------------------------------------------------------------------------

//
// Lagga Yard, ajoute le 2026-12-16.
//
// Source : medical-lagga-yard-2026-10.pdf, le rapport mensuel par chantier
// remis par le proprietaire. ATTENTION : la page de titre de ce document porte
// "OCTOBER MONTHLY REPORT", et ses chiffres sont deja enregistres a l identique
// dans ohsOctober2026.js, ou ils proviennent du rapport consolide tous sites
// (110 consultations, 0 majeure, 13 mineures, 0 deces, 2 referes).
//
// Le proprietaire a ete averti de cette duplication et a confirme le
// 2026-12-16 que le releve est le meme pour les deux mois. Ces 110
// consultations comptent donc deux fois dans l historique, une fois par mois,
// et ce n est pas une erreur de saisie : c est une decision documentee.
// Si l ERP devient lisible, c est lui qui tranche.
//
// Lagga etait jusqu ici "ambulance_only" en novembre : seule la verification
// ambulance avait ete remise. Les 51 points de checklist et le 0 defaut qui y
// figuraient deja concordent avec la phrase du rapport ("ambulance is in good
// shape and all checklist in order") et n ont pas ete modifies. La plaque reste
// nulle : ce document ne la donne pas, meme si octobre la connait.
//
// Les departements totalisent 110, exactement les consultations, comme le veut
// la regle du mois. Les pathologies totalisent 119 : une consultation porte
// souvent deux diagnostics. Octobre est a 95,4 % des consultations et novembre
// a 102,1 %, donc 108 % est dans la plage. Ne jamais afficher les pathologies
// en pourcentage des consultations.
//
// Deux libelles ont ete rattaches a une ligne existante plutot que dupliques :
//   "Hypertension"   -> HYPERTENSION  (meme mot, casse differente)
//   "Cost controlll" -> Cost Control  (faute de frappe a trois L dans la source)
// Nouveaux libelles : New JCB, Cost Control, Hypoglycemia.
//
const OHS_MONTH = [
  {
    site: "AGBARA-YARD",
    site_name: "Agbara Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 183,
    ohs_major_injuries: 2,
    ohs_minor_injuries: 10,
    ohs_fatalities: 0,
    ohs_referrals: 13,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "AKAEZE-YARD",
    site_name: "Akaeze Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 140,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 14,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "AKURE-YARD",
    site_name: "Akure Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 202,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 6,
    ohs_fatalities: 0,
    ohs_referrals: 12,
    ohs_ambulance_items_nok: 11,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "ALA-VILLAGE-YARD",
    site_name: "Ala Village Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 125,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 2,
    ohs_fatalities: 0,
    ohs_referrals: 5,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "BENIN-YARD",
    site_name: "Benin Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 115,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 9,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "EKET-YARD",
    site_name: "Eket Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 10,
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
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 172,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 14,
    ohs_fatalities: 0,
    ohs_referrals: 7,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "ELEKO-YARD",
    site_name: "Eleko Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 185,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 12,
    ohs_fatalities: 0,
    ohs_referrals: 9,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "ELEKO-REFINERY-YARD",
    site_name: "Eleko/Refinery Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 182,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 12,
    ohs_fatalities: 0,
    ohs_referrals: 18,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "IGBOGBO-YARD",
    site_name: "Igbogbo Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 68,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 6,
    ohs_fatalities: 0,
    ohs_referrals: 2,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "IKOT-ASUA-YARD",
    site_name: "Ikot Asua Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 224,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 9,
    ohs_fatalities: 0,
    ohs_referrals: 4,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "IRO-TOWN-YARD",
    site_name: "Iro Town Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 164,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 16,
    ohs_fatalities: 0,
    ohs_referrals: 42,
    ohs_ambulance_items_nok: 3,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "KATAMI-YARD",
    site_name: "Katami Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 138,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 16,
    ohs_fatalities: 0,
    ohs_referrals: 15,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "MARUWA-PLANT-YARD",
    site_name: "Maruwa Plant Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 737,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 103,
    ohs_fatalities: 0,
    ohs_referrals: 23,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "OKRIKANG-YARD",
    site_name: "Okrikang Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 154,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 8,
    ohs_fatalities: 0,
    ohs_referrals: 10,
    ohs_ambulance_items_nok: 2,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "SIRIWON-DREDGING-YARD",
    site_name: "Siriwon Dredging Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 630,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 67,
    ohs_fatalities: 0,
    ohs_referrals: 25,
    ohs_ambulance_items_nok: 11,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  },
  {
    site: "V-G-C-YARD",
    site_name: "V.G.C. Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 56,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 3,
    ohs_fatalities: 0,
    ohs_referrals: 0,
    ohs_ambulance_items_nok: null,
    ohs_ambulance_items_total: null,
    ambulance_plate: null
  },
  {
    site: "LAGGA-YARD",
    site_name: "Lagga Yard",
    month: "2026-11",
    ohs_status: "approved",
    ohs_consultations: 110,
    ohs_major_injuries: 0,
    ohs_minor_injuries: 13,
    ohs_fatalities: 0,
    ohs_referrals: 2,
    ohs_ambulance_items_nok: 0,
    ohs_ambulance_items_total: 51,
    ambulance_plate: null
  }
];

const OHS_MONTH_TOTALS = {
  month: "2026-11",
  reporting_sites: 18,
  occupational_diseases: 0,
  // Stated company-wide by both sources, and equal to the sum of the per-yard
  // rows below. Kept because October has no per-yard ambulance total of its
  // own, and because a stated figure that matches a derived one is worth more
  // than either alone.
  ambulance_items_nok: 27,
  ambulance_items_checked: 510,
  ambulance_items_ok: 483,
  ambulance_inspections_sent: 10,
  ambulance_sites_flagged: "Akure Yard, Iro Town Yard, Okrikang Yard, Siriwon Dredging Yard",
  source: "November 2026 consolidated monthly medical report; ambulance inspection workbook"
};

const OHS_DEPARTMENTS = [
  { month: "2026-11", name: "CRCP", cases: 213 },
  { month: "2026-11", name: "Construction", cases: 169 },
  { month: "2026-11", name: "Recycler", cases: 11 },
  { month: "2026-11", name: "Laboratory", cases: 139 },
  { month: "2026-11", name: "Batching Plant", cases: 197 },
  { month: "2026-11", name: "Administration", cases: 184 },
  { month: "2026-11", name: "Quantity Survey", cases: 32 },
  { month: "2026-11", name: "Light Vehicle", cases: 94 },
  { month: "2026-11", name: "Electrical", cases: 49 },
  { month: "2026-11", name: "Plant", cases: 319 },
  { month: "2026-11", name: "Survey", cases: 162 },
  { month: "2026-11", name: "Safety", cases: 198 },
  { month: "2026-11", name: "Earth Moving", cases: 111 },
  { month: "2026-11", name: "Store", cases: 118 },
  { month: "2026-11", name: "Steel/Rebar", cases: 248 },
  { month: "2026-11", name: "Security", cases: 84 },
  { month: "2026-11", name: "Welding/Fabrication", cases: 254 },
  { month: "2026-11", name: "Carpenter", cases: 166 },
  { month: "2026-11", name: "Dredging", cases: 150 },
  { month: "2026-11", name: "Mason", cases: 100 },
  { month: "2026-11", name: "Concrete/Precast", cases: 73 },
  { month: "2026-11", name: "Driver", cases: 70 },
  { month: "2026-11", name: "Labour", cases: 60 },
  { month: "2026-11", name: "Workshop", cases: 49 },
  { month: "2026-11", name: "Engineer", cases: 37 },
  { month: "2026-11", name: "Asphalt", cases: 32 },
  { month: "2026-11", name: "Iron bending", cases: 30 },
  { month: "2026-11", name: "Pipe factory", cases: 27 },
  { month: "2026-11", name: "Operator", cases: 23 },
  { month: "2026-11", name: "Iron bender", cases: 18 },
  { month: "2026-11", name: "Cleaner", cases: 14 },
  { month: "2026-11", name: "Scalfolding", cases: 14 },
  { month: "2026-11", name: "Jack hammer", cases: 13 },
  { month: "2026-11", name: "Painting", cases: 11 },
  { month: "2026-11", name: "Shinning Light Contractor workers", cases: 10 },
  { month: "2026-11", name: "Welder", cases: 10 },
  { month: "2026-11", name: "Peekaim Contractor Workers", cases: 8 },
  { month: "2026-11", name: "Piling yard", cases: 8 },
  { month: "2026-11", name: "Tower crane", cases: 8 },
  { month: "2026-11", name: "Bridge", cases: 8 },
  { month: "2026-11", name: "Concrete", cases: 7 },
  { month: "2026-11", name: "Sub-Contractor", cases: 7 },
  { month: "2026-11", name: "Contractor", cases: 5 },
  { month: "2026-11", name: "ITB", cases: 5 },
  { month: "2026-11", name: "Sub Contractors- Jel Jubril", cases: 5 },
  { month: "2026-11", name: "Nigerian Police Force", cases: 4 },
  { month: "2026-11", name: "Diesel Clerk", cases: 3 },
  { month: "2026-11", name: "Accountant", cases: 3 },
  { month: "2026-11", name: "Time keeper", cases: 3 },
  { month: "2026-11", name: "Office Assistant", cases: 3 },
  { month: "2026-11", name: "Pilling", cases: 3 },
  { month: "2026-11", name: "Plumbing", cases: 3 },
  { month: "2026-11", name: "Federal Ministry Staffs", cases: 2 },
  { month: "2026-11", name: "OLUAE Contractor Workers", cases: 2 },
  { month: "2026-11", name: "Foreman", cases: 2 },
  { month: "2026-11", name: "Soil test", cases: 2 },
  { month: "2026-11", name: "Geo tech", cases: 2 },
  { month: "2026-11", name: "Ministry", cases: 2 },
  { month: "2026-11", name: "MULTIROAD Workers", cases: 1 },
  { month: "2026-11", name: "Contech", cases: 1 },
  { month: "2026-11", name: "Project Manager", cases: 1 },
  { month: "2026-11", name: "Acc", cases: 1 },
  { month: "2026-11", name: "New JCB", cases: 5 },
  { month: "2026-11", name: "Cost Control", cases: 2 },
];

const OHS_CONDITIONS = [
  { month: "2026-11", name: "Upper respiratory tract infection (URTI)", cases: 493 },
  { month: "2026-11", name: "Body pains", cases: 775 },
  { month: "2026-11", name: "Malaria / Enteric Fever", cases: 1027 },
  { month: "2026-11", name: "Gastroenteritis", cases: 157 },
  { month: "2026-11", name: "Peptic ulcer disease", cases: 234 },
  { month: "2026-11", name: "HYPERTENSION", cases: 190 },
  { month: "2026-11", name: "Minor injury", cases: 109 },
  { month: "2026-11", name: "Headache/Stress", cases: 73 },
  { month: "2026-11", name: "Eye irritation", cases: 52 },
  { month: "2026-11", name: "SKIN RASHES/SKIN REACTION/ALLERGY", cases: 51 },
  { month: "2026-11", name: "Routine check up", cases: 50 },
  { month: "2026-11", name: "Dermatitis", cases: 46 },
  { month: "2026-11", name: "BP check", cases: 36 },
  { month: "2026-11", name: "Arthritis", cases: 36 },
  { month: "2026-11", name: "Routine blood pressure check", cases: 27 },
  { month: "2026-11", name: "Referral", cases: 23 },
  { month: "2026-11", name: "Diabetes mellitus", cases: 21 },
  { month: "2026-11", name: "Allergic/skin Reaction Reactions", cases: 19 },
  { month: "2026-11", name: "Conjunctivitis", cases: 21 },
  { month: "2026-11", name: "Skin infection", cases: 14 },
  { month: "2026-11", name: "Urinary tract infection", cases: 14 },
  { month: "2026-11", name: "Otitis media", cases: 15 },
  { month: "2026-11", name: "Allergy, Eye Irritation & Skin Infection", cases: 11 },
  { month: "2026-11", name: "Pneumonia(LRTI)", cases: 11 },
  { month: "2026-11", name: "Skin reaction", cases: 10 },
  { month: "2026-11", name: "Vital sign", cases: 10 },
  { month: "2026-11", name: "Minor injuries", cases: 22 },
  { month: "2026-11", name: "Malaise", cases: 9 },
  { month: "2026-11", name: "Routine FBS check", cases: 8 },
  { month: "2026-11", name: "Headache", cases: 8 },
  { month: "2026-11", name: "? Otitis media", cases: 8 },
  { month: "2026-11", name: "Wound dressing", cases: 8 },
  { month: "2026-11", name: "Insomnia", cases: 8 },
  { month: "2026-11", name: "Drug Refill", cases: 7 },
  { month: "2026-11", name: "Furuncle/Boil", cases: 7 },
  { month: "2026-11", name: "Allergy", cases: 6 },
  { month: "2026-11", name: "Appendicitis", cases: 6 },
  { month: "2026-11", name: "Stomatitis", cases: 5 },
  { month: "2026-11", name: "Allergies/Irritations", cases: 4 },
  { month: "2026-11", name: "Toothache", cases: 4 },
  { month: "2026-11", name: "Cellulitis", cases: 4 },
  { month: "2026-11", name: "Cataract", cases: 4 },
  { month: "2026-11", name: "Hemorrhoid", cases: 4 },
  { month: "2026-11", name: "Anti hypertensive drug refill", cases: 3 },
  { month: "2026-11", name: "Athletic food", cases: 3 },
  { month: "2026-11", name: "Hernia", cases: 3 },
  { month: "2026-11", name: "Eye itching", cases: 2 },
  { month: "2026-11", name: "Fungal Infection", cases: 2 },
  { month: "2026-11", name: "Asthma", cases: 2 },
  { month: "2026-11", name: "Follow Up", cases: 2 },
  { month: "2026-11", name: "Syncope attack", cases: 2 },
  { month: "2026-11", name: "DIABETES", cases: 1 },
  { month: "2026-11", name: "Skin rashes", cases: 1 },
  { month: "2026-11", name: "Hypertensive Urgency", cases: 1 },
  { month: "2026-11", name: "Abdominal pain", cases: 1 },
  { month: "2026-11", name: "Dysmenohrea", cases: 1 },
  { month: "2026-11", name: "Typhoid", cases: 1 },
  { month: "2026-11", name: "Foreign body in the eye", cases: 1 },
  { month: "2026-11", name: "Tooth ache", cases: 1 },
  { month: "2026-11", name: "Witlow", cases: 1 },
  { month: "2026-11", name: "? Lumbar Spondylosis", cases: 1 },
  { month: "2026-11", name: "Hydrocele", cases: 1 },
  { month: "2026-11", name: "Hypoglycemia", cases: 1 },
];

module.exports = { OHS_MONTH, OHS_MONTH_TOTALS, OHS_DEPARTMENTS, OHS_CONDITIONS };
