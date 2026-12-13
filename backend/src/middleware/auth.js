const mongoose = require('mongoose');
const User = require('../models/User');
const { verifySession } = require('../services/tokens');

const SUSPENDED = 'This account has been suspended. Contact support.';

// Resolves the Bearer token to { user } or { status, error }.
async function resolve(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return { status: 401 };
  const payload = verifySession(token);
  if (!payload || !mongoose.isValidObjectId(payload.sub)) return { status: 401 };
  const user = await User.findById(payload.sub);
  // A changed tokenVersion means the password changed or the account was suspended.
  if (!user || (user.tokenVersion || 0) !== payload.v) return { status: 401 };
  if (user.status === 'suspended') return { status: 403, error: SUSPENDED };
  return { user };
}

async function requireAuth(req, res, next) {
  const r = await resolve(req);
  if (!r.user) return res.status(r.status).json({ error: r.error || 'Please sign in to continue.' });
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
    if (!roles.includes(req.user?.role)) return res.status(403).json({ error: 'You do not have access to this area.' });
    next();
  };

module.exports = { requireAuth, optionalAuth, requireRole, SUSPENDED };
