// ---------------------------------------------------------------------------
// Where the yards are -- and, just as importantly, how well we know.
//
// The register in hitechSites.js names 65 yards and gives not one coordinate.
// Nothing in this app's database holds a yard position either: map_features is
// 13,407 rows of imported CAD and KMZ geometry, and matching the register
// against it by name produces exactly two hits, one of which is a coincidence.
//
// So every position here is labelled with how it was arrived at, and the map
// draws each tier differently. The rule the rest of this project runs on --
// that nothing may render a reassuring figure with no data behind it -- applies
// to a map pin more sharply than to a number, because a teardrop on a satellite
// image looks surveyed whether or not anybody surveyed it.
//
//   surveyed  A measured position for that yard. One qualifies: Katami.
//   geocoded  The settlement the yard is named after, from public gazetteers.
//             The yard is somewhere in or beside that town, not at this point.
//   corridor  No position at all, but we know which highway section the yard
//             reports to, and that section has real surveyed geometry. Drawn as
//             the whole alignment lit up -- never as a point on it.
//   unplaced  Nothing. Listed off the map. A perfectly honest answer.
//
// WHY `corridor` IS NEVER A PIN. The obvious shortcut is to drop the yard at
// its section's centroid. Measured against the real geometry, the centroid of
// a section is 15 to 131 km from the far end of its own road -- and for four of
// the twelve alignments the centroid does not land on the road at all (id 42 is
// 8.9 km off, id 45 11.1 km, id 70 15.0 km, id 73 10.2 km), because these are
// curved or multi-part lines. A centroid pin would be a confident dot in a
// place the project has never been.
// ---------------------------------------------------------------------------

const { SITES, PLACE_MAP } = require('./hitechSites');

// --- The alignments -------------------------------------------------------
//
// An explicit allow-list of map_features ids. It has to be ids, not a name
// pattern: the largest LCCH alignment is id 38, whose name is "SECTTION 1 LCCH"
// -- misspelled -- so any /SECTION/ filter silently drops the entire 666-point
// Lagos end of the road.
//
// `category` is not used anywhere here and must not be. Only 4 of the 13,407
// rows carry one, and two of those four are provably wrong: id 69 is named
// "SOKOTO SPUR 120 KM", measures 120 km, and runs lat 12.85-13.75 through
// Sokoto State -- yet it is categorised "SBS / KEBBI SECTION 2". Id 70 is the
// mirror image. The names match the latitudes; the categories are swapped.
const ALIGNMENTS = [
  { id: 38, road: 'LCCH', label: 'Section 1 — Lagos' },
  { id: 39, road: 'LCCH', label: 'Section 2 — Lagos east' },
  { id: 41, road: 'LCCH', label: 'Section 4B — Ondo' },
  { id: 42, road: 'LCCH', label: 'Section 8 — Edo' },
  { id: 44, road: 'LCCH', label: 'Bayelsa' },
  { id: 45, road: 'LCCH', label: 'Rivers' },
  { id: 47, road: 'LCCH', label: 'Section 3B — Calabar' },
  { id: 48, road: 'LCCH', label: 'Section 3A — Akwa Ibom' },
  { id: 69, road: 'SBSH', label: 'Sokoto spur' },
  { id: 70, road: 'SBSH', label: 'Kebbi spur' },
  { id: 72, road: 'SBSH', label: 'Niger spur' },
  { id: 73, road: 'SBSH', label: 'Kwara spur' },
];
const ALIGNMENT_IDS = ALIGNMENTS.map((a) => a.id);

