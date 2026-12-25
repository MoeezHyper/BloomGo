// Ceremony Decor Planner API (mounted at /api/decor).
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const DecorPlan = require('../models/DecorPlan');
const DecorRequest = require('../models/DecorRequest');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadImages, removeUploads } = require('../middleware/upload');
const { trimStr, pkNow, pkToday } = require('../utils');
const { cityById } = require('../data/cities');
const { eventById, venueById } = require('../services/decorCatalog');
const { readInput, suggestThemes, estimate, catalog, daysUntil } = require('../services/decorPlanner');
const { MONTHS } = require('../services/seasons');

const router = express.Router();
router.use(requireAuth);

const MAX_PHOTOS = 6;
const OPEN = ['pending', 'accepted'];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const validId = (id) => mongoose.isValidObjectId(id);
const isAdmin = (u) => u.role === 'admin';
const same = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
// ObjectIds expose an `_id` getter, so check for a populated document instead.
const populated = (v) => v != null && !(v instanceof mongoose.Types.ObjectId);

const CUSTOMER_FIELDS = 'name email phone city avatarColor';
const DECORATOR_FIELDS = 'name email phone city avatarColor professional status';

function person(u, { contact } = {}) {
  if (!populated(u) || !u._id) return null;
  return {
    id: String(u._id),
    name: u.name,
    city: u.city,
    avatarColor: u.avatarColor,
    ...(contact && { phone: u.phone, email: u.email }),
  };
}

function decoratorCard(u) {
  const p = u.professional || {};
  return {
    id: String(u._id),
    name: u.name,
    city: u.city,
    avatarColor: u.avatarColor,
    skills: p.skills || [],
    serviceAreas: p.serviceAreas || [],
    experienceYears: p.experienceYears || 0,
    rate: p.rate || 0,
    bio: p.bio || '',
    availableDays: p.availableDays || [],
  };
}

// Request as seen by `viewer`: contact details are shared once a quote is accepted.
function requestJSON(r, viewer, { withPlan } = {}) {
  const shared = ['accepted', 'completed'].includes(r.status) || isAdmin(viewer);
  const out = {
    id: String(r._id),
    planId: String(r.plan?._id ?? r.plan),
    status: r.status,
    message: r.message,
    quote: r.quote ? { amount: r.quote.amount, note: r.quote.note } : null,
    // One stored reason: why it was declined, or why (and by whom) it was cancelled.
    declineReason: r.status === 'cancelled' ? '' : r.declineReason,
    cancelReason: r.status === 'cancelled' ? r.declineReason : '',
    planChangedAt: r.planChangedAt ?? null,
    respondedAt: r.respondedAt,
    closedAt: r.closedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    customer: person(r.customer, { contact: shared || same(r.customer, viewer) }),
    decorator: person(r.decorator, { contact: shared || same(r.decorator, viewer) }),
  };
  if (populated(r.plan)) out.plan = withPlan ? planJSON(r.plan, { customer: populated(r.plan.customer) ? undefined : out.customer }) : planSummary(r.plan);
  return out;
}

function planSummary(p) {
  return {
    id: String(p._id),
    title: p.title,
    eventType: p.eventType,
    eventLabel: eventById(p.eventType)?.label ?? p.eventType,
    date: p.date,
    city: p.city,
    venueType: p.venueType,
    venueLabel: venueById(p.venueType)?.label ?? p.venueType,
    venueName: p.venueName,
    guests: p.guests,
    area: p.area,
    budget: p.budget,
    theme: p.theme ? { id: p.theme.id, name: p.theme.name, palette: p.theme.palette } : null,
    total: p.estimate?.total ?? 0,
    fitsBudget: p.estimate?.fitsBudget ?? true,
    updatedAt: p.updatedAt,
  };
}

function planJSON(p, { request, customer } = {}) {
  const obj = typeof p.toJSON === 'function' ? p.toJSON() : { ...p, id: String(p._id) };
  delete obj._id;
  delete obj.__v;
  return {
    ...obj,
    customer: customer ?? (populated(p.customer) ? person(p.customer) : String(p.customer)),
    eventLabel: eventById(p.eventType)?.label ?? p.eventType,
    venueLabel: venueById(p.venueType)?.label ?? p.venueType,
    cityName: cityById(p.city)?.name ?? p.city,
    ...(request !== undefined && { request }),
  };
}

