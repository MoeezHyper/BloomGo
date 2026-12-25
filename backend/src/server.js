const express = require('express');
const compression = require('compression');
const cors = require('cors');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { APP_NAME, PORT, PUBLIC_DIR, UPLOAD_DIR } = require('./config');
const db = require('./db');
const { seedAll } = require('./data/seed');
const { mailConfigured } = require('./services/mailer');

const app = express();
app.use(cors());
// gzip JSON and text responses (images are already compressed and are skipped by default).
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '1mb' }));
// Express leaves req.body undefined when nothing is sent; the routes expect an object.
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});
app.use(express.static(PUBLIC_DIR, { maxAge: '7d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', fallthrough: false }));

app.use((req, _res, next) => {
  if (req.path.startsWith('/api')) console.log(`${new Date().toLocaleTimeString()}  ${req.method} ${req.path.startsWith('/api/auth/google') ? req.path : req.originalUrl}`);
  next();
});

// HTTP caching for API GETs. Express adds an ETag to every JSON reply and answers a matching
// If-None-Match with 304 (whatever Cache-Control says), so the app's in-memory cache can
// revalidate cheaply while nothing private is ever written to an HTTP cache on disk.
// - Static catalog data, identical for every user: short private max-age, successful replies only.
// - Everything else (per-user, live, and every /api/auth/* route incl. the Google sign-in pages
//   and the one-time token result): no-store.
const PUBLIC_CATALOG = [
  /^\/api\/flowers\/meta\/filters$/,
  /^\/api\/seasonal\/cities$/,
  /^\/api\/decor\/catalog$/,
  /^\/api\/gifts\/catalog$/,
  /^\/api\/gifts\/templates(\/[^/]+)?$/,
  /^\/api\/bookings\/services$/,
];
const NO_STORE = 'private, no-store';
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', NO_STORE);
  res.vary('Authorization');
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const path = req.baseUrl + req.path;
  if (!path.startsWith('/api/auth') && PUBLIC_CATALOG.some((re) => re.test(path))) {
    // Decide when the headers go out, so 404s and errors on these paths stay no-store.
    // These sit behind sign-in on some routes, so "private": only the device may cache them.
    const writeHead = res.writeHead;
    res.writeHead = function (statusCode, ...rest) {
      const status = typeof statusCode === 'number' ? statusCode : res.statusCode;
      if ((status === 200 || status === 304) && res.getHeader('Cache-Control') === NO_STORE) res.setHeader('Cache-Control', 'private, max-age=300');
      return writeHead.call(this, statusCode, ...rest);
    };
  }
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, name: APP_NAME, db: db.mongoose.connection.readyState === 1 }));
app.use('/api/auth/google', require('./routes/googleAuth'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/flowers', require('./routes/flowers'));
app.use('/api/seasonal', require('./routes/seasonal'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/decor', require('./routes/decor'));
app.use('/api/gifts', require('./routes/gifts'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// The web app (built with `npm run build:web`) is served from the same address as the API,
// so the browser needs no extra server. Any non-API page falls back to index.html and
// the app's router takes over.
const WEB_DIR = path.resolve(__dirname, '../../frontend/dist');
const webBuilt = () => fs.existsSync(path.join(WEB_DIR, 'index.html'));
app.use(express.static(WEB_DIR, { index: false, maxAge: '1h' }));
app.get(/^\/(?!api\/|uploads\/|images\/).*/, (req, res, next) => {
  // Pages have no file extension. A missing file (say an old script after a rebuild) gets a
  // 404 rather than the page, which the browser would otherwise try to run as a script.
  if (!webBuilt() || !req.accepts('html') || path.extname(req.path)) return next();
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(WEB_DIR, 'index.html'));
});
app.use((err, _req, res, _next) => {
  if (err.status === 404 || err.statusCode === 404) return res.status(404).json({ error: 'Not found.' });
  const status = err.status || err.statusCode;
  if (status === 413) return res.status(413).json({ error: 'That is too large to send.' });
  if (status >= 400 && status < 500) return res.status(status).json({ error: 'The request could not be read.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

async function start() {
  const conn = await db.connect();
  console.log(`[db] MongoDB connected (${conn.name})`);
  await seedAll();
  app.listen(PORT, '0.0.0.0', () => {
    const lan = Object.values(os.networkInterfaces())
      .flat()
      .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
    console.log(`\n🌿 ${APP_NAME} API`);
    console.log(`   Local:    http://localhost:${PORT}`);
    if (lan) console.log(`   Network:  http://${lan}:${PORT}`);
    console.log(`   Web app:  ${webBuilt() ? `http://localhost:${PORT}` : 'not built yet (npm run build:web)'}`);
    console.log(`   Reset codes: ${mailConfigured ? 'sent by email (SMTP)' : 'shown in this console and in the app (no SMTP set)'}`);
    console.log('   Demo logins: sara@demo.com / ali@demo.com / hina@demo.com (Demo12), admin@shgds.app (Admin1)\n');
  });
}

start().catch((e) => {
  console.error('[api] Failed to start:', e);
  process.exit(1);
});