// Which grievance-register sections each alignment covers, as the {org, site}
// pair the dashboard's global filter actually takes. Written out rather than
// derived: the two registers name the same road differently (the place map says
// SBSH, the grievance register says "Sokoto Badagry"), and the designation match
// in sk-calcs is loose enough that "Section 1" sweeps up 1a, 1b and 1c.
//
// An alignment with an empty list genuinely has no grievance section behind it
// -- Edo, Bayelsa, Rivers, Niger and Kwara are surveyed road with no register
// entry -- so clicking it must say that rather than filtering to nothing and
// letting the zeros read as a clean record.
const ALIGNMENT_SECTIONS = {
  38: [{ org: 'LCCH', site: 'Section 1a' }, { org: 'LCCH', site: 'Section 1b' }, { org: 'LCCH', site: 'Section 1c' }],
  39: [{ org: 'LCCH', site: 'Section 2' }],
  41: [{ org: 'LCCH', site: 'Section 4B' }],
  42: [],
  44: [],
  45: [],
  47: [{ org: 'LCCH', site: 'Section 3b' }],
  48: [{ org: 'LCCH', site: 'Section 3a' }],
  69: [{ org: 'Sokoto Badagry', site: 'Sokoto Section 1' }],
  70: [{ org: 'Sokoto Badagry', site: 'Kebbi Section 2' }],
  72: [],
  73: [],
};

// Two features carry Togo geometry (the Sokode Road project, lng 1.14) while
// being tagged project 'LCCH'. They are byte-identical duplicates of the Togo
// rows. Excluded by id, because filtering on `project` provably does not remove
// them -- the viewport bbox is unchanged either way.
const FOREIGN_IDS = new Set([300, 301]);

// Which alignment a PLACE_MAP section reports to. Absent from this table means
// the section has no surveyed geometry anywhere in map_features, which is true
// of four of the thirteen: LCCH 4A - Ogun, LCCH 2B - Siriwon, SBSH 3A - Agbara
// and SBSH 3B - Ayetoro. Every SBS road feature sits at lat >= 9.1, while
// Agbara and Ayetoro are in Ogun State beside Lagos, some 500 km south of the
// nearest SBS geometry -- so there is nothing to attach them to.
//
// "2 - Bridges & Structures" is deliberately absent too. It names a work
// package, not a stretch of road; binding it to LCCH Section 2 on the strength
// of the leading "2" would be a guess dressed as a lookup.
const SECTION_ALIGNMENT = {
  'LCCH|1A - Victoria Island': 38,
  'LCCH|1B - Eko Akete': 38,
  'LCCH|1C - Eleko': 38,
  'LCCH|3A - Uyo': 48,
  'LCCH|3B - Calabar': 47,
  'LCCH|4B - Ondo': 41,
  'SBSH|1A - Sokoto': 69,
  'SBSH|2 - Kebbi': 70,
};

// --- Surveyed positions ---------------------------------------------------
//
// Katami is the only yard in the register that map_features actually locates,
// and it does so properly: a 1,396-feature site plan of one compound, carrying
// CLINIC, CANTEEN, ABLUTIONS, KITCHEN, BEDROOM, WORKSHOP, OFFICES, STORES,
// YARD and Steel yard. Those interior labels are the giveaway -- there is no
// second cluster like it anywhere in the table, so nothing else was imported at
// building scale.
//
// Three independent facts agree: the token KATAMI appears in the drawing
// ("BATCHING PLANT KATAMI"), PLACE_MAP files KATAMI-YARD under SBSH 1A-Sokoto
// without reference to any of this, and the compound sits 8 km off the Sokoto
// spur alignment at the right latitude.
//
// accuracy_m is half the compound footprint: the position is the camp, not a
// gate, and the camp is a few hundred metres across.
const SURVEYED = {
  'KATAMI-YARD': {
    lng: 4.75876,
    lat: 12.93191,
    accuracy_m: 450,
    source: 'map_features ids 6282/6719/6865 "BATCHING PLANT KATAMI", at the centre '
      + 'of a 1,396-feature camp plan imported 2026-09-14',
  },
};

// --- Geocoded positions ---------------------------------------------------
//
// The settlement each yard is named after, looked up in public gazetteers and
// then independently re-searched by a second pass. `kind` says what was located
// -- a town is not a yard, and the panel must say so rather than implying the
// pin is the gate.
//
// Populated by scripts/geocode-yards (see the `evidence` on each row). A yard
// absent from this table is absent on purpose: either nothing could be found,
// or the name is a department rather than a place.
const GEOCODED = require('./yardGeocodes');

