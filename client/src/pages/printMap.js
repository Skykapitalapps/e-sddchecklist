// ---------------------------------------------------------------------------
// The map, drawn for paper.
//
// The on-screen map is a MapLibre canvas on satellite imagery. Neither travels
// into a PDF: the export prints the dashboard frame, and the canvas lives in the
// app outside it. Capturing the canvas was the obvious route and is the wrong
// one -- the ESRI tiles are cross-origin, so reading the pixels back taints the
// canvas and toDataURL throws, and even where it works a dark raster screenshot
// prints worse than line work.
//
// So this redraws the same geometry as vector SVG and lays real links over it.
// Chrome's print-to-PDF turns an <a href> into a PDF link annotation, so each
// yard becomes a click that opens the live dashboard filtered to that yard --
// which is the only sense in which a PDF can be interactive. The links are
// plain absolutely-positioned HTML anchors rather than SVG <a>, because the
// HTML form is the one Chrome reliably turns into an annotation.
//
// Nothing here invents a position. A yard with no coordinate is not drawn; it
// is listed underneath, the same as on screen.
// ---------------------------------------------------------------------------

// The .js is explicit so this file can also be imported directly by node, which
// the print-map tests do; webpack resolves it either way.
import { COUNTRIES } from './countryOutlines.js';

// Web Mercator, so the alignments keep their shape at Nigerian latitudes.
//
// Both axes have to come out in the SAME unit or the drawing is sheared: the
// Y term below is in radians, so longitude is converted to radians too. Taking
// longitude in degrees against a radian Y squashes the map by a factor of
// 180/pi -- about 57 -- which collapsed the whole country into a 20-pixel band.
const RAD = Math.PI / 180;
const mercatorX = (lng) => lng * RAD;
const mercatorY = (lat) => {
  const phi = Math.max(-85, Math.min(85, lat)) * RAD;
  return Math.log(Math.tan(Math.PI / 4 + phi / 2));
};

const ROAD_COLOR = { LCCH: '#1d4ed8', SBSH: '#b45309' };
const TIER_COLOR = { surveyed: '#047857', geocoded: '#1d4ed8' };

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Build the print-only map section.
 *
 * @param {object} data   the /places payload: {alignments, places, tiers}
 * @param {string} origin absolute origin for the links, e.g. https://host
 * @param {object} [scope] what the filter selects, from mapScope.resolveScope.
 *        Omitted or null means no filter: every yard, exactly as before.
 * @returns {string} HTML for a .sk-printmap block, or '' when there is nothing
 *          to draw -- an empty string rather than an empty frame, so the PDF
 *          simply has no map section instead of a blank box captioned as one.
 */
