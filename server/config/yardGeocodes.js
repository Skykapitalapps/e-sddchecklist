// ---------------------------------------------------------------------------
// Public-gazetteer positions for the settlements the yards are named after.
//
// NOT yard positions. Each entry locates a town, an LGA or a landmark; the yard
// is somewhere in or beside it. The map draws these in a different style from a
// surveyed position and the panel says which was located, because at national
// zoom a town-centre pin and a GPS fix look identical and a lender cannot tell
// them apart.
//
// Keyed by the site code from hitechSites.js codeOf(). A yard missing from this
// table is missing deliberately:
//   * nothing could be found for it, or
//   * the name is a department rather than a place -- "Asphalt Laying",
//     "Electrical", "Welding & Fabrication Yard", "Bridges & Structures 2".
//     Those have no coordinate to find, and giving them one would invent a site.
//
// Each row carries:
//   kind        what was actually located: settlement | lga | landmark
//   place       the place name as the source gives it
//   state       Nigerian state
//   confidence  high | medium | low -- how firmly the source pins it
//   sources     where it came from
//   evidence    one line on ambiguity, same-name traps, corridor agreement
//
// Nigeria spans roughly lat 4.2-13.9 N, lng 2.6-14.7 E. Both values positive.
// Same-name traps are the live hazard here: there is a Jere in Kaduna and a Jere
// in Borno, an Ayetoro in several states. Where two candidates both fit, the row
// says so and confidence drops.
// ---------------------------------------------------------------------------

// LEFT OUT ON PURPOSE (14 of 65):
//   ABUJA-YARD                        verification rejected the position
//   ALA-VILLAGE-YARD                  nothing found
//   ASPHALT-LAYING                    a department, not a place
//   BRIDGES-STRUCTURES-1              a department, not a place
//   BRIDGES-STRUCTURES-2              a department, not a place
//   BRIDGES-STRUCTURES-2-ELEKO        verification rejected the position
//   BRIDGES-STRUCTURES-3              a department, not a place
//   CALABAR-QUARRY                    verification rejected the position
//   DALIYAN-YARD                      nothing found
//   ELECTRICAL                        a department, not a place
//   ELEKO-REFINERY-YARD               nothing found
//   GEOTECHNICAL-ARCHITECTURE         a department, not a place
//   IKOT-INYANG-ESUK-YARD             verification rejected the position
//   WELDING-FABRICATION-YARD          a department, not a place
//
// 51 of the 65 yards carry a position here.
// ---------------------------------------------------------------------------