const latestRequest = (planId) => DecorRequest.findOne({ plan: planId }).sort({ createdAt: -1 }).populate('decorator', DECORATOR_FIELDS).populate('customer', CUSTOMER_FIELDS);

// Loads a plan the user may see: owner, admin, or a decorator it was sent to.
async function loadPlan(req, res, { ownerOnly } = {}) {
  const { id } = req.params;
  const plan = validId(id) ? await DecorPlan.findById(id).populate('customer', CUSTOMER_FIELDS) : null;
  if (!plan) {
    res.status(404).json({ error: 'This decor plan could not be found.' });
    return null;
  }
  const owner = same(plan.customer, req.user);
  if (ownerOnly) {
    if (!owner) {
      res.status(isAdmin(req.user) ? 403 : 404).json({ error: isAdmin(req.user) ? 'Only the home owner can change this plan.' : 'This decor plan could not be found.' });
      return null;
    }
    return plan;
  }
  if (owner || isAdmin(req.user)) return plan;
  if (req.user.role === 'decorator' && (await DecorRequest.exists({ plan: plan._id, decorator: req.user._id }))) return plan;
  res.status(404).json({ error: 'This decor plan could not be found.' });
  return null;
}

// Dates are read in Pakistan time, whatever time zone the server runs in.
const fmtShort = (d) => `${pkNow(new Date(d)).getUTCDate()} ${MONTHS[pkNow(new Date(d)).getUTCMonth()]}`;
const startOfToday = () => new Date(`${pkToday()}T00:00:00+05:00`);

// Validates a full plan body and builds the stored fields.
function buildPlan(body, { existingDate } = {}) {
  const { value: v, error } = readInput(body, 'full');
  if (error) return { error };
  const days = daysUntil(v.date);
  const dateChanged = !existingDate || new Date(existingDate).getTime() !== v.date.getTime();
  if (dateChanged && days < 0) return { error: 'The event date cannot be in the past.' };
  if (dateChanged && v.date.getTime() < Date.now()) return { error: 'That time has already passed today. Please choose a later time.' };
  if (days > 730) return { error: 'Please choose a date within the next two years.' };
  const title = trimStr(body.title, 80) || `${v.event.label} · ${fmtShort(v.date)}`;
  const theme = suggestThemes(v).themes.find((t) => t.id === v.theme.id);
  return {
    value: {
      title,
      eventType: v.event.id,
      date: v.date,
      city: v.city.id,
      venueType: v.venue.id,
      venueName: trimStr(body.venueName, 120),
      guests: v.guests,
      area: v.area,
      budget: v.budget,
      themeId: v.theme.id,
      theme,
      elements: v.elements.map((x) => ({ key: x.el.key, option: x.option.id, qty: x.qty })),
      estimate: estimate(v),
      notes: trimStr(body.notes, 1000),
    },
  };
}

// ---------- Catalog and calculators ----------
router.get('/catalog', (_req, res) => res.json(catalog()));

router.post('/themes', requireRole('customer', 'admin'), (req, res) => {
  const { value, error } = readInput(req.body, 'details');
  if (error) return res.status(400).json({ error });
  res.json(suggestThemes(value));
});

router.post('/estimate', requireRole('customer', 'admin'), (req, res) => {
  const { value, error } = readInput(req.body, 'full');
  if (error) return res.status(400).json({ error });
  res.json({ estimate: estimate(value) });
});

router.get('/decorators', requireRole('customer', 'admin'), async (req, res) => {
  const city = cityById(req.query.city)?.id ?? req.user.city ?? 'islamabad';
  const users = await User.find({ role: 'decorator', status: 'active' }).sort({ name: 1 });
  const list = users.map(decoratorCard).map((d) => ({ ...d, servesCity: d.serviceAreas.includes(city) || d.city === city }));
  list.sort((a, b) => Number(b.servesCity) - Number(a.servesCity));
  res.json({ city, decorators: list });
});

