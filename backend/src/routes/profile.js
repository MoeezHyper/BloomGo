const express = require('express');
const crypto = require('crypto');
const { requireAuth, requireRole } = require('../middleware/auth');
const { publicUser, pick, trimStr, profilePhone, PHONE_ERROR } = require('../utils');
const { cityById } = require('../data/cities');

const router = express.Router();
router.use(requireAuth);

const SPACE_TYPES = ['indoor', 'balcony', 'rooftop', 'lawn'];
const SIZES = ['small', 'medium', 'large'];
const SUN = ['full', 'partial', 'shade'];
const EXPERIENCE = ['beginner', 'intermediate', 'expert'];
const WATER = ['easy', 'limited'];
const MAX_RATE = 1000000;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Keeps only the text items of a list, trimmed, without blanks or repeats.
const strList = (v, max, len) =>
  Array.isArray(v) ? [...new Set(v.filter((s) => typeof s === 'string').map((s) => trimStr(s, len)).filter(Boolean))].slice(0, max) : [];
const notText = (v) => v !== undefined && typeof v !== 'string';

router.patch('/', async (req, res) => {
  const u = req.user;
  if (['name', 'phone', 'city', 'avatarColor'].some((k) => notText(req.body[k]))) {
    return res.status(400).json({ error: 'Please check your details and try again.' });
  }
  if (req.body.name !== undefined) {
    const name = trimStr(req.body.name, 80);
    if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
    u.name = name;
  }
  // An unchanged number is left alone, so older entries don't block saving the rest.
  if (req.body.phone !== undefined && trimStr(req.body.phone, 30) !== u.phone) {
    const phone = profilePhone(req.body.phone);
    if (phone === null) return res.status(400).json({ error: PHONE_ERROR });
    u.phone = phone;
  }
  if (req.body.city !== undefined) {
    if (!cityById(req.body.city)) return res.status(400).json({ error: 'Unknown city.' });
    u.city = req.body.city;
  }
  if (req.body.avatarColor !== undefined) u.avatarColor = trimStr(req.body.avatarColor, 10);
  await u.save();
  res.json({ user: publicUser(u) });
});

// ---- Addresses ----
function cleanAddress(body) {
  const a = {
    label: trimStr(body.label, 30) || 'Home',
    line1: trimStr(body.line1, 160),
    area: trimStr(body.area, 80),
    city: body.city,
    notes: trimStr(body.notes, 200),
  };
  if (a.line1.length < 3) return { error: 'Please enter the street address.' };
  if (!cityById(a.city)) return { error: 'Please choose a city.' };
  return { address: a };
}

const addressesOf = (u) => publicUser(u).addresses;

router.get('/addresses', (req, res) => res.json({ addresses: addressesOf(req.user) }));

router.post('/addresses', async (req, res) => {
  const { error, address } = cleanAddress(req.body);
  if (error) return res.status(400).json({ error });
  const list = req.user.addresses;
  const makeDefault = !!req.body.isDefault || list.length === 0;
  if (makeDefault) list.forEach((a) => (a.isDefault = false));
  list.push({ id: crypto.randomUUID(), ...address, isDefault: makeDefault });
  await req.user.save();
  res.status(201).json({ addresses: addressesOf(req.user) });
});

router.put('/addresses/:id', async (req, res) => {
  const list = req.user.addresses;
  const existing = list.find((a) => a.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Address not found.' });
  const { error, address } = cleanAddress(req.body);
  if (error) return res.status(400).json({ error });
  Object.assign(existing, address);
  if (req.body.isDefault) list.forEach((a) => (a.isDefault = a.id === existing.id));
  await req.user.save();
  res.json({ addresses: addressesOf(req.user) });
});

router.delete('/addresses/:id', async (req, res) => {
  const u = req.user;
  const removed = u.addresses.find((a) => a.id === req.params.id);
  u.addresses = u.addresses.filter((a) => a.id !== req.params.id);
  if (removed?.isDefault && u.addresses[0]) u.addresses[0].isDefault = true;
  await u.save();
  res.json({ addresses: addressesOf(u) });
});

// ---- Garden profile (customers) ----
router.put('/garden', requireRole('customer'), async (req, res) => {
  const g = pick(req.body, ['spaceType', 'size', 'sunlight', 'waterAccess', 'experience', 'hasPets', 'preferredColors', 'goals', 'city']);
  if (!SPACE_TYPES.includes(g.spaceType)) return res.status(400).json({ error: 'Choose where you garden.' });
  if (!SIZES.includes(g.size)) return res.status(400).json({ error: 'Choose your space size.' });
  if (!SUN.includes(g.sunlight)) return res.status(400).json({ error: 'Choose how much sun your space gets.' });
  if (!EXPERIENCE.includes(g.experience)) return res.status(400).json({ error: 'Choose your experience level.' });
  if (g.waterAccess && !WATER.includes(g.waterAccess)) return res.status(400).json({ error: 'Invalid water access.' });
  if (!cityById(g.city)) return res.status(400).json({ error: 'Choose your city.' });
  req.user.garden = {
    ...g,
    hasPets: !!g.hasPets,
    preferredColors: strList(g.preferredColors, 8, 30),
    goals: strList(g.goals, 6, 40),
    updatedAt: new Date(),
  };
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

// ---- Professional profile (gardeners & decorators) ----
router.put('/professional', requireRole('gardener', 'decorator'), async (req, res) => {
  const p = pick(req.body, ['skills', 'experienceYears', 'serviceAreas', 'availableDays', 'hours', 'bio', 'rate']);
  const rate = Math.round(Number(p.rate) || 0);
  if (rate < 0 || rate > MAX_RATE) return res.status(400).json({ error: `Enter a rate between Rs 0 and Rs ${MAX_RATE.toLocaleString('en-US')}.` });
  req.user.professional = {
    skills: strList(p.skills, 12, 40),
    experienceYears: Math.max(0, Math.min(60, Math.round(Number(p.experienceYears) || 0))),
    serviceAreas: strList(p.serviceAreas, 30, 40).filter((c) => cityById(c)),
    availableDays: DAYS.filter((d) => Array.isArray(p.availableDays) && p.availableDays.includes(d)),
    hours: trimStr(p.hours, 40),
    bio: trimStr(p.bio, 400),
    rate,
  };
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

module.exports = router;
