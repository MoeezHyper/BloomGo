// "Continue with Google" via the browser, so it works in Expo Go (no native build):
//   app -> /begin (random state) -> /start -> Google consent -> /callback (code exchanged
//   here, the client secret never leaves the server) -> the API verifies Google's ID token
//   and signs the person in -> the result waits under the app's state until the app
//   collects it from /result. Only the state travels back through the app link.
// Without GOOGLE_CLIENT_ID, and only when GOOGLE_LOCAL_TEST=1 outside production (as
// "npm start" sets), /start shows a local test-account picker instead, so the whole flow
// can be tried offline during development. It never signs in to an admin account.
const crypto = require('crypto');
const express = require('express');
const { APP_NAME, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, GOOGLE_LOCAL_TEST, IS_DEV, JWT_SECRET } = require('../config');
const User = require('../models/User');
const { EMAIL_RE } = require('../utils');
const { signInWithGoogleIdentity } = require('../services/accounts');

const router = express.Router();
const configured = !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
const localMode = !configured && GOOGLE_LOCAL_TEST && IS_DEV;
// Signs the state we round-trip through Google so the return address can't be swapped.
const STATE_KEY = crypto.createHmac('sha256', JWT_SECRET).update('google-sign-in-state').digest();
const STATE_TTL_MS = 10 * 60 * 1000;
const RESULT_TTL_MS = 5 * 60 * 1000;
// Finished sign-ins waiting for the app to collect them, keyed by the app's random state. Single use.
const results = new Map();

// Only hand control back to the app itself: Expo Go or the installed app's scheme, or the
// web app's /google-auth page. A web return must be on this machine (localhost) or on the
// same host as this API (the built web app is served from here; the dev server runs on
// another port of the same host), so the sign-in can't be bounced to someone else's site.
// `req` is absent when re-checking a return address we signed ourselves in /start.
const APP_SCHEME_RE = /^(exp|exps|smarthomegardening):\/\//;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
function allowedReturn(url, req) {
  const raw = String(url || '');
  if (APP_SCHEME_RE.test(raw)) return true;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.pathname !== '/google-auth' || u.username || u.password) return false;
  if (!req) return true;
  return LOOPBACK.has(u.hostname) || u.hostname === req.hostname;
}
const isWebReturn = (url) => /^https?:$/.test(url.protocol);

const sign = (data) => crypto.createHmac('sha256', STATE_KEY).update(data).digest('base64url');
function packState(redirect, appState) {
  const data = Buffer.from(JSON.stringify({ r: redirect, s: appState, t: Date.now() })).toString('base64url');
  return `${data}.${sign(data)}`;
}
function unpackState(state) {
  const [data, mac] = String(state || '').split('.');
  if (!data || !mac || mac.length !== 43 || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(sign(data)))) return null;
  const parsed = JSON.parse(Buffer.from(data, 'base64url').toString());
  if (Date.now() - parsed.t > STATE_TTL_MS || !allowedReturn(parsed.r)) return null;
  return parsed;
}

const redirectUri = (req) => GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/auth/google/callback`;

// Asks Google to confirm the ID token is genuine, unexpired and issued for our client.
async function verifyGoogleIdToken(idToken) {
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  const info = await r.json().catch(() => ({}));
  if (!r.ok || !info.sub) throw new Error(info.error_description || 'invalid ID token');
  if (info.aud !== GOOGLE_CLIENT_ID) throw new Error('ID token was issued for another app');
  if (info.email_verified !== 'true' && info.email_verified !== true) throw new Error('Google email is not verified');
  return { googleId: `google:${info.sub}`, email: String(info.email || '').toLowerCase(), name: info.name || '' };
}

// Chrome won't always follow a server redirect into an app scheme, so hand back with a
// page that switches automatically and offers a button if it doesn't.
// Android Chrome hands app links over most reliably in its intent:// form.
function androidIntent(url) {
  const scheme = url.protocol.replace(':', '');
  const pkg = scheme === 'exp' || scheme === 'exps' ? ';package=host.exp.exponent' : '';
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme}${pkg};end`;
}

function backToApp(req, res, st, result) {
  if (st.s && st.s.length >= 16) results.set(st.s, { result: { ...result, state: st.s }, at: Date.now() });
  const url = new URL(st.r);
  url.searchParams.set('state', st.s);
  if (result.error) url.searchParams.set('error', result.error);
  // The intent:// form is only for app schemes; a web return is an ordinary link on every browser.
  const href = esc(!isWebReturn(url) && /Android/i.test(req.get('user-agent') || '') ? androidIntent(url) : url.toString());
  const failed = !!result.error;
  const why = result.error === 'suspended' ? 'This account has been suspended. Contact support.' : 'Google sign-in didn’t finish.';
  res.send(
    page(
      'Return to the app',
      `<span class="tag">${failed ? 'Sign-in not completed' : 'Signed in'}</span><h1>Return to ${esc(APP_NAME)}</h1>
<p>${failed ? why : 'You’re signed in with Google.'} If the app doesn’t open by itself, tap the button or close this tab (✕).</p>
<a href="${href}" id="go" class="btn">Return to the app</a>
<script>setTimeout(function(){location.replace(document.getElementById('go').href)},150)</script>`
    )
  );
}

