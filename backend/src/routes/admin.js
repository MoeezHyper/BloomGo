const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { requireAuth, requireRole } = require('../middleware/auth');
const { publicUser, ROLES } = require('../utils');
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { emptyProfessional } = require('../services/accounts');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findUser = (id) => (mongoose.isValidObjectId(id) ? User.findById(id) : null);

router.get('/stats', async (_req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [roleCounts, totalUsers, active, suspended, newThisWeek, gardenProfiles, favCounts, recent] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'suspended' }),
    User.countDocuments({ createdAt: { $gt: weekAgo } }),
    User.countDocuments({ garden: { $ne: null } }),
    User.aggregate([{ $unwind: '$favorites' }, { $group: { _id: '$favorites', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 5 }]),
    User.find().sort({ createdAt: -1 }).limit(5),
  ]);
  const byRole = Object.fromEntries(ROLES.map((r) => [r, roleCounts.find((x) => x._id === r)?.n || 0]));
  res.json({
    totalUsers,
    byRole,
    active,
    suspended,
    newThisWeek,
    gardenProfiles,
    flowers: FLOWERS.length,
    topFavorites: favCounts.map(({ _id: slug, count }) => ({ slug, count, name: flowerBySlug(slug)?.name, image: flowerBySlug(slug)?.image })),
    recent: recent.map(publicUser),
  });
});

router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const role = req.query.role;
  const filter = {};
  if (role && ROLES.includes(role)) filter.role = role;
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    filter.$or = [{ name: re }, { email: re }];
  }
  const users = await User.find(filter).sort({ createdAt: -1 });
  res.json({ users: users.map(publicUser) });
});

router.get('/users/:id', async (req, res) => {
  const u = await findUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: publicUser(u) });
});

router.patch('/users/:id', async (req, res) => {
  const u = await findUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (u._id.equals(req.user._id)) return res.status(400).json({ error: 'You cannot change your own admin account here.' });
  const { status, role } = req.body;
  if (status !== undefined) {
    if (!['active', 'suspended'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    // Suspending ends every session on every device.
    if (status === 'suspended' && u.status !== 'suspended') u.tokenVersion = (u.tokenVersion || 0) + 1;
    u.status = status;
  }
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
    u.role = role;
    if (role !== 'customer' && role !== 'admin' && !u.professional) u.professional = emptyProfessional(u.city);
  }
  await u.save();
  res.json({ user: publicUser(u) });
});

module.exports = router;
