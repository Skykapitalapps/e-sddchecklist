// ---------------------------------------------------------------------------
// Hitech's sites — the register the Global ESG Dashboard reports on.
//
// All 65 of them, read off the ERP's own "Headcount by site" panel in the
// screen recording of 2026-11-18: the panel was scrolled from rank 1 to rank
// 65 and the list ends there, which is what makes this list complete where the
// earlier one was not. The ranks were contiguous and the counts strictly
// non-increasing, so no row was missed between frames.
//
// It replaces a 55-name list transcribed from the 2026-11-17 recording, which
// was cut off at both ends. Every one of those 55 appears here except "Plant",
// which is a division in the ERP and not a site at all.
//
// This is still a transcription, not a connection: the ERP holds the real
// register (public.sites: code, name, state, segment, active) in its own
// Supabase project. When this app is given access to it, read the sites from
// there and delete this file rather than letting the two drift apart.
//
// `type` is only set where the name itself says so. Everything else is left as
// a plain yard rather than guessed at.
// ---------------------------------------------------------------------------

const ORG = 'Hitech Construction';

// Alphabetical, which is not the order the ERP shows them in -- that panel
// ranks by headcount. The headcounts live in hrMonthly.js, because they change
// every month and these names do not.
const NAMES = [
  'Abuja Office',
  'Abuja Quarry',
  'Abuja Yard',
  'Afaha Aket Yard',
  'Agbara Yard',
  'Agerige Yard',
  'Agric-Isawo Yard',
  'Akaeze Yard',
  'Akure Yard',
  'Ala Village Yard',
  'Asphalt Laying',
  'Asphalt Plant - Agbara',
  'Asphalt Plant - Ibadan',
  'Atan Yard',
  'Awi Yard',
  'Ayetoro Yard',
  'Azuri Tower Head Office',
  'Benin Yard',
  'Binji Yard',
  'Bridges & Structures 1',
  'Bridges & Structures 2',
  'Bridges & Structures 2 - Eleko',
  'Bridges & Structures 3',
  'Calabar Quarry',
  'Concrete Batching Plant - Eko Atlantic',
  'Daliyan Yard',
  'Eket Yard',
  'Eko Akete Geotechnical Store',
  'Eko Akete Piling Yard',
  'Eko Akete Seaside Yard',
  'Eko Akete Tower Crane Yard',
  'Eko Atlantic Plant Yard',
  'Electrical',
  'Eleko Yard',
  'Eleko/Refinery Yard',
  'Gamde Yard',
  'Geotechnical (Architecture)',
  'Gombe Yard',
  'Igbogbo Yard',
  'Igbokoda Yard',
  'Ikot Asua Yard',
  'Ikot Inyang Esuk Yard',
  'Iro Town Yard',
  'Jere Quarry',
  'Jere Yard',
  'Katami Yard',
  'Lagga Yard',
  'Maruwa Auto Workshop',
  'Maruwa Plant Yard',
  'Maruwa Yard',
  'Nwaniba Dredging Yard',
  'Ode-Omi Yard',
  'Odukpani Yard',
  'Okobo Yard',
  'Okrikang Yard',
  'Ore Quarry',
  'Refinery Yard',
  'Sagamu Yard',
  'Siriwon Batching Plant',
  'Siriwon Dredging Yard',
  'Siriwon Yard',
  'Urua Okok Yard',
  'V.G.C. Yard',
  'Wali Yard',
  'Welding & Fabrication Yard',
];

const siteType = name =>
  /quarry/i.test(name) ? 'Quarry'
  : /plant/i.test(name) ? 'Plant'
  : /dredging/i.test(name) ? 'Dredging'
  : 'Yard';

// A stable short code per yard, for the dashboard's `site` key. Derived from
// the name so it cannot drift, and checked for collisions below.
const codeOf = name => name
  .normalize('NFKD')
  .replace(/[^A-Za-z0-9]+/g, ' ')
  .trim()
  .split(' ')
  .map(w => w.toUpperCase())
  .join('-')
  .slice(0, 40);