module.exports = {
  'ABUJA-OFFICE': {
    lng: 7.49508, lat: 9.05785,
    kind: 'settlement', place: 'Abuja (Federal Capital City centre)',
    state: 'Federal Capital Territory', confidence: 'low',
    evidence: 'Hitech\'s own profile confirms a regional office in Abuja (HQ Lagos; regional offices Abuja, Ibadan, Benin City), but no public source gives its street address - hitech-company.com/contact lists only Lagos/London/Lome/Cotonou registered offices.',
    sources: ['https://www.geodatos.net/en/coordinates/nigeria/abuja', 'https://latitudelongitude.org/ng/abuja/', 'https://www.developmentaid.org/organizations/view/98094/hitech-construction-company-limited'],
  },
  'ABUJA-QUARRY': {
    lng: 7.46778, lat: 9.14083,
    kind: 'settlement', place: 'Jikoko, Abuja Municipal Area Council (locality of Hitech\'s named \'Jikoko, Abuja\' quarry)',
    state: 'Federal Capital Territory', confidence: 'medium',
    evidence: 'Hitech\'s own quarry page (hitech-company.com/quarry) names five quarries and the Nigerian/Abuja one is \'Jikoko, Abuja\' (features listed: Extraction, Crusher Feed, Crushing & Screening, Processing Yard) - so \'Abuja Quarry\' = Jikoko.',
    sources: ['https://hitech-company.com/quarry/', 'https://www.geonames.org/search.html?q=Jikoko&country=NG', 'https://bamwor.com/en/countries/nigeria/cities/jikoko'],
  },
  'AFAHA-AKET-YARD': {
    lng: 7.93418, lat: 4.63165,
    kind: 'settlement', place: 'Afaha Eket (quarter of Eket town), Eket LGA',
    state: 'Akwa Ibom', confidence: 'low',
    evidence: 'NAME NOT FOUND AS SPELLED.',
    sources: ['https://www.geonames.org/search.html?q=Afaha+Eket&country=NG', 'https://nominatim.openstreetmap.org/search?q=Afaha+Eket%2C+Nigeria&format=jsonv2', 'https://en.wikipedia.org/wiki/List_of_villages_in_Akwa_Ibom_State'],
  },
  'AGBARA-YARD': {
    lng: 3.1005, lat: 6.5047,
    kind: 'settlement', place: 'Agbara (industrial town), Ado-Odo/Ota LGA',
    state: 'Ogun', confidence: 'high',
    evidence: 'Located the SETTLEMENT, not the yard - no public source gives any Hitech yard position.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Agbara%2C%20Ado-Odo%2FOta%2C%20Ogun%2C%20Nigeria&format=jsonv2', 'https://www.geonames.org/search.html?q=Agbara&country=NG', 'https://en-us.topographic-map.com/map-hz88gt/Agbara/'],
  },
  'AGERIGE-YARD': {
    lng: 4.6203, lat: 6.3374,
    kind: 'settlement', place: 'Agerige (Agerige Town), Ilaje LGA',
    state: 'Ondo', confidence: 'low',
    evidence: 'I located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Agerige&country=NG', 'https://spelunker.whosonfirst.org/id/1226470813/geojson', 'https://en.wikipedia.org/wiki/Ilaje'],
  },
  'AGRIC-ISAWO-YARD': {
    lng: 3.48633, lat: 6.62556,
    kind: 'landmark', place: 'Agric Bus Stop, Ikorodu Road (Ologode, Ikorodu LGA) - the Agric end of the Agric-Isawo road',
    state: 'Lagos', confidence: 'low',
    evidence: 'Located a ROAD ENDPOINT, not the yard - and this is the weakest of the seven.',
    sources: ['https://photon.komoot.io/api/?q=Agric%20Isawo%20Road%20Ikorodu', 'https://nominatim.openstreetmap.org/search?q=Agric,%20Ikorodu,%20Lagos', 'https://nominatim.openstreetmap.org/reverse?lat=6.6255612&lon=3.4863272'],
  },
  'AKAEZE-YARD': {
    lng: 7.67511, lat: 5.91751,
    kind: 'settlement', place: 'Akaeze (OSM/GeoNames spell it \'Akeze\' / \'Ake-Eze\'), Ivo LGA',
    state: 'Ebonyi', confidence: 'medium',
    evidence: 'Two independent gazetteers agree to ~150 m: Photon/OSM returns \'Akeze\', state Ebonyi, at lon 7.6751106 / lat 5.9175101; GeoNames-derived latitudelongitude.org returns \'Ake-Eze\' at 5.91677 / 7.67615 (5d55\'0.37"N 7d40\'34.14"E).',
    sources: ['https://photon.komoot.io/api/?q=Akaeze%20Nigeria', 'https://latitudelongitude.org/ng/ake-eze/', 'https://hdmi.fmw.gov.ng/user/hdmi/corridor/22/technical-detail'],
  },
  'AKURE-YARD': {
    lng: 5.1933, lat: 7.2526,
    kind: 'settlement', place: 'Akure',
    state: 'Ondo', confidence: 'high',
    evidence: 'LOCATED THE CITY, NOT THE YARD.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Akure,+Ondo,+Nigeria', 'https://en.wikipedia.org/wiki/Akure', 'https://www.gps-latitude-longitude.com/gps-coordinates-of-akure'],
  },
  'ASPHALT-PLANT-AGBARA': {
    lng: 3.1005, lat: 6.5047,
    kind: 'settlement', place: 'Agbara (industrial town), Ado-Odo/Ota LGA',
    state: 'Ogun', confidence: 'medium',
    evidence: 'This name is a FACILITY (an asphalt plant), not a department - unlike \'Asphalt Laying\' or \'Electrical\' it carries a real settlement name, so it is geocodable, but only to that settlement.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Agbara%2C%20Ado-Odo%2FOta%2C%20Ogun%2C%20Nigeria&format=jsonv2', 'https://www.geonames.org/search.html?q=Agbara&country=NG', 'https://www.developmentaid.org/organizations/view/98094/hitech-construction-company-limited'],
  },
  'ASPHALT-PLANT-IBADAN': {
    lng: 3.8972, lat: 7.3784,
    kind: 'settlement', place: 'Ibadan',
    state: 'Oyo', confidence: 'medium',
    evidence: 'LOCATED THE CITY, NOT THE PLANT.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Ibadan,+Oyo,+Nigeria', 'https://en.wikipedia.org/wiki/Ibadan', 'https://www.geodatos.net/en/coordinates/nigeria/ibadan'],
  },
  'ATAN-YARD': {
    lng: 3.0903, lat: 6.6605,
    kind: 'settlement', place: 'Atan (Atan Ota), Ado-Odo/Ota LGA',
    state: 'Ogun', confidence: 'medium',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Atan%2C%20Ado-Odo%2FOta%2C%20Ogun%2C%20Nigeria&format=jsonv2', 'https://www.geonames.org/search.html?q=Atan&country=NG', 'https://en.wikipedia.org/wiki/Atan_Ota'],
  },
  'AWI-YARD': {
    lng: 8.3608, lat: 5.2522,
    kind: 'settlement', place: 'Awi, Akamkpa LGA',
    state: 'Cross River', confidence: 'medium',
    evidence: 'Located the SETTLEMENT Awi, not the yard.',
    sources: ['https://www.mindat.org/feature-2348780.html', 'https://bamwor.com/en/countries/nigeria/cities/awi', 'https://en.wikipedia.org/wiki/List_of_villages_in_Cross_River_State'],
  },
  'AYETORO-YARD': {
    lng: 3.0264, lat: 7.2428,
    kind: 'settlement', place: 'Ayetoro (Aiyetoro), headquarters of Yewa North (Egbado North) LGA',
    state: 'Ogun', confidence: 'high',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Ayetoro&country=NG', 'https://nominatim.openstreetmap.org/search?q=Aiyetoro%2C%20Yewa%20North%2C%20Ogun%2C%20Nigeria&format=jsonv2', 'https://en.wikipedia.org/wiki/Yewa_North'],
  },
  'AZURI-TOWER-HEAD-OFFICE': {
    lng: 3.40637, lat: 6.4022,
    kind: 'landmark', place: 'Zuna Azuri Tower (the office tower of Azuri Peninsula), Avenue 1, Eko Atlantic, Eti-Osa LGA',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the TOWER, not an office suite inside it.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Azuri%20Tower,%20Eko%20Atlantic,%20Lagos', 'https://overpass-api.de/api/interpreter', 'https://itbng.com/?p=43'],
  },
  'BENIN-YARD': {
    lng: 5.62575, lat: 6.33815,
    kind: 'settlement', place: 'Benin City',
    state: 'Edo', confidence: 'medium',
    evidence: 'Hitech\'s profile explicitly lists Benin City as one of its three Nigerian regional offices, so the yard being here is well supported even though no address is public.',
    sources: ['https://www.geodatos.net/en/coordinates/nigeria/benin-city', 'https://en.wikipedia.org/wiki/Benin_City', 'https://www.developmentaid.org/organizations/view/98094/hitech-construction-company-limited'],
  },
  'BINJI-YARD': {
    lng: 4.9095532, lat: 13.2227727,
    kind: 'settlement', place: 'Binji town (HQ of Binji LGA)',
    state: 'Sokoto', confidence: 'high',
    evidence: 'This is the TOWN of Binji, not the yard and not the LGA polygon.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Binji%2C+Sokoto%2C+Nigeria&format=jsonv2', 'https://en.wikipedia.org/wiki/Binji', 'https://geonames.nga.mil/geon-ags/rest/services/RESEARCH/GIS_OUTPUT/MapServer/0/9689651/htmlPopup?f=html'],
  },
  'CONCRETE-BATCHING-PLANT-EKO-ATLANTIC': {
    lng: 3.41805, lat: 6.41305,
    kind: 'settlement', place: 'Eko Atlantic (Eko Atlantic City), Eti-Osa',
    state: 'Lagos', confidence: 'high',
    evidence: 'The name is a function plus a real place, so it is NOT a not-a-place entry, but the pin is the development, identical to Eko Atlantic Plant Yard - no public source places the individual plant and I did not interpolate between the two.',
    sources: ['https://en.wikipedia.org/wiki/Eko_Atlantic', 'https://www.wikidata.org/wiki/Q3049624', 'https://www.openstreetmap.org/way/375803555'],
  },
  'EKET-YARD': {
    lng: 7.92438, lat: 4.64231,
    kind: 'settlement', place: 'Eket town, Eket LGA',
    state: 'Akwa Ibom', confidence: 'high',
    evidence: 'Located the TOWN, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Eket&country=NG', 'https://nominatim.openstreetmap.org/search?q=Eket%2C+Akwa+Ibom%2C+Nigeria&format=jsonv2', 'https://en.wikipedia.org/wiki/Eket'],
  },
  'EKO-AKETE-GEOTECHNICAL-STORE': {
    lng: 3.683, lat: 6.4611,
    kind: 'settlement', place: 'Eko Akete, Awoyaya, Ibeju-Lekki',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Coordinate is OSM node 14169008690, tagged place=suburb, name=\'Eko Akete\', address Awoyaya, Ibeju-Lekki, Lagos.',
    sources: ['https://www.openstreetmap.org/node/14169008690', 'https://nominatim.openstreetmap.org/search?q=Eko+Akete', 'https://www.skyscrapercity.com/threads/lagos-nigeria-eko-atlantic-city-masterplan.525201/'],
  },
  'EKO-AKETE-PILING-YARD': {
    lng: 3.683, lat: 6.4611,
    kind: 'settlement', place: 'Eko Akete, Awoyaya, Ibeju-Lekki',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Same OSM node 14169008690 (place=suburb, Awoyaya, Ibeju-Lekki) as the other three Eko Akete yards - I found no public data distinguishing one yard from another inside the estate, and I have NOT spread them apart or interpolated.',
    sources: ['https://www.openstreetmap.org/node/14169008690', 'https://nominatim.openstreetmap.org/search?q=Eko+Akete', 'https://www.skyscrapercity.com/threads/lagos-nigeria-eko-atlantic-city-masterplan.525201/'],
  },
  'EKO-AKETE-SEASIDE-YARD': {
    lng: 3.683, lat: 6.4611,
    kind: 'settlement', place: 'Eko Akete, Awoyaya, Ibeju-Lekki',
    state: 'Lagos', confidence: 'low',
    evidence: 'CONFIDENCE DELIBERATELY LOW, AND HERE IS WHY: the name \'Seaside\' is a positive signal that this yard is NOT at the point I am returning.',
    sources: ['https://www.openstreetmap.org/node/14169008690', 'https://nominatim.openstreetmap.org/search?q=Eko+Akete', 'https://www.skyscrapercity.com/threads/lagos-nigeria-eko-atlantic-city-masterplan.525201/'],
  },
  'EKO-AKETE-TOWER-CRANE-YARD': {
    lng: 3.683, lat: 6.4611,
    kind: 'settlement', place: 'Eko Akete, Awoyaya, Ibeju-Lekki',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Same OSM node 14169008690 (place=suburb, Awoyaya, Ibeju-Lekki, Lagos) as the other Eko Akete entries; no public source separates the individual yards and I have not invented offsets.',
    sources: ['https://www.openstreetmap.org/node/14169008690', 'https://nominatim.openstreetmap.org/search?q=Eko+Akete', 'https://www.skyscrapercity.com/threads/lagos-nigeria-eko-atlantic-city-masterplan.525201/'],
  },
  'EKO-ATLANTIC-PLANT-YARD': {
    lng: 3.41805, lat: 6.41305,
    kind: 'settlement', place: 'Eko Atlantic (Eko Atlantic City), Eti-Osa',
    state: 'Lagos', confidence: 'high',
    evidence: 'Coordinate is the centroid of OSM way 375803555, the mapped Eko Atlantic polygon (bbox lat 6.3959..6.4229, lng 3.4022..3.4712), Eti-Osa, Lagos.',
    sources: ['https://en.wikipedia.org/wiki/Eko_Atlantic', 'https://www.wikidata.org/wiki/Q3049624', 'https://www.openstreetmap.org/way/375803555'],
  },
  'ELEKO-YARD': {
    lng: 3.8543393, lat: 6.4409234,
    kind: 'settlement', place: 'Eleko (Eleko Junction), Ibeju-Lekki LGA',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the SETTLEMENT, not the yard - no public source names a Hitech yard at Eleko.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Eleko%2C+Ibeju-Lekki%2C+Lagos%2C+Nigeria&format=jsonv2', 'https://nominatim.openstreetmap.org/search?q=Eleko+Junction%2C+Lagos%2C+Nigeria&format=json', 'https://www.geonames.org/search.html?q=Eleko&country=NG'],
  },
  'GAMDE-YARD': {
    lng: 4.8291741, lat: 13.0801841,
    kind: 'settlement', place: 'Gande ward, Silame LGA (best-candidate match for \'Gamde\')',
    state: 'Sokoto', confidence: 'low',
    evidence: 'TREAT AS PROVISIONAL - this is a spelling inference, flag it in the UI or fall back to the alignment.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Gande%2C+Silame%2C+Sokoto%2C+Nigeria&format=jsonv2', 'https://nominatim.openstreetmap.org/search?q=Gamde%2C+Nigeria&format=jsonv2', 'https://www.vanguardngr.com/2025/09/sokoto-badagry-super-highway-goronyo-commends-progress-assures-timely-completion/amp/'],
  },
  'GOMBE-YARD': {
    lng: 11.16729, lat: 10.28969,
    kind: 'settlement', place: 'Gombe city',
    state: 'Gombe', confidence: 'medium',
    evidence: 'Four sources agree within ~1 km: geodatos 10.28969/11.16729 (WGS84), Wikipedia 10.283/11.167 (10d17\'N 11d10\'E), latlong.net 10.283333/11.166667, WorldAtlas 10.29/11.17.',
    sources: ['https://www.geodatos.net/en/coordinates/nigeria/gombe', 'https://en.wikipedia.org/wiki/Gombe,_Nigeria', 'https://nairametrics.com/2026/06/05/fg-flags-off-n1-245-trillion-gombe-biu-highway-reconstruction-awards-project-to-hi-tech/'],
  },
  'IGBOGBO-YARD': {
    lng: 3.51713, lat: 6.59131,
    kind: 'settlement', place: 'Igbogbo town, Ikorodu LGA (Igbogbo/Baiyeku LCDA)',
    state: 'Lagos', confidence: 'high',
    evidence: 'Located the TOWN, not the yard.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Igbogbo,%20Ikorodu,%20Lagos', 'https://nominatim.openstreetmap.org/reverse?lat=6.5913074&lon=3.5171269', 'https://www.geonames.org/search.html?q=Igbogbo&country=NG'],
  },
  'IGBOKODA-YARD': {
    lng: 4.8008, lat: 6.3539,
    kind: 'settlement', place: 'Igbokoda',
    state: 'Ondo', confidence: 'high',
    evidence: 'LOCATED THE TOWN, NOT THE YARD.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Igbokoda,+Ondo,+Nigeria', 'https://en.wikipedia.org/wiki/Ilaje', 'https://bamwor.com/en/countries/nigeria/cities/igbokoda'],
  },
  'IKOT-ASUA-YARD': {
    lng: 8.026175, lat: 4.803367,
    kind: 'settlement', place: 'Ikot Asua, Nsit Atai LGA',
    state: 'Akwa Ibom', confidence: 'medium',
    evidence: 'Located the VILLAGE, not the yard.',
    sources: ['https://www.wikidata.org/wiki/Q131357798', 'https://en.wikipedia.org/wiki/List_of_villages_in_Akwa_Ibom_State', 'https://en.wikipedia.org/wiki/Nsit-Atai'],
  },
  'IRO-TOWN-YARD': {
    lng: 3.3667, lat: 6.8833,
    kind: 'settlement', place: 'Iro town, Obafemi Owode LGA',
    state: 'Ogun', confidence: 'low',
    evidence: 'I located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Iro&country=NG', 'https://en.wikipedia.org/wiki/Obafemi_Owode', 'https://bamwor.com/en/countries/nigeria/cities/iro-ogun-state-2337302'],
  },
  'JERE-QUARRY': {
    lng: 7.435, lat: 9.56889,
    kind: 'settlement', place: 'Jere town, Kagarko LGA',
    state: 'Kaduna', confidence: 'high',
    evidence: 'AMBIGUITY RESOLVED BY A PRIMARY SOURCE: Hitech\'s own quarry page (hitech-company.com/quarry) lists its Nigerian quarries and names \'Jere, Kaduna State\' explicitly (features: Drilling, Controlled Blasting, Crushing Line, Conveyors, Processing Yard, Loading Rock).',
    sources: ['https://en.wikipedia.org/wiki/Jere,_Kaduna_State', 'https://www.geonames.org/8634543', 'https://hitech-company.com/quarry/'],
  },
  'JERE-YARD': {
    lng: 7.435, lat: 9.56889,
    kind: 'settlement', place: 'Jere town, Kagarko LGA',
    state: 'Kaduna', confidence: 'high',
    evidence: 'Same settlement and same disambiguation as Jere Quarry - Kaduna (Kagarko LGA), not Borno, because Hitech\'s own quarry page names \'Jere, Kaduna State\'.',
    sources: ['https://en.wikipedia.org/wiki/Jere,_Kaduna_State', 'https://www.geonames.org/8634543', 'https://hitech-company.com/quarry/'],
  },
  'KATAMI-YARD': {
    lng: 4.7125534, lat: 12.9680933,
    kind: 'settlement', place: 'Katami North ward, Silame LGA (one of the two Katami wards)',
    state: 'Sokoto', confidence: 'low',
    evidence: 'AMBIGUOUS - read this before pinning.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Katami%2C+Nigeria&format=jsonv2', 'https://www.finelib.com/listing/Silame-Local-Government-Area/62736', 'https://inecnigeria.org/wp-content/uploads/2019/02/PU_Directory_Revised_January_2015_Sokoto.pdf'],
  },
  'LAGGA-YARD': {
    lng: 4.4197238, lat: 12.4469084,
    kind: 'settlement', place: 'Lagga, Birnin Kebbi LGA (ward/settlement)',
    state: 'Kebbi', confidence: 'medium',
    evidence: 'OSM returns exactly one \'Lagga\' in Nigeria: \'Lagga, Birnin Kebbi, Kebbi\' as a boundary/administrative object (a ward of Birnin Kebbi LGA) at 12.4469084/4.4197238.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Lagga%2C+Nigeria&format=jsonv2', 'https://bamwor.com/en/countries/nigeria/cities/laga', 'https://statehouse.gov.ng/?p=63833'],
  },
  'MARUWA-AUTO-WORKSHOP': {
    lng: 3.46874, lat: 6.43086,
    kind: 'landmark', place: 'Maruwa Bus Stop, Lekki Phase 1 (Maroko/Ilado, Eti-Osa LGA)',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the MARUWA LANDMARK, not the workshop.',
    sources: ['https://www.waze.com/live-map/directions/ng/la/lekki/maruwa-bus-stop?to=place.ChIJ_-4Xv6j1OxARLb7lp9uMGnw', 'https://photon.komoot.io/api/?q=Kuboye%20Road%20Lekki', 'https://nominatim.openstreetmap.org/reverse?lat=6.4292381&lon=3.4639633'],
  },
  'MARUWA-PLANT-YARD': {
    lng: 3.46874, lat: 6.43086,
    kind: 'landmark', place: 'Maruwa Bus Stop, Lekki Phase 1 (Maroko/Ilado, Eti-Osa LGA)',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the MARUWA LANDMARK, not the plant yard.',
    sources: ['https://www.waze.com/live-map/directions/ng/la/lekki/maruwa-bus-stop?to=place.ChIJ_-4Xv6j1OxARLb7lp9uMGnw', 'https://photon.komoot.io/api/?q=Kuboye%20Road%20Lekki', 'https://nominatim.openstreetmap.org/reverse?lat=6.4292381&lon=3.4639633'],
  },
  'MARUWA-YARD': {
    lng: 3.46874, lat: 6.43086,
    kind: 'landmark', place: 'Maruwa Bus Stop, Lekki Phase 1 (Maroko/Ilado, Eti-Osa LGA)',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the MARUWA LANDMARK, not the yard.',
    sources: ['https://www.waze.com/live-map/directions/ng/la/lekki/maruwa-bus-stop?to=place.ChIJ_-4Xv6j1OxARLb7lp9uMGnw', 'https://photon.komoot.io/api/?q=Kuboye%20Road%20Lekki', 'https://nominatim.openstreetmap.org/reverse?lat=6.4292381&lon=3.4639633'],
  },
  'NWANIBA-DREDGING-YARD': {
    lng: 8.03851, lat: 5.04154,
    kind: 'settlement', place: 'Nwaniba, Uruan LGA',
    state: 'Akwa Ibom', confidence: 'high',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/2328564/nwaniba.html', 'https://en.wikipedia.org/wiki/Nwaniba', 'https://nominatim.openstreetmap.org/search?q=Nwaniba%2C+Akwa+Ibom%2C+Nigeria&format=jsonv2'],
  },
  'ODE-OMI-YARD': {
    lng: 4.3325, lat: 6.4019,
    kind: 'settlement', place: 'Ode-Omi, Ogun Waterside LGA',
    state: 'Ogun', confidence: 'medium',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Ode+Omi&country=NG', 'https://en.wikipedia.org/wiki/Ogun_Waterside', 'https://nominatim.openstreetmap.org/search?q=Ode-Omi&countrycodes=ng&format=jsonv2'],
  },
  'ODUKPANI-YARD': {
    lng: 8.3392, lat: 5.1319,
    kind: 'settlement', place: 'Odukpani town (Odukpani LGA headquarters)',
    state: 'Cross River', confidence: 'high',
    evidence: 'Located the SETTLEMENT Odukpani town (the LGA headquarters north of Calabar), not the yard.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Odukpani&countrycodes=ng', 'https://bamwor.com/en/countries/nigeria/cities/odukpani', 'https://en.wikipedia.org/wiki/Odukpani'],
  },
  'OKOBO-YARD': {
    lng: 8.13204, lat: 4.82714,
    kind: 'lga', place: 'Okobo LGA (a.k.a. Oron North); HQ town is Okopedi',
    state: 'Akwa Ibom', confidence: 'medium',
    evidence: '\'Okobo\' IS AN LGA, NOT A SETTLEMENT -- there is no town called Okobo.',
    sources: ['https://www.geonames.org/search.html?q=Okobo&country=NG', 'https://nominatim.openstreetmap.org/search?q=Okobo%2C+Akwa+Ibom%2C+Nigeria&format=jsonv2', 'https://en.wikipedia.org/wiki/Okobo,_Nigeria'],
  },
  'OKRIKANG-YARD': {
    lng: 8.1729, lat: 5.1674,
    kind: 'settlement', place: 'Okurikang (also written Okut Ikang), Odukpani LGA',
    state: 'Cross River', confidence: 'medium',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Okurikang&countrycodes=ng', 'https://www.mindat.org/feature-6854721.html', 'https://en.wikivoyage.org/wiki/Odukpani'],
  },
  'ORE-QUARRY': {
    lng: 4.8775, lat: 6.7456,
    kind: 'settlement', place: 'Ore',
    state: 'Ondo', confidence: 'high',
    evidence: 'LOCATED THE TOWN, NOT THE QUARRY PIT.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Ore,+Odigbo,+Ondo,+Nigeria', 'https://en.wikipedia.org/wiki/Odigbo', 'https://en.wikivoyage.org/wiki/Odigbo'],
  },
  'REFINERY-YARD': {
    lng: 4.0153389, lat: 6.4559899,
    kind: 'landmark', place: 'Dangote Petroleum Refinery, Dangote Industries Free Zone / Lekki Free Trade Zone, Ibeju-Lekki LGA',
    state: 'Lagos', confidence: 'medium',
    evidence: 'Located the LANDMARK (the refinery site), not the yard.',
    sources: ['https://nominatim.openstreetmap.org/lookup?osm_ids=W732777987&format=json', 'https://www.wikidata.org/wiki/Special:EntityData/Q60748485.json', 'https://refinery.dangote.com/contact-us/'],
  },
  'SAGAMU-YARD': {
    lng: 3.6464, lat: 6.8486,
    kind: 'settlement', place: 'Sagamu (Shagamu) town, Sagamu LGA',
    state: 'Ogun', confidence: 'high',
    evidence: 'Located the SETTLEMENT, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Sagamu&country=NG', 'https://en.wikipedia.org/wiki/Sagamu', 'https://nominatim.openstreetmap.org/search?q=Sagamu%2C%20Ogun%2C%20Nigeria&format=jsonv2'],
  },
  'SIRIWON-BATCHING-PLANT': {
    lng: 4.1181, lat: 6.4231,
    kind: 'settlement', place: 'Siriwon',
    state: 'Lagos', confidence: 'medium',
    evidence: 'SAME SETTLEMENT POINT AS \'Siriwon Yard\' - I located the village, not the batching plant, and all three Siriwon facilities therefore share one coordinate.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Siriwon&countrycodes=ng', 'https://bamwor.com/en/countries/nigeria/cities/siriwon'],
  },
  'SIRIWON-DREDGING-YARD': {
    lng: 4.1181, lat: 6.4231,
    kind: 'settlement', place: 'Siriwon',
    state: 'Lagos', confidence: 'medium',
    evidence: 'SAME SETTLEMENT POINT AS the other two Siriwon entries - the village was located, the dredging yard itself was not.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Siriwon&countrycodes=ng', 'https://bamwor.com/en/countries/nigeria/cities/siriwon'],
  },
  'SIRIWON-YARD': {
    lng: 4.1181, lat: 6.4231,
    kind: 'settlement', place: 'Siriwon',
    state: 'Lagos', confidence: 'medium',
    evidence: 'READ THIS BEFORE PINNING - THE STATE DOES NOT MATCH THE BATCH.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Siriwon&countrycodes=ng', 'https://bamwor.com/en/countries/nigeria/cities/siriwon'],
  },
  'URUA-OKOK-YARD': {
    lng: 8.09957, lat: 4.65909,
    kind: 'settlement', place: 'Urua Okok, Esit Eket LGA',
    state: 'Akwa Ibom', confidence: 'high',
    evidence: 'Located the VILLAGE, not the yard.',
    sources: ['https://www.geonames.org/search.html?q=Urua+Okok&country=NG', 'https://www.wikidata.org/wiki/Q131228672', 'https://en.wikipedia.org/wiki/List_of_villages_in_Akwa_Ibom_State'],
  },
  'V-G-C-YARD': {
    lng: 3.54652, lat: 6.46405,
    kind: 'settlement', place: 'Victoria Garden City (VGC), Eleganza/Ajah, Eti-Osa LGA',
    state: 'Lagos', confidence: 'high',
    evidence: 'Located the ESTATE V.G.C.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Victoria%20Garden%20City,%20Lagos,%20Nigeria', 'https://nominatim.openstreetmap.org/reverse?lat=6.4640452&lon=3.5465209', 'https://en.wikipedia.org/wiki/Victoria_Garden_City'],
  },
  'WALI-YARD': {
    lng: 4.6336312, lat: 12.714874,
    kind: 'settlement', place: 'Wali village, Gwazange, Argungu LGA',
    state: 'Kebbi', confidence: 'medium',
    evidence: 'OSM holds this as a genuine place=village node: \'Wali, Gwazange, Argungu, Kebbi\' at 12.714874/4.6336312.',
    sources: ['https://nominatim.openstreetmap.org/search?q=Wali&format=jsonv2&countrycodes=ng', 'https://nominatim.openstreetmap.org/search?q=Wali%2C+Kebbi%2C+Nigeria&format=jsonv2', 'https://statehouse.gov.ng/?p=63833'],
  },
};
