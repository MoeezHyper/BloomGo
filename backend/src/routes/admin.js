const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Booking = require('../models/Booking');
const DecorPlan = require('../models/DecorPlan');
const DecorRequest = require('../models/DecorRequest');
const GiftOrder = require('../models/GiftOrder');
const { requireAuth, requireRole } = require('../middleware/auth');
const { publicUser, ROLES } = require('../utils');
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { emptyProfessional } = require('../services/accounts');
const { closeLapsed } = require('../services/bookings');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findUser = (id) => (mongoose.isValidObjectId(id) ? User.findById(id) : null);

// Status totals for one collection: { total, <status>: n, ... }.
async function statusCounts(Model) {
  const rows = await Model.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  const out = { total: 0 };
  for (const r of rows) {
    out[r._id] = r.n;
    out.total += r.n;
  }
  return out;
}
const sum = (c, keys) => keys.reduce((n, k) => n + (c[k] || 0), 0);

router.get('/stats', async (_req, res) => {
  // Visits whose time has passed are closed first, so the open counts are current.
  await closeLapsed();
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [roleCounts, totalUsers, active, suspended, newThisWeek, gardenProfiles, favCounts, recent, bookings, decorRequests, decorPlans, gifts] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'suspended' }),
    User.countDocuments({ createdAt: { $gt: weekAgo } }),
    User.countDocuments({ garden: { $ne: null } }),
    User.aggregate([{ $unwind: '$favorites' }, { $group: { _id: '$favorites', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 5 }]),
    User.find().sort({ createdAt: -1 }).limit(5),
    statusCounts(Booking),
    statusCounts(DecorRequest),
    DecorPlan.countDocuments(),
    statusCounts(GiftOrder),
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
    // Live work across the platform, for the Operations cards.
    operations: {
      bookings: { total: bookings.total, open: sum(bookings, ['requested', 'confirmed', 'in_progress']), waiting: bookings.requested || 0, completed: bookings.completed || 0 },
      decor: { plans: decorPlans, requests: decorRequests.total, pending: decorRequests.pending || 0, accepted: decorRequests.accepted || 0, completed: decorRequests.completed || 0 },
      gifts: { total: gifts.total, open: sum(gifts, ['placed', 'preparing', 'out_for_delivery']), placed: gifts.placed || 0, delivered: gifts.delivered || 0 },
    },
    topFavorites: favCounts
      .map(({ _id: slug, count }) => ({ slug, count, flower: flowerBySlug(slug) }))
      // A favourite whose flower was since removed from the library can't be shown or opened.
      .filter((f) => f.flower)
      .map(({ slug, count, flower }) => ({ slug, count, name: flower.name, image: flower.image })),
    recent: recent.map(publicUser),
  });
});

const PAGE_SIZE = 20;
const STATUSES = ['active', 'suspended'];

// ?q= name/email search, ?role=, ?status=, ?page= (1-based), ?limit= (max 100).
// Replies with the page of users plus totals; `counts` (all/active/suspended) follow the
// search and role filter but not the status one, so the status tabs can show their sizes.
router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const { role, status } = req.query;
  const base = {};
  if (role && ROLES.includes(role)) base.role = role;
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    base.$or = [{ name: re }, { email: re }];
  }
  const filter = status && STATUSES.includes(status) ? { ...base, status } : base;
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || PAGE_SIZE));
  const [total, statusRows] = await Promise.all([
    User.countDocuments(filter),
    User.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
  const users = await User.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  const counts = { all: 0, active: 0, suspended: 0 };
  for (const r of statusRows) {
    if (r._id in counts) counts[r._id] = r.n;
    counts.all += r.n;
  }
  res.json({ users: users.map(publicUser), total, page, pages, limit, counts });
});

// Open work on either side: a professional's assigned jobs, or a home owner's own bookings, decor
// requests and orders. The admin is warned before a role change or suspension leaves it with
// someone who can no longer act on it.
async function openWork(u) {
  await closeLapsed();
  const [bookings, decorRequests, giftOrders] = await Promise.all([
    Booking.countDocuments({ $or: [{ gardener: u._id }, { customer: u._id }], status: { $in: ['requested', 'confirmed', 'in_progress'] } }),
    DecorRequest.countDocuments({ $or: [{ decorator: u._id }, { customer: u._id }], status: { $in: ['pending', 'accepted'] } }),
    GiftOrder.countDocuments({ $or: [{ florist: u._id }, { customer: u._id }], status: { $in: ['placed', 'preparing', 'out_for_delivery'] } }),
  ]);
  return { bookings, decorRequests, giftOrders };
}

router.get('/users/:id', async (req, res) => {
  const u = await findUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: publicUser(u), openWork: await openWork(u) });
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
  res.json({ user: publicUser(u), openWork: await openWork(u) });
});

module.exports = router;
