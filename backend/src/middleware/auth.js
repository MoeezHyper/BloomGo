const mongoose = require('mongoose');
const User = require('../models/User');
const { verifySession } = require('../services/tokens');

const SUSPENDED = 'This account has been suspended. Contact support.';

const SIGN_IN = 'Please sign in to continue.';
const ENDED = 'Your session has ended. Please sign in again.';

// Resolves the Bearer token to { user } or { status, error, code }. `code` lets the app tell
// a suspended account ('suspended') from a session that ended ('session_ended': expired,
// password changed elsewhere, account removed) and sign out with the right message.
// requireRole adds 'wrong_role', so the app can reload the account after its type was changed.
async function resolve(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return { status: 401, error: SIGN_IN, code: 'auth_required' };
  const payload = verifySession(token);
  if (!payload || !mongoose.isValidObjectId(payload.sub)) return { status: 401, error: ENDED, code: 'session_ended' };
  const user = await User.findById(payload.sub);
  if (!user) return { status: 401, error: ENDED, code: 'session_ended' };
  // Checked before tokenVersion: suspending also changes it, and the person should hear why.
  if (user.status === 'suspended') return { status: 403, error: SUSPENDED, code: 'suspended' };
  // A changed tokenVersion means the password was changed or reset on another device.
  if ((user.tokenVersion || 0) !== payload.v) return { status: 401, error: ENDED, code: 'session_ended' };
  return { user };
}

async function requireAuth(req, res, next) {
  const r = await resolve(req);
  if (!r.user) return res.status(r.status).json({ error: r.error, code: r.code });
  req.user = r.user;
  next();
}

async function optionalAuth(req, _res, next) {
  req.user = (await resolve(req)).user || null;
  next();
}

const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) return res.status(403).json({ error: 'You do not have access to this area.', code: 'wrong_role' });
    next();
  };

module.exports = { requireAuth, optionalAuth, requireRole, SUSPENDED };