// ---------- Plans ----------
router.get('/plans', async (req, res) => {
  if (req.user.role !== 'customer' && !isAdmin(req.user)) {
    return res.status(403).json({ error: 'Decorators see plans through the requests sent to them.' });
  }
  const filter = {};
  if (!isAdmin(req.user)) filter.customer = req.user._id;
  if (eventById(req.query.eventType)) filter.eventType = req.query.eventType;
  if (cityById(req.query.city)) filter.city = req.query.city;
  if (req.query.when === 'upcoming') filter.date = { $gte: startOfToday() };
  if (req.query.when === 'past') filter.date = { $lt: startOfToday() };
  const q = trimStr(req.query.q, 60);
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    const or = [{ title: re }, { venueName: re }];
    if (isAdmin(req.user)) {
      const ids = await User.find({ $or: [{ name: re }, { email: re }] }).distinct('_id');
      or.push({ customer: { $in: ids } });
    }
    filter.$or = or;
  }
  const plans = await DecorPlan.find(filter).sort({ date: 1 }).populate('customer', CUSTOMER_FIELDS);
  const requests = await DecorRequest.find({ plan: { $in: plans.map((p) => p._id) } })
    .sort({ createdAt: -1 })
    .populate('decorator', DECORATOR_FIELDS)
    .populate('customer', CUSTOMER_FIELDS);
  const latest = new Map();
  for (const r of requests) if (!latest.has(String(r.plan))) latest.set(String(r.plan), r);
  let items = plans.map((p) => {
    const r = latest.get(String(p._id));
    return { ...planSummary(p), customer: person(p.customer), request: r ? requestJSON(r, req.user) : null };
  });
  const status = req.query.status;
  if (status === 'none') items = items.filter((p) => !p.request);
  else if (['pending', 'accepted', 'declined', 'cancelled', 'completed'].includes(status)) items = items.filter((p) => p.request?.status === status);
  res.json({ items });
});

router.get('/plans/:id', async (req, res) => {
  const plan = await loadPlan(req, res);
  if (!plan) return;
  const r =
    req.user.role === 'decorator'
      ? await DecorRequest.findOne({ plan: plan._id, decorator: req.user._id }).sort({ createdAt: -1 }).populate('decorator', DECORATOR_FIELDS).populate('customer', CUSTOMER_FIELDS)
      : await latestRequest(plan._id);
  const history = isAdmin(req.user) || same(plan.customer, req.user) ? await DecorRequest.find({ plan: plan._id }).sort({ createdAt: -1 }).populate('decorator', DECORATOR_FIELDS).populate('customer', CUSTOMER_FIELDS) : [];
  res.json({
    plan: planJSON(plan, { request: r ? requestJSON(r, req.user) : null, customer: person(plan.customer, { contact: isAdmin(req.user) || (r && ['accepted', 'completed'].includes(r.status)) }) }),
    history: history.map((h) => requestJSON(h, req.user)),
  });
});

router.post('/plans', requireRole('customer'), async (req, res) => {
  const { value, error } = buildPlan(req.body);
  if (error) return res.status(400).json({ error });
  if ((await DecorPlan.countDocuments({ customer: req.user._id })) >= 50) return res.status(400).json({ error: 'You can keep up to 50 decor plans. Delete an old one first.' });
  const plan = await DecorPlan.create({ ...value, customer: req.user._id });
  await plan.populate('customer', CUSTOMER_FIELDS);
  res.status(201).json({ plan: planJSON(plan, { request: null }) });
});

