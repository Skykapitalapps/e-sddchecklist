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

const SITES = NAMES.map(name => ({
  org: ORG,
  org_name: ORG,
  site: codeOf(name),
  site_name: name,
  site_type: siteType(name),
}));

const dupes = SITES.map(s => s.site).filter((c, i, a) => a.indexOf(c) !== i);
if (dupes.length) throw new Error(`Duplicate site codes: ${dupes.join(', ')}`);

// Complete as of the 2026-11-18 reading: the ERP's panel ran out of rows at
// 65, and its headline says "65 active sites". Kept as exports because the
// dashboard shows the caveat when a register is known to be partial.
const COMPLETE = true;
const ESTIMATED_TOTAL = 65;

module.exports = { ORG, NAMES, SITES, codeOf, siteType, COMPLETE, ESTIMATED_TOTAL };