// --- Resolution -----------------------------------------------------------

const sectionKey = (project, section) => (project && section ? project + '|' + section : null);

/**
 * Every yard in the register, with the best position we can defend and the
 * reason it is that one. Pure: give it the alignment rows read from
 * map_features and it returns the whole placement table.
 *
 * @param {Array} alignmentRows rows from map_features whose id is in
 *        ALIGNMENT_IDS, each {id, name, coordinates}
 */
function resolvePlaces(alignmentRows = []) {
  const byId = new Map(alignmentRows.map((r) => [r.id, r]));

  return SITES.map((s) => {
    const key = sectionKey(s.project, s.section);
    const alignId = key ? SECTION_ALIGNMENT[key] : null;
    const align = alignId != null ? byId.get(alignId) : null;
    const alignMeta = alignId != null ? ALIGNMENTS.find((a) => a.id === alignId) : null;

    const base = {
      site: s.site,
      site_name: s.site_name,
      site_type: s.site_type || null,
      org: s.org,
      project: s.project || null,
      project_name: s.project_name || null,
      section: s.section || null,
      // The alignment is carried on every row that has one, whatever the tier,
      // so a geocoded yard can still light up the road it reports to.
      alignment_id: align ? alignId : null,
      alignment_label: align ? alignMeta.label : null,
    };

    const surveyed = SURVEYED[s.site];
    if (surveyed) {
      return {
        ...base,
        tier: 'surveyed',
        lng: surveyed.lng,
        lat: surveyed.lat,
        accuracy_m: surveyed.accuracy_m,
        located: 'the yard itself',
        evidence: surveyed.source,
      };
    }

    const geo = GEOCODED[s.site];
    if (geo && geo.lng != null && geo.lat != null) {
      return {
        ...base,
        tier: 'geocoded',
        lng: geo.lng,
        lat: geo.lat,
        // Null, not a number: we do not know how far the yard is from the town
        // centre, and inventing a radius would be the same lie in a different
        // unit.
        accuracy_m: null,
        located: geo.kind === 'settlement' ? ('the town of ' + (geo.place || s.site_name))
          : geo.kind === 'lga' ? ((geo.place || s.site_name) + ' local government area')
            : (geo.place || s.site_name),
        confidence: geo.confidence || null,
        state: geo.state || null,
        evidence: geo.evidence || null,
        sources: geo.sources || [],
      };
    }

    if (align) {
      return {
        ...base,
        tier: 'corridor',
        lng: null,
        lat: null,
        accuracy_m: null,
        located: 'somewhere on ' + alignMeta.label,
        evidence: 'The ERP place map files this yard under ' + s.section
          + '. That section has surveyed geometry; the yard itself does not.',
      };
    }

    return {
      ...base,
      tier: 'unplaced',
      lng: null,
      lat: null,
      accuracy_m: null,
      located: null,
      evidence: s.section
        ? ('Filed under ' + s.section + ', which has no surveyed alignment in this system.')
        : 'No source places this yard on either corridor.',
    };
  });
}

/** How many yards sit on the same section as this one, counted from the place
 *  map itself. filter_scope.site_yards cannot answer this -- it returns 1 for
 *  all 65, because a yard is never widened back out to its section's yards. */
function yardsOnSection(project, section) {
  if (!project || !section) return null;
  let n = 0;
  Object.values(PLACE_MAP).forEach(([p, sec]) => { if (p === project && sec === section) n++; });
  return n || null;
}

module.exports = {
  ALIGNMENTS, ALIGNMENT_IDS, ALIGNMENT_SECTIONS, FOREIGN_IDS, SECTION_ALIGNMENT,
  SURVEYED, GEOCODED, resolvePlaces, yardsOnSection,
};