export function buildPrintMap(data, origin, scope) {
  if (!data || !data.alignments || !Array.isArray(data.places)) return '';

  // Le filtre, applique ici comme a l ecran.
  //
  // Avant, cette fonction recevait la liste complete et dessinait les 65
  // chantiers quel que soit le filtre. Un PDF exporte sous "Kebbi Yard"
  // montrait donc tout le pays, sous une couverture qui annoncait un seul
  // chantier -- le lecteur ne pouvait pas savoir lequel des 65 points etait
  // celui dont parlait le rapport.
  //
  // inSet et alignSet viennent du MEME resolveur que la carte a l ecran
  // (mapScope.js), donc les deux cartes ne peuvent pas diverger.
  const narrowed = !!(scope && scope.kind && scope.kind !== 'all');
  const keepYard = (p) => !narrowed || scope.inSet.has(p.site);
  const keepAlign = (f) => !narrowed || scope.alignSet.has(f.properties.id);

  const inScope = data.places.filter(keepYard);
  const pins = inScope.filter((p) => p.lng != null && p.lat != null);
  const lines = [];
  data.alignments.features.filter(keepAlign).forEach((f) => {
    const g = f.geometry;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    parts.forEach((part) => {
      if (Array.isArray(part) && part.length > 1) lines.push({ road: f.properties.road, pts: part });
    });
  });
  // Un filtre qui ne designe rien rend une section vide, pas une carte du
  // Nigeria vide: une carte sans epingle sous un filtre se lit comme "aucun
  // chantier ici", ce qui est faux -- le filtre ne touche simplement rien.
  if (!pins.length && !lines.length) return '';

  // Fit to everything that will be drawn, in projected units.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const see = (lng, lat) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    const px = mercatorX(lng), py = mercatorY(lat);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };
  // Nigeria first, so the frame is the country rather than whatever the pins
  // happen to span. Fitting to the data alone cropped to the pins and left a
  // reader with no idea what they were looking at.
  (COUNTRIES.Nigeria || []).forEach((ring) => ring.forEach((c) => see(c[0], c[1])));
  pins.forEach((p) => see(p.lng, p.lat));
  lines.forEach((l) => l.pts.forEach((c) => see(c[0], c[1])));
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return '';

  // A fixed page-shaped box with the country fitted inside it, rather than a box
  // shaped by the data. The data reaches from Lagos to Sokoto, which is taller
  // than it is wide; letting that set the aspect produced a portrait map that
  // ran off the bottom of a landscape page.
  const W = 1000;
  const H = 580;
  const PAD = 26;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  // Centre whatever slack the fit leaves on the other axis.
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;

  const x = (lng) => offX + (mercatorX(lng) - minX) * scale;
  const y = (lat) => offY + (maxY - mercatorY(lat)) * scale;

  // Thin the alignments: 5,400 vertices across twelve features is far more than
  // a printed page resolves, and every one of them is bytes in the PDF.
  const thin = (pts) => {
    const step = Math.max(1, Math.ceil(pts.length / 400));
    const out = pts.filter((_, i) => i % step === 0);
    if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
    return out;
  };

  // ONE path element per road, not one per fragment.
  //
  // The CAD import leaves the twelve alignments shattered into about 1,230
  // separate line parts. Drawing each as its own <path> is valid SVG and prints
  // as nothing useful: Chrome turns every single element into its own PDF Form
  // XObject, so the page carried 1,231 `Do` calls and the roads did not survive
  // the trip into a reader -- the map arrived as pins on blank paper. A single
  // path per road with the fragments as subpaths of one `d` draws identically
  // and collapses to two XObjects.
  const byRoad = new Map();
  lines.forEach((l) => {
    const key = l.road || 'other';
    if (!byRoad.has(key)) byRoad.set(key, []);
    byRoad.get(key).push(thin(l.pts));
  });
  // The basemap. Neighbours as hairlines so Nigeria is not an island; Nigeria
  // filled and outlined so the coast and the borders give the pins somewhere to
  // be. Drawn first, under everything.
  const ringPath = (ring) => ring
    .map((c, i) => (i ? 'L' : 'M') + x(c[0]).toFixed(1) + ' ' + y(c[1]).toFixed(1))
    .join(' ') + ' Z';
  const neighbours = Object.entries(COUNTRIES)
    .filter(([name]) => name !== 'Nigeria')
    .map(([, rings]) => rings.map(ringPath).join(' '))
    .join(' ');
  const basemap =
    '<path d="' + neighbours + '" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="0.8"/>'
    + '<path d="' + (COUNTRIES.Nigeria || []).map(ringPath).join(' ')
    + '" fill="#ffffff" stroke="#94a3b8" stroke-width="1.4"/>';

  const paths = [...byRoad.entries()].map(([road, parts]) => {
    const d = parts.map((pts) => pts
      .map((c, i) => (i ? 'L' : 'M') + x(c[0]).toFixed(1) + ' ' + y(c[1]).toFixed(1))
      .join(' ')).join(' ');
    return '<path d="' + d + '" fill="none" stroke="' + (ROAD_COLOR[road] || '#475569')
      + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
  }).join('');

  // Numbered, west to east, so the key below reads in the order the eye travels
  // and the numbers on the page are findable. Fifty-one names written on the map
  // would collide into illegibility around Lagos and Uyo; a number is two
  // characters and a key costs four lines.
  const ordered = pins.slice().sort((a, b) => a.lng - b.lng || a.lat - b.lat);
  ordered.forEach((p, i) => { p.__n = i + 1; });

  // A surveyed position is a filled dot; a geocoded one is a ring, because it
  // locates a town and not a gate and must not read as a fix.
  const marks = ordered.map((p) => {
    const cx = x(p.lng), cy = y(p.lat);
    const c = TIER_COLOR[p.tier] || '#64748b';
    const dot = p.tier === 'surveyed'
      ? '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="5.5" fill="' + c + '" stroke="#fff" stroke-width="2"/>'
      : '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4" fill="#fff" stroke="' + c + '" stroke-width="1.8"/>';
    // The number sits up and to the right, with a white halo so it stays
    // readable where it crosses an alignment.
    const label = '<text x="' + (cx + 6.5).toFixed(1) + '" y="' + (cy - 5).toFixed(1) + '"'
      + ' font-size="10" font-family="system-ui, sans-serif" fill="#0f172a"'
      + ' stroke="#f8fafc" stroke-width="2.5" paint-order="stroke">' + p.__n + '</text>';
    return dot + label;
  }).join('');

  const svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" '
    + 'role="img" aria-label="The LCCH and SBSH alignments with the yards that report against them" '
    + 'style="width:100%;height:auto;display:block">'
    + '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#eaf1f7"/>'
    + basemap + paths + marks
    + '</svg>';

  const hrefOf = (p) => origin + '/esg-dashboard?org='
    + encodeURIComponent(p.org || 'Hitech Construction') + '&site=' + encodeURIComponent(p.site);
  const whereOf = (p) => (p.located ? (p.site_name + ' — ' + p.located) : p.site_name);

  // One link per pin, positioned as a percentage of the box so it tracks the
  // SVG at whatever size the printer scales it to.
  const links = ordered.map((p) => {
    const left = ((x(p.lng) / W) * 100).toFixed(3);
    const top = ((y(p.lat) / H) * 100).toFixed(3);
    return '<a class="sk-printmap-pin" href="' + esc(hrefOf(p)) + '" title="' + esc(whereOf(p)) + '"'
      + ' style="left:' + left + '%;top:' + top + '%"><span>' + esc(p.site_name) + '</span></a>';
  }).join('');

  // The key. Every entry is the same link as its pin, which matters in print:
  // a name in a list is a far easier click target than a four-point dot, and
  // some readers only show link cursors over text.
  const index = ordered.map((p) => '<li><a href="' + esc(hrefOf(p)) + '" title="' + esc(whereOf(p)) + '">'
    + '<b>' + p.__n + '</b> ' + esc(p.site_name)
    + (p.tier === 'surveyed' ? ' <i class="sk-pm-surveyed" aria-hidden="true"></i>' : '')
    + '</a></li>').join('');

  // Les comptes de la legende se recalculent sur le perimetre.
  //
  // data.tiers est le decompte du registre ENTIER. Le reutiliser tel quel sous
  // un filtre affichait "48 surveyed" a cote d une carte portant une epingle.
  // Sous filtre on recompte donc sur inScope; sans filtre on garde le compte
  // du serveur, qui fait autorite.
  const t = narrowed
    ? inScope.reduce((acc, p) => {
      const k = p.tier || 'unplaced';
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {})
    : (data.tiers || {});
  const legend = [
    ['surveyed', 'Surveyed position', t.surveyed],
    ['geocoded', 'Town located, not the yard gate', t.geocoded],
    ['corridor', 'Section known, position not', t.corridor],
    ['unplaced', 'No location recorded', t.unplaced],
  ].filter((r) => r[2]).map((r) => '<li><i class="sk-pm-' + r[0] + '"></i>'
    + esc(r[1]) + ' <b>' + r[2] + '</b></li>').join('');

  // La liste des chantiers sans position se restreint elle aussi, sinon un
  // export filtre sur un seul chantier listait dessous les 43 autres qui n ont
  // pas de coordonnees -- des noms qui n ont rien a voir avec le rapport.
  const offMap = inScope.filter((p) => p.lng == null || p.lat == null);
  const offList = offMap.length
    ? '<p class="sk-printmap-off"><b>' + offMap.length + ' of ' + inScope.length
      + ' yards have no position in any system this report can read:</b> '
      + offMap.map((p) => esc(p.site_name)).join(' · ') + '.</p>'
    : '';

  // La legende dit ce qui est montre, et sous filtre elle le dit EN PREMIER.
  //
  // Sans cela, une carte filtree est indiscernable d une carte ou le reste du
  // pays n aurait rien: le lecteur d un PDF n a pas le filtre sous les yeux.
  // scope.title et scope.note sont la formulation de la carte a l ecran, mot
  // pour mot, pour que le papier et l ecran se lisent pareil.
  const quoi = narrowed
    ? '<b>' + esc(scope.title) + '</b> '
      + (pins.length === 1
        ? 'One yard, shown alone because the dashboard was filtered to it. '
        : pins.length + ' yards, shown alone because the dashboard was filtered. ')
      + (scope.note ? esc(scope.note) + ' ' : '')
      + 'The rest of the register is not absent from the project, only out of this selection. '
    : 'The two alignments as surveyed, and the ' + pins.length + ' yards that carry a position. ';

  return '<div class="sk-printmap">'
    + '<h3>Where the work is</h3>'
    + '<p class="sk-printmap-note">' + quoi
    + 'Every yard on the map is a link: opening it in a '
    + 'PDF reader goes to the live dashboard filtered to that yard. A hollow ring is the settlement a '
    + 'yard is named after rather than the yard itself, so it may be some kilometres out.</p>'
    + '<div class="sk-printmap-box">' + svg + links + '</div>'
    + '<ul class="sk-printmap-key">' + legend + '</ul>'
    + '<ol class="sk-printmap-index">' + index + '</ol>'
    + offList
    + '</div>';
}
