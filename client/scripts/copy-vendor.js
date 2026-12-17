// Copies the MapLibre browser bundle out of node_modules into public/vendor,
// so the app serves it from its own origin instead of a CDN. The version is
// always the one in package-lock.json, and the Content-Security-Policy can
// refuse scripts from every other site.
//
// MapLibre stays a classic <script> (window.maplibregl) rather than an import:
// the app bundler would otherwise have to rewrite its web worker. Runs before
// `npm start` and `npm run build`; the copies are not committed.
const fs = require('fs');
const path = require('path');

const src = path.dirname(require.resolve('maplibre-gl/package.json'));
const out = path.resolve(__dirname, '..', 'public', 'vendor', 'maplibre');
fs.mkdirSync(out, { recursive: true });
for (const f of ['maplibre-gl.js', 'maplibre-gl.js.map']) {
  const from = path.join(src, 'dist', f);
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(out, f));
}
const { version } = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
console.log(`copy-vendor: maplibre-gl ${version} -> public/vendor/maplibre`);