// ---------------------------------------------------------------------------
// Where each yard sits, from LCCH_SBSH_Yards.pdf (the ERP place map,
// 20 Nov 2026). The map lists 23 yards across two highways; 21 match a code
// below.
//
// One of the map's entries is deliberately NOT placed:
//   "Affah Atai" (5A - Akwa Ibom) is close to AFAHA-AKET-YARD but spelled
//     differently, with no second source to settle it.
// Attributing a death, or a yard's whole safety record, to a highway section
// on a 75%-confident name match is not a trade this register makes. The
// Eleko case was settled the only way it could be: by asking the owner.
//
// The remaining 44 yards have no project because nothing in this app knows it:
// map_features holds road alignments, not yards. The ERP's own register does
// (public.sites: state, segment) -- read it from there rather than inferring a
// highway from a town name. Ogun State sits on BOTH corridors, which is where
// guessing would go wrong first.
// ---------------------------------------------------------------------------
const PLACE_MAP = {
  'BRIDGES-STRUCTURES-1': ['LCCH', '1A - Victoria Island'],
  'MARUWA-YARD': ['LCCH', '1A - Victoria Island'],
  // The map says "Eko Akete Crane Yard"; the register's only crane yard in
  // that locality is the tower crane yard.
  'EKO-AKETE-TOWER-CRANE-YARD': ['LCCH', '1B - Eko Akete'],
  'EKO-AKETE-SEASIDE-YARD': ['LCCH', '1B - Eko Akete'],
  'ELEKO-REFINERY-YARD': ['LCCH', '1C - Eleko'],
  // Place sur dire du proprietaire, 16 decembre 2026: interroge sur les deux
  // entrees Eleko du registre, il a confirme qu ELEKO-YARD appartient a la
  // meme section que ELEKO-REFINERY-YARD. C est la seconde source que la
  // note ci-dessus attendait, et elle rattache enfin le deces d octobre a
  // une section: sans elle aucun filtre de section ne pouvait l atteindre.
  'ELEKO-YARD': ['LCCH', '1C - Eleko'],
  'BRIDGES-STRUCTURES-2': ['LCCH', '2 - Bridges & Structures'],
  'BRIDGES-STRUCTURES-3': ['LCCH', '2 - Bridges & Structures'],
  'BRIDGES-STRUCTURES-2-ELEKO': ['LCCH', '2 - Bridges & Structures'],
  'SIRIWON-YARD': ['LCCH', '2B - Siriwon'],
  'IKOT-ASUA-YARD': ['LCCH', '3A - Uyo'],
  'IKOT-INYANG-ESUK-YARD': ['LCCH', '3A - Uyo'],
  'AWI-YARD': ['LCCH', '3B - Calabar'],
  'OKRIKANG-YARD': ['LCCH', '3B - Calabar'],
  'ODE-OMI-YARD': ['LCCH', '4A - Ogun'],
  'IGBOKODA-YARD': ['LCCH', '4B - Ondo'],
  'KATAMI-YARD': ['SBSH', '1A - Sokoto'],
  'LAGGA-YARD': ['SBSH', '2 - Kebbi'],
  'AGBARA-YARD': ['SBSH', '3A - Agbara'],
  'ASPHALT-PLANT-AGBARA': ['SBSH', '3A - Agbara'],
  'ATAN-YARD': ['SBSH', '3A - Agbara'],
  'AYETORO-YARD': ['SBSH', '3B - Ayetoro'],
};

// The full names the two highways are reported under.
const PROJECTS = {
  LCCH: 'Lagos-Calabar Coastal Road',
  SBSH: 'Sokoto-Badagry Super Highway',
};

// On the map, not yet matched to a yard code.
const UNPLACED_ON_MAP = ['Eleko Section 1C', 'Affah Atai'];

const SITES = NAMES.map(name => {
  const site = codeOf(name);
  const placed = PLACE_MAP[site] || null;
  return {
    org: ORG,
    org_name: ORG,
    site,
    site_name: name,
    site_type: siteType(name),
    // null, not a guess: a yard with no project is shown as unplaced rather
    // than quietly filed under whichever highway its town is nearest.
    project: placed ? placed[0] : null,
    project_name: placed ? PROJECTS[placed[0]] : null,
    section: placed ? placed[1] : null,
  };
});

// A code in the place map that is not a real yard would silently place nothing.
const stray = Object.keys(PLACE_MAP).filter(c => !SITES.some(s => s.site === c));
if (stray.length) throw new Error(`Place map refers to unknown sites: ${stray.join(', ')}`);

const dupes = SITES.map(s => s.site).filter((c, i, a) => a.indexOf(c) !== i);
if (dupes.length) throw new Error(`Duplicate site codes: ${dupes.join(', ')}`);

// Complete as of the 2026-11-18 reading: the ERP's panel ran out of rows at
// 65, and its headline says "65 active sites". Kept as exports because the
// dashboard shows the caveat when a register is known to be partial.
const COMPLETE = true;
const ESTIMATED_TOTAL = 65;

module.exports = { PLACE_MAP, PROJECTS, UNPLACED_ON_MAP, ORG, NAMES, SITES, codeOf, siteType, COMPLETE, ESTIMATED_TOTAL };
