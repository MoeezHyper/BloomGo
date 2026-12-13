const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Optional backend/.env. Loaded here rather than with node --env-file so the dev
// watcher doesn't need to know about it. Real environment variables win.
const ENV_FILE = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const DATA_DIR = path.join(__dirname, '..', 'data');

// Sessions are signed with JWT_SECRET. Without one in .env, a random secret is made
// once and kept in backend/data/.jwt-secret (git-ignored) so sign-ins survive restarts.
function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.jwt-secret');
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (saved.length >= 32) return saved;
  } catch {}
  const secret = crypto.randomBytes(48).toString('base64url');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, secret);
  return secret;
}

module.exports = {
  APP_NAME: 'Smart Home Gardening and Decoration System',
  PORT: Number(process.env.PORT) || 4000,
  PUBLIC_DIR: path.join(__dirname, '..', 'public'),
  UPLOAD_DIR: path.join(__dirname, '..', 'uploads'),
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smart_home_gardening',
  JWT_SECRET: jwtSecret(),
  // Development shortcuts (reset codes shown in the app, Google test page) are never
  // available when NODE_ENV=production. Set it on every shared deployment.
  IS_DEV: process.env.NODE_ENV !== 'production',
  // Password reset emails. Without SMTP settings the code is logged and returned in dev.
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  MAIL_FROM: process.env.MAIL_FROM || '',
  // Google sign-in: an OAuth "Web application" client from Google Cloud Console.
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || '',
  // Opt-in stand-in for Google when it isn't configured ("npm start" turns it on).
  GOOGLE_LOCAL_TEST: process.env.GOOGLE_LOCAL_TEST === '1',
};
