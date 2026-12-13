// Creating accounts and resolving Google identities, shared by the auth routes.
const User = require('../models/User');
const { AVATAR_COLORS } = require('../data/seedUsers');
const { signSession, signTicket } = require('./tokens');
const { publicUser } = require('../utils');

const emptyProfessional = (city) => ({ skills: [], experienceYears: 0, serviceAreas: [city], availableDays: [], hours: '', bio: '', rate: 0 });

async function createUser({ name, email, phone, role, city, passwordHash = null, googleId }) {
  const now = new Date();
  return User.create({
    name,
    email,
    phone,
    role,
    city,
    status: 'active',
    avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    addresses: [],
    garden: null,
    professional: role === 'customer' ? null : emptyProfessional(city),
    favorites: [],
    passwordHash,
    ...(googleId && { googleId }),
    createdAt: now,
    lastLoginAt: now,
  });
}

const session = (user) => ({ token: signSession(user), user: publicUser(user) });

// A verified Google identity -> { token, user } for a known account (linking it by
// email the first time), { needsProfile, ticket } for someone new, or { error }.
async function signInWithGoogleIdentity({ googleId, email, name }) {
  email = String(email || '').toLowerCase();
  let user = await User.findOne({ googleId });
  if (!user && email) {
    user = await User.findOne({ email });
    if (user && !user.googleId) user.googleId = googleId;
  }
  if (!user) return { needsProfile: true, ticket: signTicket({ email, name, googleId }), email, name: name || '' };
  if (user.status === 'suspended') return { error: 'suspended' };
  user.lastLoginAt = new Date();
  await user.save();
  return session(user);
}

module.exports = { createUser, session, signInWithGoogleIdentity, emptyProfessional };