router.put('/plans/:id', async (req, res) => {
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return;
  const quoted = () => DecorRequest.exists({ plan: plan._id, status: { $in: ['accepted', 'completed'] } });
  const locked = () => res.status(409).json({ error: 'A decorator has already quoted on this plan. Duplicate it to try changes.' });
  if (await quoted()) return locked();
  const { value, error } = buildPlan(req.body, { existingDate: plan.date });
  if (error) return res.status(400).json({ error });
  // Marking the waiting request first makes any quote based on the old details fail (see the
  // accept action), so a quote sent at this moment either locks the plan or is turned away.
  const waiting = await DecorRequest.findOneAndUpdate({ plan: plan._id, status: 'pending' }, { $set: { planChangedAt: new Date() } }, { returnDocument: 'before' });
  if (await quoted()) return locked();
  plan.set(value);
  plan.markModified('theme');
  plan.markModified('estimate');
  try {
    await plan.save();
  } catch (e) {
    if (waiting) await DecorRequest.updateOne({ _id: waiting._id }, { $set: { planChangedAt: waiting.planChangedAt ?? null } });
    throw e;
  }
  const r = await latestRequest(plan._id);
  res.json({ plan: planJSON(plan, { request: r ? requestJSON(r, req.user) : null }) });
});

router.post('/plans/:id/duplicate', async (req, res) => {
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return;
  if ((await DecorPlan.countDocuments({ customer: req.user._id })) >= 50) return res.status(400).json({ error: 'You can keep up to 50 decor plans. Delete an old one first.' });
  const src = plan.toObject();
  const copy = await DecorPlan.create({
    ...['eventType', 'date', 'city', 'venueType', 'venueName', 'guests', 'area', 'budget', 'themeId', 'theme', 'elements', 'estimate', 'notes'].reduce((o, k) => ({ ...o, [k]: src[k] }), {}),
    title: `Copy of ${plan.title}`.slice(0, 80),
    customer: req.user._id,
    photos: [],
  });
  await copy.populate('customer', CUSTOMER_FIELDS);
  res.status(201).json({ plan: planJSON(copy, { request: null }) });
});

router.delete('/plans/:id', async (req, res) => {
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return;
  if (await DecorRequest.exists({ plan: plan._id, status: { $in: OPEN } })) {
    return res.status(409).json({ error: 'This plan has an open decorator request. Cancel the request first.' });
  }
  // A completed job belongs to the decorator's history too, so the plan is kept.
  if (await DecorRequest.exists({ plan: plan._id, status: 'completed' })) {
    return res.status(409).json({ error: 'A decorator has completed this event, so the plan is kept as a record.' });
  }
  await DecorRequest.deleteMany({ plan: plan._id });
  await plan.deleteOne();
  removeUploads(plan.photos);
  res.json({ ok: true });
});

