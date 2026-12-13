// Passwords (bcrypt) and signed tokens (JWT) for the app's own sign-in.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');

const COST = 10;
const SESSION_TTL = '30d';
const TICKET_TTL = '15m';

// bcrypt only reads the first 72 bytes, so longer passwords are condensed first
// (there is no maximum length).
const prep = (pw) => (Buffer.byteLength(pw) > 72 ? crypto.createHash('sha256').update(pw).digest('base64') : pw);

const hashPassword = (pw) => bcrypt.hash(prep(String(pw)), COST);
const checkPassword = (pw, hash) => (hash && typeof pw === 'string' ? bcrypt.compare(prep(pw), hash) : Promise.resolve(false));

// Hash used to spend the same time when an email has no account.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', COST);
const burnTime = (pw) => bcrypt.compare(prep(String(pw || '')), DUMMY_HASH).then(() => false);

// Sessions end when tokenVersion changes (password change/reset, suspension).
const signSession = (user) => jwt.sign({ sub: String(user._id), v: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: SESSION_TTL });

function verifySession(token) {
  try {
    const p = jwt.verify(token, JWT_SECRET);
    return p.typ ? null : p;
  } catch {
    return null;
  }
}

// Short-lived proof of a verified Google identity, used to finish sign-up.
const signTicket = ({ email, name, googleId }) => jwt.sign({ typ: 'google-signup', email, name, gid: googleId }, JWT_SECRET, { expiresIn: TICKET_TTL });

function verifyTicket(ticket) {
  try {
    const p = jwt.verify(String(ticket || ''), JWT_SECRET);
    return p.typ === 'google-signup' ? { email: p.email, name: p.name, googleId: p.gid } : null;
  } catch {
    return null;
  }
}

module.exports = { hashPassword, checkPassword, burnTime, signSession, verifySession, signTicket, verifyTicket };
