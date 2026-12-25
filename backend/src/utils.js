const ROLES = ['customer', 'gardener', 'decorator', 'admin'];
const PUBLIC_ROLES = ['customer', 'gardener', 'decorator'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// The user as the app sees it (no password hash, reset codes or session data).
function publicUser(u) {
  if (!u) return null;
  return typeof u.toPublic === 'function' ? u.toPublic() : u;
}

// At least 6 characters mixing letters and numbers. No maximum length.
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 6) return 'Password must be at least 6 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must include letters and numbers.';
  return null;
}

// Copies only allowed keys from a request body.
function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}

const trimStr = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Pakistan is UTC+5 all year. Dates and seasons in the app follow Pakistan time even when the
// server runs in another time zone. pkNow() is a Date whose UTC fields read as Pakistan
// wall-clock time, so use getUTC...() on it.
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;
const pkNow = (now = Date.now()) => new Date(Number(now) + PK_OFFSET_MS);
const pkToday = (now) => pkNow(now).toISOString().slice(0, 10); // 'YYYY-MM-DD'
const pkMonth = (now) => pkNow(now).getUTCMonth() + 1; // 1-12

// Pakistani mobile numbers (03XX XXXXXXX, +92 3XX XXXXXXX, 923XXXXXXXXX) as '+92 3XX XXXXXXX', or null.
function normalisePhone(v) {
  const m = String(v || '')
    .replace(/[\s\-().]/g, '')
    .match(/^(?:\+92|0092|92|0)?(3\d{9})$/);
  return m ? `+92 ${m[1].slice(0, 3)} ${m[1].slice(3)}` : null;
}

// The phone number on a profile: a mobile, a landline or a full international number.
// '' stays '' (it is optional); null means it isn't a phone number.
const PHONE_ERROR = 'Please enter a valid phone number, for example 0300 1234567.';
function profilePhone(v) {
  const text = typeof v === 'string' ? v.trim() : '';
  if (!text) return '';
  const digits = text.replace(/[\s\-().]/g, '');
  const local = /^(?:\+92|0092|0)[1-9]\d{8,9}$/.test(digits) && !/^(?:\+92|0092|0)3/.test(digits);
  const abroad = /^\+(?!92)[1-9]\d{7,14}$/.test(digits);
  return normalisePhone(text) || (local || abroad ? text.slice(0, 30) : null);
}

module.exports = { ROLES, PUBLIC_ROLES, EMAIL_RE, publicUser, passwordProblem, pick, trimStr, pkNow, pkToday, pkMonth, normalisePhone, profilePhone, PHONE_ERROR };