async function finish(req, res, st, identity) {
  try {
    backToApp(req, res, st, await signInWithGoogleIdentity(identity));
  } catch (e) {
    console.error('[google] sign-in failed:', e.message);
    backToApp(req, res, st, { error: 'google_failed' });
  }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function page(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:system-ui,-apple-system,Roboto,sans-serif;background:#FAF7F2;color:#15241C;display:flex;min-height:100vh;align-items:center;justify-content:center}
.card{background:#fff;border:1px solid #E7E0D3;border-radius:24px;padding:28px 24px;width:min(420px,90vw);box-shadow:0 8px 30px rgba(24,59,39,.08)}
h1{font-size:22px;margin:0 0 6px}p{color:#76857C;font-size:14px;line-height:1.5;margin:0 0 18px}
label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}input{box-sizing:border-box;width:100%;height:48px;border:1.2px solid #E7E0D3;border-radius:14px;padding:0 14px;font-size:15px}
button,.acct{display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;border-radius:14px;font-size:15px;cursor:pointer}
button{justify-content:center;height:50px;border:0;background:#183B27;color:#fff;font-weight:600;margin-top:18px}
.btn{display:flex;align-items:center;justify-content:center;height:50px;border-radius:14px;background:#183B27;color:#fff;font-weight:600;font-size:15px;margin-top:18px;text-decoration:none}
.acct{justify-content:flex-start;border:1px solid #E7E0D3;background:#fff;padding:12px 14px;margin-bottom:10px;color:#15241C;text-align:left;height:auto}
.av{width:36px;height:36px;border-radius:18px;background:#DFEADE;display:flex;align-items:center;justify-content:center;font-weight:700;color:#183B27}
.tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:1.5px;color:#28543B;text-transform:uppercase;margin-bottom:10px}
small{display:block;color:#76857C;font-size:12px}</style></head><body><div class="card">${body}</div></body></html>`;
}

// The app asks for a random state first (no native crypto needed in Expo Go).
router.post('/begin', (_req, res) => res.json({ state: crypto.randomBytes(24).toString('base64url') }));

router.get('/start', (req, res) => {
  const { redirect, state = '' } = req.query;
  if (!allowedReturn(redirect, req)) return res.status(400).send(page('Invalid request', '<h1>Invalid request</h1><p>Unknown return address.</p>'));
  const packed = packState(redirect, String(state).slice(0, 100));

  if (localMode) {
    const sample = [
      { name: 'Test Gardener', email: 'google.tester@gmail.com' },
      { name: 'Sara Ahmed', email: 'sara@demo.com' },
    ];
    return res.send(
      page(
        'Choose an account',
        `<span class="tag">Local test mode</span><h1>Sign in with Google</h1>
<p>Google sign-in isn’t set up on this server yet, so this test page stands in for Google. Pick an account or enter any email.</p>
${sample
  .map(
    (a) => `<form method="get" action="local"><input type="hidden" name="state" value="${esc(packed)}"><input type="hidden" name="name" value="${esc(a.name)}"><input type="hidden" name="email" value="${esc(a.email)}">
<button class="acct" type="submit"><span class="av">${esc(a.name[0])}</span><span>${esc(a.name)}<small>${esc(a.email)}</small></span></button></form>`
  )
  .join('')}
<form method="get" action="local"><input type="hidden" name="state" value="${esc(packed)}">
<label>Name</label><input name="name" placeholder="Your name" required>
<label>Email</label><input name="email" type="email" placeholder="you@gmail.com" required>
<button type="submit">Continue</button></form>`
      )
    );
  }

  if (!configured) {
    return res
      .status(503)
      .send(page('Google sign-in not set up', '<h1>Google sign-in isn’t set up yet</h1><p>Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to backend/.env (see README), then restart.</p>'));
  }
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: packed,
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

router.get('/callback', async (req, res) => {
  const st = unpackState(req.query.state);
  if (!st) return res.status(400).send(page('Sign-in expired', '<h1>This sign-in link expired</h1><p>Go back to the app and try again.</p>'));
  if (req.query.error) return backToApp(req, res, st, { error: String(req.query.error) });
  let identity;
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(req.query.code || ''),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri(req),
        grant_type: 'authorization_code',
      }),
    });
    const data = await r.json();
    if (!r.ok || !data.id_token) throw new Error(data.error_description || data.error || 'token exchange failed');
    identity = await verifyGoogleIdToken(data.id_token);
  } catch (e) {
    console.error('[google] sign-in failed:', e.message);
    return backToApp(req, res, st, { error: 'google_failed' });
  }
  await finish(req, res, st, identity);
});

// Local test mode only: a stand-in Google identity for the email entered on the picker.
// GET like Google's own redirect: Chrome won't hand a POST redirect over to the app.
router.get('/local', async (req, res) => {
  if (!localMode) return res.status(404).end();
  const st = unpackState(req.query.state);
  if (!st) return res.status(400).send(page('Sign-in expired', '<h1>This sign-in link expired</h1><p>Go back to the app and try again.</p>'));
  const email = String(req.query.email || '').trim().toLowerCase();
  const name = String(req.query.name || '').trim().slice(0, 80) || email.split('@')[0];
  if (!EMAIL_RE.test(email)) return res.status(400).send(page('Invalid email', '<h1>Please enter a valid email</h1>'));
  if (await User.exists({ email, role: 'admin' })) {
    return res.status(403).send(page('Not available', '<h1>Not available in test mode</h1><p>Admin accounts sign in with their password.</p>'));
  }
  const googleId = `local:${crypto.createHash('sha256').update(email).digest('hex').slice(0, 20)}`;
  await finish(req, res, st, { googleId, email, name });
});

router.get('/result', (req, res) => {
  const now = Date.now();
  for (const [k, v] of results) if (now - v.at > RESULT_TTL_MS) results.delete(k);
  const key = String(req.query.state || '');
  const entry = results.get(key);
  if (!entry) return res.status(404).json({ error: 'No sign-in result.' });
  results.delete(key);
  res.json(entry.result);
});

router.get('/status', (_req, res) => res.json({ available: configured || localMode, mode: configured ? 'google' : localMode ? 'local' : 'off', app: APP_NAME }));

module.exports = router;
