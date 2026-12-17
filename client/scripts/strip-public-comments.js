// Runs after `npm run build` (the "postbuild" script).
//
// The Global ESG Dashboard's scripts live in client/public/esg-dash and are
// copied into the build verbatim, where anyone can fetch them without signing
// in. Their comments explain the calculations with real figures from the
// registers -- a fatality and where it happened, workforce totals, overdue
// lender items -- while the same data behind /api/esg-dashboard is limited to a
// few accounts. This strips every comment from the BUILT copies, so the
// readable source stays in the repository and nothing public carries them.
// Only comments are removed: no compression, no renaming, so the code runs
// exactly as written.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

// CRA writes the build to BUILD_PATH, which client/.env.production sets to
// ../public. react-scripts reads that file itself, so it is not in this
// script's environment: read it the same way.
function buildPath() {
  if (process.env.BUILD_PATH) return process.env.BUILD_PATH;
  for (const f of ['.env.production.local', '.env.local', '.env.production', '.env']) {
    const file = path.resolve(__dirname, '..', f);
    if (!fs.existsSync(file)) continue;
    const m = fs.readFileSync(file, 'utf8').match(/^\s*BUILD_PATH\s*=\s*(.+?)\s*$/m);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return 'build';
}
const buildDir = path.resolve(__dirname, '..', buildPath());
const targets = [path.join(buildDir, 'esg-dash', 'js'), path.join(buildDir, 'esg-dash', 'data')];

(async () => {
  let stripped = 0;
  for (const dir of targets) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.js') || name.endsWith('.min.js')) continue;
      const file = path.join(dir, name);
      const code = fs.readFileSync(file, 'utf8');
      const out = await minify(code, {
        compress: false,
        mangle: false,
        format: { comments: false, beautify: true },
      });
      if (typeof out.code !== 'string') throw new Error(`terser produced nothing for ${file}`);
      fs.writeFileSync(file, out.code);
      stripped++;
    }
  }
  // The dashboard folder's README describes the internals; it is not needed
  // by the page and does not belong on the public site.
  const readme = path.join(buildDir, 'esg-dash', 'README.md');
  if (fs.existsSync(readme)) fs.unlinkSync(readme);
  console.log(`strip-public-comments: ${stripped} file(s) cleaned in ${buildDir}`);
})().catch((err) => {
  // Fail the build rather than ship the comments.
  console.error('strip-public-comments failed:', err);
  process.exit(1);
});
