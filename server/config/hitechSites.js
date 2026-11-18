// ---------------------------------------------------------------------------
// Hitech's yards — the site register the Global ESG Dashboard reports on.
//
// Transcribed from the "All sites" list in the Skykapital ERP, frame by frame
// from the screen recording of 2026-11-17 (Desktop\Enregistrement 2026-11-17
// 172518.mp4). The recording stops with "Wali Yard" half visible and the
// scrollbar not quite at the end, so anything after it is NOT in this list.
//
// This is a transcription, not a connection: the ERP holds the real register
// (public.sites: code, name, state, segment, active) in its own Supabase
// project. When this app is given access to it, read the sites from there and
// delete this file rather than letting the two drift apart.
//
// `type` is only set where the name itself says so (Quarry, Plant). Everything
// else is left as a plain site rather than guessed at.
// ---------------------------------------------------------------------------

const ORG = 'Hitech Construction';

// INCOMPLETE, and knowingly so. The recording opens with the list already
// scrolled about four rows down, and its bottom edge cuts through the
// dropdown, so the names before "Agric-Isawo Yard" and anything after "Wali
// Yard" were never on screen. Measuring the scrollbar (thumb 28px in a 218px
// track, ~7.5 rows visible) puts the real total near 58, against the 52 here.
const NAMES = [
  // Added 2026-11-18 from the October OHS reports, which are printed from the
  // ERP and so carry its own spellings. Agbara and Benin are exactly the kind
  // of A/B names the recording's first rows cut off.
  'Agbara Yard',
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
  'Benin Yard',
  'Binji Yard',
  'Bridges & Structures 1',
  'Bridges & Structures 2',
  'Bridges & Structures 2 - Eleko',
  'Bridges & Structures 3',
  'Calabar Quarry',
  'Daliyan Yard',
  'Eket Yard',
  'Eko Akete Geotechnical Store',
  'Eko Akete Piling Yard',
  'Eko Akete Seaside Yard',
  'Eko Akete Tower Crane Yard',
  'Electrical',
  'Eleko/Refinery Yard',
  'Eleko Yard',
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
  'Maruwa Yard',
  'Maruwa Plant Yard',   // the October reports' spelling; may be the same yard as above
  'Nwaniba Dredging Yard',
  'Ode-Omi Yard',
  'Odukpani Yard',
  'Okobo Yard',
  'Okrikang Yard',
  'Ore Quarry',
  'Plant',
  'Refinery Yard',
  'Sagamu Yard',
  'Siriwon Dredging Yard',
  'Siriwon Yard',
  'Urua Okok Yard',
  'V.G.C. Yard',
  'Wali Yard',
];

// The ERP's list also carries an "Unassigned" entry. That is a placeholder for
// work not yet attached to a yard, not a site, so it is deliberately left out.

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

// Said out loud on the dashboard rather than hidden, so nobody reads this
// register as the whole of Hitech.
const COMPLETE = false;
const ESTIMATED_TOTAL = 58;

module.exports = { ORG, NAMES, SITES, codeOf, siteType, COMPLETE, ESTIMATED_TOTAL };
