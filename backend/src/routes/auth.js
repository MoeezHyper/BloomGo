// Email + password accounts, sessions (JWT), password changes and reset codes.
// Google sign-in lives in googleAuth.js and finishes here with /complete-profile.
const crypto = require('crypto');
const express = require('express');
const User = require('../models/User');
const { requireAuth, SUSPENDED } = require('../middleware/auth');
const { PUBLIC_ROLES, EMAIL_RE, publicUser, passwordProblem, trimStr, profilePhone, PHONE_ERROR } = require('../utils');
const { cityById } = require('../data/cities');
const { hashPassword, checkPassword, burnTime, verifyTicket } = require('../services/tokens');
const { createUser, session } = require('../services/accounts');
const { mailConfigured, sendResetCode } = require('../services/mailer');
const { IS_DEV } = require('../config');

const router = express.Router();

const normEmail = (v) => trimStr(v, 120).toLowerCase();
const isDuplicate = (e) => e?.code === 11000;
const EXISTS = 'An account with this email already exists.';

function profileProblem({ name, role, city }) {
  if (name.length < 2) return 'Please enter your full name.';
  if (!PUBLIC_ROLES.includes(role)) return 'Please choose a valid account type.';
  if (!cityById(city)) return 'Please choose your city.';
  return null;
}

// ---- Sign-in attempt limit: 10 failures per email per 15 minutes ----
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const failures = new Map();

function tooManyFailures(email) {
  const f = failures.get(email);
  if (!f) return false;
  if (Date.now() - f.first > FAIL_WINDOW_MS) {
    failures.delete(email);
    return false;
  }
  return f.count >= MAX_FAILS;
}
function noteFailure(email) {
  const f = failures.get(email);
  if (!f || Date.now() - f.first > FAIL_WINDOW_MS) failures.set(email, { count: 1, first: Date.now() });
  else f.count += 1;
}

router.post('/register', async (req, res) => {
  const name = trimStr(req.body.name, 80);
  const email = normEmail(req.body.email);
  const phone = profilePhone(req.body.phone);
  const { password, role = 'customer', city = 'islamabad' } = req.body;

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  const pwErr = passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  const err = profileProblem({ name, role, city }) || (phone === null && PHONE_ERROR);
  if (err) return res.status(400).json({ error: err });
  if (await User.exists({ email })) return res.status(409).json({ error: EXISTS });

  try {
    const user = await createUser({ name, email, phone, role, city, passwordHash: await hashPassword(password) });
    res.status(201).json(session(user));
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: EXISTS });
    throw e;
  }
});

router.post('/login', async (req, res) => {
  const email = normEmail(req.body.email);
  const password = req.body.password;
  if (!email || typeof password !== 'string' || !password) return res.status(400).json({ error: 'Please enter your email and password.' });
  if (tooManyFailures(email)) return res.status(429).json({ error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });

  // Counted before the slow password check, so guesses sent at the same time can't slip past the limit.
  noteFailure(email);
  const user = await User.findOne({ email });
  const ok = user?.passwordHash ? await checkPassword(password, user.passwordHash) : await burnTime(password);
  if (!ok) return res.status(401).json({ error: 'Incorrect email or password.' });
  failures.delete(email);
  if (user.status === 'suspended') return res.status(403).json({ error: SUSPENDED });
  user.lastLoginAt = new Date();
  await user.save();
  res.json(session(user));
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

// Ends every other session (tokenVersion changes) but keeps this device signed in.
router.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const u = req.user;
  // Accounts created with Google have no password yet; they can set one here.
  if (u.passwordHash && !(await checkPassword(currentPassword, u.passwordHash))) {
    return res.status(400).json({ error: 'Your current password is incorrect.' });
  }
  const pwErr = passwordProblem(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });
  u.passwordHash = await hashPassword(newPassword);
  u.tokenVersion = (u.tokenVersion || 0) + 1;
  await u.save();
  res.json(session(u));
});

// ---- Password reset with a 6-digit code ----
const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const SENT = 'If an account exists for this email, we’ve sent a 6-digit code to it.';

