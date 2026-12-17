// Guards for the front end's security set-up. They read files, not a browser,
// and fail when a change would quietly undo a protection:
//  - the page policy (CSP) runs only scripts from this site;
//  - no HTML page carries inline script or loads script from another site;
//  - the session token never comes back into page-readable storage;
//  - raw-HTML injection points stay the reviewed ones.
// If one of these fails, the fix is almost always to change the new code, not
// the test. See the comments next to each check.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function stripHtmlComments(input) {
  let prev;
  let out = input;
  do {
    prev = out;
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  } while (out !== prev);
  return out;
}

function cspDirectives() {
  const vercel = JSON.parse(read('vercel.json'));
  const all = vercel.headers.find(h => h.source === '/(.*)');
  const csp = all.headers.find(h => h.key === 'Content-Security-Policy').value;
  return Object.fromEntries(csp.split(';').map(d => d.trim()).filter(Boolean)
    .map(d => { const [k, ...v] = d.split(/\s+/); return [k, v]; }));
}

test('CSP: scripts only from this site -- no inline, no eval, no other host', () => {
  const d = cspDirectives();
  assert.deepEqual(d['script-src'], ["'self'"]);
  for (const [name, values] of Object.entries(d)) {
    assert.ok(!values.includes("'unsafe-eval'"), `${name} allows eval`);
  }
  assert.deepEqual(d['object-src'], ["'none'"]);
  assert.deepEqual(d['base-uri'], ["'self'"]);
  assert.ok(d['frame-ancestors'], 'framing by other sites must be refused');
});

// Inline <script> is refused by the CSP and would break the page in
// production only. Put the code in a .js file next to the page instead.
for (const page of ['client/public/index.html', 'client/public/esg-dash/index.html']) {
  test(`${page}: no inline script, no script from another site`, () => {
    const html = read(page);
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      const attrs = m[1];
      const src = (attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1];
      assert.ok(src, `inline <script> found in ${page}: move it into a .js file`);
      assert.ok(!/^(https?:)?\/\//i.test(src), `${page} loads a script from another site: ${src}`);
      assert.equal(m[2].trim(), '', `<script src> with a body in ${page}`);
    }
    assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(stripHtmlComments(html)),
      `inline event handler (onclick=...) in ${page}: attach it from a .js file`);
  });
}

function sourceFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(jsx?|tsx?)$/.test(f)) out.push(p);
    }
  })(path.join(ROOT, dir));
  return out;
}

// The session is an HttpOnly cookie. Writing a token into localStorage or
// sessionStorage hands it to any script that runs in the page.
test('the session token never goes back into page-readable storage', () => {
  for (const f of sourceFiles('client/src')) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/(localStorage|sessionStorage)\.setItem\(\s*['"][^'"]*token/i.test(src),
      `${path.relative(ROOT, f)} stores a token in web storage`);
    assert.ok(!/Authorization['"]?\s*[:=]\s*[`'"]Bearer/.test(src),
      `${path.relative(ROOT, f)} sends a bearer token from the browser`);
  }
});

// Raw HTML is where user text turns into running code. These are the places
// that were reviewed and escape what they insert; a new one needs the same
// review (escape every value, or build the DOM with textContent) and then a
// line here.
const REVIEWED_HTML_SINKS = {
  'client/src/pages/GlobalDashboard.jsx': 1, // print map, built by printMap.js with esc()
  'client/src/pages/MapPage.jsx': 4,         // marker + popups, every value through esc()
};

test('raw-HTML injection points are only the reviewed ones', () => {
  const found = {};
  for (const f of sourceFiles('client/src')) {
    const n = (fs.readFileSync(f, 'utf8')
      .match(/dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|document\.write|\.setHTML\(/g) || []).length;
    if (n) found[path.relative(ROOT, f).split(path.sep).join('/')] = n;
  }
  assert.deepEqual(found, REVIEWED_HTML_SINKS);
});
