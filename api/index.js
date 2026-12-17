require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET environment variable is not set');

const express = require('express');
const cors = require('cors');
const path = require('path');
const { seedIfNeeded } = require('../server/seed');

const app = express();

// Restrict CORS to own origin in production
const allowedOrigin = process.env.FRONTEND_URL || 'https://e-sddchecklist.vercel.app';

// Running the app locally -- `npm run dev`, or the API serving the built client
// on its own -- the browser sends Origin: http://localhost:3000, which was not
// on the list, so every authenticated request failed. The login returned 500
// ("Not allowed by CORS") rather than anything about the credentials, which
// made it look like the password was wrong.
//
// Only outside a Vercel deployment. A localhost origin is allowed in principle
// to carry credentials, so letting one through in production would let a page
// served from the user's own machine make authenticated calls against the live
// API; VERCEL is set on every Vercel runtime, so this never applies there.
const IS_DEPLOYED = !!process.env.VERCEL;
// The trailing slash is optional because on Windows the React dev server's proxy
// rewrites Origin to its target as "http://127.0.0.1:3001/", slash included.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/;
const originAllowed = (origin) => origin === allowedOrigin
  || (!IS_DEPLOYED && LOCAL_ORIGIN.test(origin));

app.use(cors({
  origin: (origin, cb) => {
    // Allow requests with no origin (server-to-server, curl) and the known frontend
    if (!origin || originAllowed(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));

// Security headers manually (helmet not reliably available in Vercel serverless)
const TILE_HOSTS = 'https://server.arcgisonline.com https://wayback.maptiles.arcgis.com https://elevation-tiles-prod.s3.amazonaws.com https://demotiles.maplibre.org https://s3-us-west-2.amazonaws.com';
// Uploads go from the browser straight to Supabase Storage through a signed
// URL, so that origin has to be reachable -- without it the browser blocks the
// PUT and the upload fails with no useful message.
const STORAGE_ORIGIN = (() => {
  try { return new URL(process.env.SUPABASE_URL).origin; } catch { return ''; }
})();
const CSP = [
  "default-src 'self'",
  // Tailwind Play CDN + MapLibre need inline/eval; scripts limited to our CDNs
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://cdnjs.cloudflare.com https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${STORAGE_ORIGIN} ${TILE_HOSTS}`,
  `connect-src 'self' ${STORAGE_ORIGIN} ${TILE_HOSTS}`,
  "worker-src 'self' blob:",            // MapLibre web worker
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // 'self', not 'none': the Global ESG Dashboard is a self-contained static
  // page under /esg-dashboard shown in a frame inside the app. Other origins
  // still cannot frame us, so this is no weaker against clickjacking.
  "frame-ancestors 'self'",
].join('; ');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Allow geolocation for our own origin (field-capture GPS); block camera/mic
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('Content-Security-Policy', CSP);
  next();
});

// API routes
// (the workspace is resolved inside requireAuth, so every authenticated
//  request already knows which client it is acting for)
app.use('/api/auth',        require('../server/routes/auth'));
app.use('/api/admin',       require('../server/routes/admin'));
app.use('/api/sections',    require('../server/routes/sections'));
app.use('/api/deliverables',require('../server/routes/deliverables'));
app.use('/api/files',       require('../server/routes/files'));
app.use('/api/grievances',    require('../server/routes/grievances'));
app.use('/api/projects',     require('../server/routes/projects'));
// Same shared registry; the grievance pages still call it by its old path
app.use('/api/grv-projects', require('../server/routes/projects'));
app.use('/api/construction', require('../server/routes/construction'));
app.use('/api/users',        require('../server/routes/users'));
app.use('/api/esg-activities', require('../server/routes/esg-activities'));
app.use('/api/env-monitoring', require('../server/routes/env-monitoring'));
app.use('/api/corridor',     require('../server/routes/corridor'));
app.use('/api/esg-checklist', require('../server/routes/esg-checklist'));
app.use('/api/esg-dashboard', require('../server/routes/esg-dashboard'));
app.use('/api/map',          require('../server/routes/map'));
app.use('/api/chat',         require('../server/routes/chat'));
app.use('/api/calendar',     require('../server/routes/calendar'));
// The daily warning run. Its own gate: a cron request carries no session, so
// this route checks CRON_SECRET rather than requireAuth.
app.use('/api/notify',       require('../server/routes/notify'));

// Serve React build.
//
// client/.env.production sets BUILD_PATH=../public, so `npm run build` writes
// to <repo>/public -- which is also what Vercel serves. This pointed at
// client/build, a directory CRA has not written to since BUILD_PATH was set, so
// running the API locally served whatever stale bundle was left there (two weeks
// out of date at the time this was found, with none of the current tabs).
//
// Invisible in production: on Vercel the static files are served by the CDN from
// public/ and express.static never sees a request for them, so only local runs
// were affected.
const buildDir = path.join(__dirname, '../public');
app.use(express.static(buildDir));
app.get('*', (req, res) => {
  res.sendFile(path.join(buildDir, 'index.html'));
});

seedIfNeeded().catch(console.error);

if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}

module.exports = app;