// Inspiration photos (up to MAX_PHOTOS per plan).
router.post('/plans/:id/photos', uploadImages('photos', 4), async (req, res) => {
  const files = req.files || [];
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return removeUploads(files);
  if (!files.length) return res.status(400).json({ error: 'Please choose at least one photo.' });
  // The limit is part of the update, so uploads arriving together cannot pass it.
  const updated = await DecorPlan.findOneAndUpdate(
    { _id: plan._id, $expr: { $lte: [{ $add: [{ $size: '$photos' }, files.length] }, MAX_PHOTOS] } },
    { $push: { photos: { $each: files.map((f) => `/uploads/${f.filename}`) } } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    removeUploads(files);
    return res.status(400).json({ error: `A plan can hold up to ${MAX_PHOTOS} photos.` });
  }
  res.status(201).json({ photos: updated.photos });
});

router.delete('/plans/:id/photos', async (req, res) => {
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return;
  const path = trimStr(req.body?.path ?? req.query.path, 300);
  if (!plan.photos.includes(path)) return res.status(404).json({ error: 'That photo is not on this plan.' });
  const updated = await DecorPlan.findByIdAndUpdate(plan._id, { $pull: { photos: path } }, { returnDocument: 'after' });
  removeUploads([path]);
  res.json({ photos: updated?.photos ?? [] });
});

// ---------- Requests ----------
router.post('/plans/:id/request', async (req, res) => {
  const plan = await loadPlan(req, res, { ownerOnly: true });
  if (!plan) return;
  const { decoratorId } = req.body || {};
  const decorator = validId(decoratorId) ? await User.findById(decoratorId) : null;
  if (!decorator || decorator.role !== 'decorator') return res.status(400).json({ error: 'Please choose a decorator.' });
  if (decorator.status !== 'active') return res.status(400).json({ error: 'This decorator is not taking requests right now.' });
  if (daysUntil(plan.date) < 0) return res.status(400).json({ error: 'This event date has passed. Update the date before requesting a decorator.' });
  const message = trimStr(req.body.message, 500);
  if (message.length < 10) return res.status(400).json({ error: 'Please add a short message for the decorator (at least 10 characters).' });
  const alreadyOpen = () => res.status(409).json({ error: 'This plan already has an open request. Cancel it before asking someone else.' });
  if (await DecorRequest.exists({ plan: plan._id, status: { $in: OPEN } })) return alreadyOpen();
  let r;
  try {
    r = await DecorRequest.create({ plan: plan._id, customer: req.user._id, decorator: decorator._id, message });
  } catch (e) {
    if (e?.code === 11000) return alreadyOpen();
    throw e;
  }
  await r.populate([{ path: 'decorator', select: DECORATOR_FIELDS }, { path: 'customer', select: CUSTOMER_FIELDS }]);
  res.status(201).json({ request: requestJSON(r, req.user) });
});

router.get('/requests', async (req, res) => {
  const filter = {};
  if (req.user.role === 'customer') filter.customer = req.user._id;
  else if (req.user.role === 'decorator') filter.decorator = req.user._id;
  else if (!isAdmin(req.user)) return res.status(403).json({ error: 'You do not have access to this area.' });
  if (isAdmin(req.user) && validId(req.query.decorator)) filter.decorator = new mongoose.Types.ObjectId(String(req.query.decorator));
  const statuses = String(req.query.status || '')
    .split(',')
    .filter((s) => DecorRequest.STATUSES.includes(s));
  let list = await DecorRequest.find(filter).sort({ createdAt: -1 }).populate('plan').populate('customer', CUSTOMER_FIELDS).populate('decorator', DECORATOR_FIELDS);
  list = list.filter((r) => r.plan);
  if (eventById(req.query.eventType)) list = list.filter((r) => r.plan.eventType === req.query.eventType);
  const q = trimStr(req.query.q, 60).toLowerCase();
  if (q) list = list.filter((r) => [r.plan.title, r.customer?.name, r.decorator?.name].some((s) => s && s.toLowerCase().includes(q)));
  // Counts follow the search and event type but not the status, so each filter shows what it would list.
  const counts = Object.fromEntries(DecorRequest.STATUSES.map((s) => [s, 0]));
  for (const r of list) counts[r.status] += 1;
  if (statuses.length) list = list.filter((r) => statuses.includes(r.status));
  res.json({ items: list.map((r) => requestJSON(r, req.user)), counts });
});

async function loadRequest(req, res) {
  const { id } = req.params;
  const r = validId(id)
    ? await DecorRequest.findById(id).populate('plan').populate('customer', CUSTOMER_FIELDS).populate('decorator', DECORATOR_FIELDS)
    : null;
  const mine = r && (isAdmin(req.user) || same(r.customer, req.user) || same(r.decorator, req.user));
  if (!r || !r.plan || !mine) {
    res.status(404).json({ error: 'This request could not be found.' });
    return null;
  }
  return r;
}

router.get('/requests/:id', async (req, res) => {
  const r = await loadRequest(req, res);
  if (!r) return;
  if (r.status === 'pending' && same(r.decorator, req.user) && r.planSeen?.getTime() !== r.plan.updatedAt?.getTime()) {
    await DecorRequest.updateOne({ _id: r._id }, { $set: { planSeen: r.plan.updatedAt } }, { timestamps: false });
  }
  res.json({ request: requestJSON(r, req.user, { withPlan: true }) });
});

router.patch('/requests/:id', async (req, res) => {
  const r = await loadRequest(req, res);
  if (!r) return;
  const action = req.body?.action;
  const isDecorator = same(r.decorator, req.user);
  const isCustomer = same(r.customer, req.user);
  const wrong = (msg) => res.status(409).json({ error: msg });
  const planChanged = () => res.status(409).json({ error: 'The home owner changed this plan. Please review it and send your quote again.', code: 'changed' });

  const now = new Date();

  if (action === 'accept' || action === 'decline' || action === 'complete') {
    if (!isDecorator) return res.status(403).json({ error: 'Only the decorator this request was sent to can do that.' });
  } else if (action === 'cancel') {
    if (!isCustomer && !isAdmin(req.user)) return res.status(403).json({ error: 'Only the home owner or an admin can cancel this request.' });
  } else {
    return res.status(400).json({ error: 'Unknown action.' });
  }

  // Each transition is a conditional update on the status it starts from, so two
  // people acting at the same moment cannot both succeed.
  const match = { _id: r._id };
  let from;
  let set;
  if (action === 'accept') {
    if (r.status !== 'pending') return wrong(`This request is already ${r.status}.`);
    const amount = Number(req.body.amount);
    if (!Number.isInteger(amount) || amount < 1000 || amount > 20000000) return res.status(400).json({ error: 'Enter a quote between Rs 1,000 and Rs 20,000,000 (whole rupees).' });
    if (daysUntil(r.plan.date) < 0) return wrong('This event date has already passed.');
    // The quote must be for the plan as it is now: the app sends the updatedAt of the plan it showed.
    // Older versions of the app don't, so the version the decorator last opened counts for them.
    const seen = req.body.planUpdatedAt || r.planSeen;
    const current = r.plan.updatedAt?.getTime() ?? 0;
    const stale = seen ? new Date(seen).getTime() !== current : !!r.planChangedAt;
    // planChangedAt later than the plan itself: an edit is being saved right now.
    if (stale || (r.planChangedAt && r.planChangedAt.getTime() > current)) return planChanged();
    match.planChangedAt = r.planChangedAt ?? null;
    from = 'pending';
    set = { status: 'accepted', quote: { amount, note: trimStr(req.body.note, 500) }, respondedAt: now };
  } else if (action === 'decline') {
    if (r.status !== 'pending') return wrong(`This request is already ${r.status}.`);
    const reason = trimStr(req.body.reason, 300);
    if (reason.length < 3) return res.status(400).json({ error: 'Please give the home owner a short reason.' });
    from = 'pending';
    set = { status: 'declined', declineReason: reason, respondedAt: now, closedAt: now };
  } else if (action === 'cancel') {
    if (!OPEN.includes(r.status)) return wrong(`This request is already ${r.status}.`);
    // The admin can close any open request, also one the decorator never marked complete.
    const byAdmin = !isCustomer;
    const past = daysUntil(r.plan.date) < 0;
    const reason = trimStr(req.body.reason, 200);
    if (byAdmin && reason.length < 3) return res.status(400).json({ error: 'Please give a short reason.' });
    if (!byAdmin && r.status === 'accepted' && past) return wrong('This event has passed. Ask the decorator to mark it complete.');
    // Once the event day has passed the home owner can only cancel a still-pending request.
    from = !byAdmin && past ? 'pending' : { $in: OPEN };
    set = { status: 'cancelled', declineReason: byAdmin ? `Cancelled by the support team: ${reason}` : 'Cancelled by the home owner', closedAt: now };
  } else if (action === 'complete') {
    if (r.status !== 'accepted') return wrong(r.status === 'pending' ? 'Accept the request with a quote first.' : `This request is already ${r.status}.`);
    if (daysUntil(r.plan.date) > 0) return wrong('You can mark it complete on or after the event day.');
    from = 'accepted';
    set = { status: 'completed', closedAt: now };
  }
  const updated = await DecorRequest.findOneAndUpdate({ ...match, status: from }, { $set: set }, { returnDocument: 'after', runValidators: true })
    .populate('plan')
    .populate('customer', CUSTOMER_FIELDS)
    .populate('decorator', DECORATOR_FIELDS);
  if (!updated) {
    const current = await DecorRequest.findById(r._id).select('status');
    if (action === 'accept' && current?.status === 'pending') return planChanged();
    return wrong(current ? `This request is already ${current.status}.` : 'This request could not be found.');
  }
  res.json({ request: requestJSON(updated, req.user, { withPlan: true }) });
});

module.exports = router;