router.post('/forgot-password', async (req, res) => {
  const email = normEmail(req.body.email);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  // Without an email server, codes are only shown during development.
  if (!mailConfigured && !IS_DEV) return res.status(503).json({ error: 'Password reset by email is not set up.' });
  const user = await User.findOne({ email });
  // Same answer whether or not the account exists.
  if (!user || user.status === 'suspended') return res.json({ message: SENT });

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  user.resetCodeHash = await hashPassword(code);
  user.resetCodeExpires = new Date(Date.now() + CODE_TTL_MS);
  user.resetAttempts = 0;
  await user.save();

  if (mailConfigured) {
    try {
      await sendResetCode({ to: user.email, name: user.name, code });
      return res.json({ message: SENT });
    } catch (e) {
      console.error(`[mail] Could not send the reset code to ${user.email}: ${e.message}`);
      return res.status(502).json({ error: 'We couldn’t send the email right now. Please try again in a moment.' });
    }
  }
  // Development only (checked above): no email server configured, so show the code instead.
  console.log(`[auth] Password reset code for ${user.email}: ${code} (valid 15 minutes; set SMTP_* in backend/.env to email it)`);
  res.json({ message: SENT, devCode: code });
});

router.post('/reset-password', async (req, res) => {
  const email = normEmail(req.body.email);
  const code = String(req.body.code || '').replace(/\D/g, '');
  const { password } = req.body;
  if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from the email.' });
  const pwErr = passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  let user = await User.findOne({ email });
  if (!user || !user.resetCodeHash) return res.status(400).json({ error: 'That code is incorrect or has expired. Request a new one.' });
  if (!user.resetCodeExpires || user.resetCodeExpires.getTime() < Date.now()) {
    return res.status(400).json({ error: 'This code has expired. Request a new one.' });
  }
  // Each try is claimed before the slow check, so guesses sent at the same time can't share one.
  user = await User.findOneAndUpdate(
    { _id: user._id, resetCodeHash: user.resetCodeHash, resetAttempts: { $not: { $gte: MAX_CODE_ATTEMPTS } } },
    { $inc: { resetAttempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!user) return res.status(429).json({ error: 'Too many wrong codes. Request a new one.' });

  if (!(await checkPassword(code, user.resetCodeHash))) {
    const left = MAX_CODE_ATTEMPTS - user.resetAttempts;
    return res.status(400).json({
      error: left > 0 ? `That code is incorrect. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Request a new one.',
    });
  }
  if (user.status === 'suspended') return res.status(403).json({ error: SUSPENDED });

  user.passwordHash = await hashPassword(password);
  user.resetCodeHash = null;
  user.resetCodeExpires = null;
  user.resetAttempts = 0;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.lastLoginAt = new Date();
  await user.save();
  failures.delete(email);
  res.json(session(user));
});

// First Google sign-in: the ticket proves the Google identity; this adds role and city.
router.post('/complete-profile', async (req, res) => {
  const google = verifyTicket(req.body.ticket);
  if (!google) return res.status(401).json({ error: 'Your Google sign-in expired. Please continue with Google again.' });
  const email = String(google.email || '').toLowerCase();
  const name = trimStr(req.body.name, 80) || trimStr(google.name, 80);
  const phone = profilePhone(req.body.phone);
  const { role = 'customer', city = 'islamabad' } = req.body;
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'This Google account has no email address.' });
  const err = profileProblem({ name, role, city }) || (phone === null && PHONE_ERROR);
  if (err) return res.status(400).json({ error: err });

  // Finished in another tab already, or the email signed up meanwhile: link and sign in.
  const existing = await User.findOne({ $or: [{ googleId: google.googleId }, { email }] });
  if (existing) {
    if (existing.status === 'suspended') return res.status(403).json({ error: SUSPENDED });
    if (!existing.googleId) existing.googleId = google.googleId;
    existing.lastLoginAt = new Date();
    await existing.save();
    return res.json(session(existing));
  }
  try {
    const user = await createUser({ name, email, phone, role, city, googleId: google.googleId });
    res.status(201).json(session(user));
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: EXISTS });
    throw e;
  }
});

module.exports = router;
