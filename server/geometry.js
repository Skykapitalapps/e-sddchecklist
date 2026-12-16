// ---------------------------------------------------------------------------
// Map feature geometry: the shapes the map can actually draw.
//
// POST and PATCH /api/map used to store `coordinates` as any JSON at all, and
// the map pages call .toFixed() and .forEach() on it while rendering. One
// feature with coordinates like ["a","b"] or a bare number, which any field
// account could send, crashed the Site Map -- and the Global ESG Dashboard,
// which draws the same road alignments -- for every user of the workspace.
// ---------------------------------------------------------------------------

const MAX_VERTICES = 50_000; // the largest real feature has about 10,600

const isPos = p => Array.isArray(p) && p.length >= 2 && p.length <= 3
  && p.every(n => typeof n === 'number' && Number.isFinite(n))
  && p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90;

const isLine = (l, min) => Array.isArray(l) && l.length >= min && l.every(isPos);

function countVertices(c) {
  if (!Array.isArray(c)) return 0;
  if (typeof c[0] === 'number') return 1;
  return c.reduce((n, x) => n + countVertices(x), 0);
}

// null when `coordinates` is a valid shape for `type`, otherwise a message.
//   extraction, facility : a point        [lng, lat]
//   road                 : a line         [[lng, lat], ...]            (2+ points)
//                          or several     [[[lng, lat], ...], ...]
//   facility_area        : a ring         [[lng, lat], ...]            (3+ points)
//                          or rings       [[[lng, lat], ...], ...]
function geometryProblem(type, coordinates) {
  const c = coordinates;
  let ok;
  switch (type) {
    case 'extraction':
    case 'facility':
      ok = isPos(c);
      break;
    case 'road':
      ok = isLine(c, 2) || (Array.isArray(c) && c.length >= 1 && c.every(l => isLine(l, 2)));
      break;
    case 'facility_area':
      ok = isLine(c, 3) || (Array.isArray(c) && c.length >= 1 && c.every(r => isLine(r, 3)));
      break;
    default:
      return 'Invalid feature type.';
  }
  if (!ok) return 'Coordinates are not a valid shape for this feature type.';
  if (countVertices(c) > MAX_VERTICES) return `A feature may have at most ${MAX_VERTICES} points.`;
  return null;
}

module.exports = { geometryProblem, isPos };
