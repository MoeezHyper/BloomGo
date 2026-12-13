// Garden Service Booking API (mounted at /api/bookings).
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const User = require('../models/User');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadImages } = require('../middleware/upload');
const { trimStr } = require('../utils');
const { cityById } = require('../data/cities');
const B = require('../services/bookings');

const router = express.Router();
router.use(requireAuth);

const { ACTIVE } = Booking;
const CHANGEABLE = ['requested', 'confirmed'];
// The gardener's contact details and the full address are shared from these states on.
const SHARED = ['confirmed', 'in_progress', 'completed'];
const PHOTO_RE = /^\/uploads\/[\w.-]+$/;
const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v);
const sameId = (a, b) => !!a && !!b && String(a._id ?? a) === String(b._id ?? b);
const bad = (res, error, status = 400) => res.status(status).json({ error });

// ---------- Helpers ----------
const customerCity = (u) => (u.addresses.find((a) => a.isDefault) || u.addresses[0])?.city || u.city || 'islamabad';

async function cityGardeners(city) {
  const list = await User.find({ role: 'gardener', status: 'active' }).sort({ createdAt: 1 });
  return list.filter((g) => B.servesCity(g, city));
}

async function findGardener(id) {
  if (!isId(id)) return null;
  const g = await User.findById(id);
  return g && g.role === 'gardener' && g.status === 'active' ? g : null;
}

// Keys "gardenerId|date|slot" of active bookings that block a gardener's slot.
async function busyKeys(gardenerIds, dates, excludeId) {
  if (!gardenerIds.length) return new Set();
  const q = { gardener: { $in: gardenerIds }, date: { $in: dates }, status: { $in: ACTIVE } };
  if (excludeId) q._id = { $ne: excludeId };
  const rows = await Booking.find(q, { gardener: 1, date: 1, slot: 1 }).lean();
  return new Set(rows.map((r) => `${r.gardener}|${r.date}|${r.slot}`));
}

// Keys "date|slot" where this customer already has an active visit.
async function customerKeys(customerId, dates, excludeId) {
  const q = { customer: customerId, date: { $in: dates }, status: { $in: ACTIVE } };
  if (excludeId) q._id = { $ne: excludeId };
  const rows = await Booking.find(q, { date: 1, slot: 1 }).lean();
  return new Set(rows.map((r) => `${r.date}|${r.slot}`));
}

function slotsFor(date, gardeners, busy, mine, now = Date.now()) {
  const working = gardeners.filter((g) => B.worksOn(g, date));
  return B.SLOTS.map((s) => {
    let reason = null;
    if (B.isTooSoon(date, s.id, now)) reason = 'past';
    else if (!working.length) reason = 'off';
    else if (mine.has(`${date}|${s.id}`)) reason = 'yours';
    else if (!working.some((g) => !busy.has(`${g._id}|${date}|${s.id}`))) reason = gardeners.length === 1 ? 'booked' : 'full';
    return { id: s.id, label: s.label, startLabel: s.startLabel, available: !reason, reason };
  });
}

const STALE_MS = 24 * 3600000;

// Closed automatically: requests nobody confirmed before the visit time, and confirmed
// visits that were never started by a day after their end time.
async function closeLapsed() {
  const now = new Date();
  const close = (filter, note) =>
    Booking.updateMany(filter, {
      $set: { status: 'cancelled', cancelReason: note, updatedAt: now },
      $unset: { slotKey: 1 },
      $push: { history: { type: 'cancelled', at: now, byRole: 'system', byName: '', note } },
      $inc: { __v: 1 },
    });
  await close({ status: 'requested', startAt: { $lte: now } }, 'No gardener confirmed the request before the visit time.');
  await close({ status: 'confirmed', endAt: { $lte: new Date(now.getTime() - STALE_MS) } }, 'The visit was never started, so it was closed automatically.');
}

const isOpen = (b) => !b.gardener && b.status === 'requested';

function canSee(b, u) {
  if (u.role === 'admin') return true;
  if (u.role === 'customer') return sameId(b.customer, u);
  if (u.role === 'gardener') {
    if (sameId(b.gardener, u)) return true;
    return isOpen(b) && B.servesCity(u, b.city) && !b.passedBy.some((id) => sameId(id, u));
  }
  return false;
}

// Unconfirmed requests can be changed any time; confirmed visits until the cutoff.
const changeable = (b, now = Date.now()) => b.status === 'requested' || (b.status === 'confirmed' && b.startAt.getTime() - now >= B.CHANGE_CUTOFF_MS);
const cutoffMsg = (what) => `Confirmed visits can be ${what} until ${B.CHANGE_CUTOFF_MS / 3600000} hours before the start time. Please call your gardener.`;

function permissions(b, u, now = Date.now()) {
  const assigned = sameId(b.gardener, u);
  const canChange = changeable(b, now);
  const ownCustomer = u.role === 'customer' && sameId(b.customer, u);
  const gardener = u.role === 'gardener';
  return {
    cancel: (ownCustomer && canChange) || (u.role === 'admin' && ACTIVE.includes(b.status)),
    reschedule: ownCustomer && canChange,
    accept: gardener && b.status === 'requested' && (assigned || isOpen(b)),
    decline: gardener && b.status === 'requested' && (assigned || isOpen(b)),
    start: gardener && assigned && b.status === 'confirmed' && B.todayPk(now) >= b.date,
    complete: gardener && assigned && b.status === 'in_progress',
  };
}

const personView = (p, withPhone) => (p ? { id: String(p._id), name: p.name, avatarColor: p.avatarColor, phone: withPhone ? p.phone || '' : '' } : null);

// The booking as the given viewer may see it (expects customer and gardener populated).
function view(b, u) {
  const svc = B.serviceById(b.serviceId);
  const slot = B.slotById(b.slot);
  const assigned = sameId(b.gardener, u);
  const admin = u.role === 'admin';
  // The assigned gardener sees the full address and phone only once they have accepted.
  const shared = assigned && SHARED.includes(b.status);
  const fullAddress = admin || u.role === 'customer' || shared;
  const g = b.gardener;
  return {
    id: String(b._id),
    ref: b.ref,
    status: b.status,
    open: isOpen(b),
    service: { id: b.serviceId, name: svc?.name ?? 'Garden service', icon: svc?.icon ?? 'leaf-outline', durationHours: svc?.durationHours ?? 2 },
    date: b.date,
    weekday: B.weekdayOf(b.date),
    slot: b.slot,
    slotLabel: slot?.label ?? b.slot,
    when: B.whenLabel(b.date, b.slot),
    startAt: b.startAt,
    endAt: b.endAt,
    city: b.city,
    address: fullAddress ? b.address : { label: '', line1: '', area: b.address.area, city: b.address.city, notes: '' },
    size: b.size,
    addOns: b.addOns.map((id) => B.addOnById(id)?.name).filter(Boolean),
    notes: b.notes,
    photos: b.photos,
    price: b.price,
    cancelReason: b.cancelReason,
    declineReason: b.declineReason,
    history: b.history.map((h) => ({ type: h.type, at: h.at, byRole: h.byRole, byName: h.byName, note: h.note })),
    customer: u.role === 'customer' ? null : personView(b.customer, admin || shared),
    gardener: g
      ? { ...personView(g, admin || assigned || (u.role === 'customer' && SHARED.includes(b.status))), experienceYears: g.professional?.experienceYears ?? 0, rate: g.professional?.rate ?? 0 }
      : null,
    can: permissions(b, u),
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

const populate = (q) => q.populate('customer', 'name phone avatarColor').populate('gardener', 'name phone avatarColor professional');

async function loadVisible(req, res) {
  if (!isId(req.params.id)) {
    bad(res, 'Booking not found.', 404);
    return null;
  }
  const b = await populate(Booking.findById(req.params.id));
  if (!b || !canSee(b, req.user)) {
    bad(res, 'Booking not found.', 404);
    return null;
  }
  return b;
}

const event = (u, type, note = '') => ({ type, at: new Date(), byRole: u.role, byName: u.name, note });

const CHANGED_MSG = 'This booking was just updated. Please refresh and try again.';

// Saves with a version check, so a change that raced with another one fails with a 409.
async function saveSafely(b, res, conflictMsg = CHANGED_MSG) {
  try {
    await b.save();
    return true;
  } catch (e) {
    if (e instanceof mongoose.Error.VersionError) {
      bad(res, CHANGED_MSG, 409);
      return false;
    }
    if (e.code === 11000 && e.keyPattern?.slotKey) {
      bad(res, conflictMsg, 409);
      return false;
    }
    throw e;
  }
}

async function respond(res, id, u, status = 200) {
  const fresh = await populate(Booking.findById(id));
  res.status(status).json({ booking: view(fresh, u) });
}

async function newRef() {
  for (;;) {
    const ref = `GS-${crypto.randomInt(10000, 99999)}`;
    if (!(await Booking.exists({ ref }))) return ref;
  }
}

function cleanAddOns(v) {
  if (v === undefined || v === null) return { addOns: [] };
  if (!Array.isArray(v) || v.some((id) => !B.addOnById(id))) return { error: 'Please choose add-ons from the list.' };
  return { addOns: [...new Set(v)] };
}

function checkSize(service, size) {
  const sz = B.sizeById(size);
  if (!sz) return 'Please choose the size of your garden.';
  if (!service.sizes.includes(size)) return `${service.name} is offered for ${service.sizes.join(' and ')} spaces.`;
  return null;
}

function checkDateSlot(date, slot) {
  if (!B.isValidDate(date)) return 'Please choose a date.';
  if (!B.slotById(slot)) return 'Please choose a time slot.';
  if (!B.inWindow(date)) return `Visits can be booked up to ${B.BOOKING_WINDOW_DAYS} days ahead.`;
  if (B.isTooSoon(date, slot)) return 'That time has passed or is too soon. Please pick a later slot.';
  return null;
}

// ---------- Catalog ----------
router.get('/services', (_req, res) => {
  res.json({
    services: B.SERVICES,
    slots: B.SLOTS,
    sizes: B.SIZES,
    addOns: B.ADD_ONS,
    windowDays: B.BOOKING_WINDOW_DAYS,
    discountDays: B.DISCOUNT_DAYS,
    changeCutoffHours: B.CHANGE_CUTOFF_MS / 3600000,
  });
});

// Gardeners serving a city, with simple track-record stats.
router.get('/gardeners', requireRole('customer', 'admin'), async (req, res) => {
  const city = req.query.city || customerCity(req.user);
  if (!cityById(city)) return bad(res, 'Unknown city.');
  const gardeners = await cityGardeners(city);
  const ids = gardeners.map((g) => g._id);
  const stats = await Booking.aggregate([
    { $match: { gardener: { $in: ids }, status: { $in: ['completed', 'confirmed', 'in_progress'] } } },
    { $group: { _id: { g: '$gardener', done: { $eq: ['$status', 'completed'] } }, n: { $sum: 1 } } },
  ]);
  const count = (g, done) => stats.find((s) => sameId(s._id.g, g) && s._id.done === done)?.n ?? 0;
  res.json({
    city,
    gardeners: gardeners.map((g) => {
      const p = g.professional || {};
      return {
        id: String(g._id),
        name: g.name,
        avatarColor: g.avatarColor,
        city: g.city,
        experienceYears: p.experienceYears || 0,
        rate: p.rate || 0,
        skills: p.skills || [],
        availableDays: p.availableDays?.length ? p.availableDays : B.WEEKDAYS,
        serviceAreas: p.serviceAreas?.length ? p.serviceAreas : [g.city],
        hours: p.hours || '',
        bio: p.bio || '',
        completedJobs: count(g._id, true),
        upcomingJobs: count(g._id, false),
        memberSince: g.createdAt,
      };
    }),
  });
});

// Resolves who a slot check is for: a booking being rescheduled, one gardener or everyone in a city.
async function slotTarget(req) {
  const u = req.user;
  if (req.query.bookingId) {
    if (!isId(req.query.bookingId)) return { error: 'Booking not found.', status: 404 };
    const b = await Booking.findById(req.query.bookingId);
    if (!b || !sameId(b.customer, u)) return { error: 'Booking not found.', status: 404 };
    const gardeners = b.gardener ? [await User.findById(b.gardener)].filter(Boolean) : await cityGardeners(b.city);
    return { gardeners, exclude: b._id, current: b };
  }
  if (req.query.gardenerId) {
    const g = await findGardener(req.query.gardenerId);
    if (!g) return { error: 'That gardener is not available.', status: 404 };
    return { gardeners: [g] };
  }
  const city = req.query.city || customerCity(u);
  if (!cityById(city)) return { error: 'Unknown city.' };
  return { gardeners: await cityGardeners(city) };
}

// Free and taken time slots for one day.
router.get('/slots', requireRole('customer'), async (req, res) => {
  const { date } = req.query;
  if (!B.isValidDate(date)) return bad(res, 'Please choose a date.');
  if (!B.inWindow(date)) return bad(res, `Visits can be booked up to ${B.BOOKING_WINDOW_DAYS} days ahead.`);
  const t = await slotTarget(req);
  if (t.error) return bad(res, t.error, t.status);
  const busy = await busyKeys(t.gardeners.map((g) => g._id), [date], t.exclude);
  const mine = await customerKeys(req.user._id, [date], t.exclude);
  const slots = slotsFor(date, t.gardeners, busy, mine).map((s) =>
    t.current && t.current.date === date && t.current.slot === s.id ? { ...s, available: false, reason: 'current' } : s
  );
  res.json({ date, weekday: B.weekdayOf(date), noGardeners: t.gardeners.length === 0, slots });
});

// The booking window day by day, with how many slots are still free.
router.get('/days', requireRole('customer'), async (req, res) => {
  const t = await slotTarget(req);
  if (t.error) return bad(res, t.error, t.status);
  const { first } = B.bookingWindow();
  const dates = Array.from({ length: B.BOOKING_WINDOW_DAYS }, (_, i) => B.addDays(first, i));
  const busy = await busyKeys(t.gardeners.map((g) => g._id), dates, t.exclude);
  const mine = await customerKeys(req.user._id, dates, t.exclude);
  const days = dates.map((date) => {
    const slots = slotsFor(date, t.gardeners, busy, mine);
    const working = t.gardeners.some((g) => B.worksOn(g, date));
    return { date, weekday: B.weekdayOf(date), free: slots.filter((s) => s.available).length, off: !working, passed: slots.every((s) => s.reason === 'past'), discount: B.DISCOUNT_DAYS.includes(B.weekdayOf(date)) };
  });
  res.json({ noGardeners: t.gardeners.length === 0, days });
});

// Garden photos for a new booking. Returns public paths to send with the booking.
router.post('/photos', requireRole('customer'), uploadImages('photos', 4), (req, res) => {
  if (!req.files?.length) return bad(res, 'Please choose at least one photo.');
  res.status(201).json({ photos: req.files.map((f) => `/uploads/${f.filename}`) });
});

// Server-side price estimate.
router.post('/estimate', requireRole('customer'), async (req, res) => {
  const body = req.body || {};
  const { serviceId, size, date, gardenerId, addressId } = body;
  const service = B.serviceById(serviceId);
  if (!service) return bad(res, 'Please choose a service.');
  const sizeErr = checkSize(service, size);
  if (sizeErr) return bad(res, sizeErr);
  const { addOns, error } = cleanAddOns(body.addOns);
  if (error) return bad(res, error);
  if (date !== undefined && date !== null && !B.isValidDate(date)) return bad(res, 'Please choose a valid date.');
  let city = body.city;
  if (addressId) {
    const a = req.user.addresses.find((x) => x.id === addressId);
    if (!a) return bad(res, 'That address was not found.');
    city = a.city;
  }
  city = city || customerCity(req.user);
  if (!cityById(city)) return bad(res, 'Unknown city.');
  const gardener = gardenerId ? await findGardener(gardenerId) : null;
  if (gardenerId && !gardener) return bad(res, 'That gardener is not available.');
  res.json({ estimate: B.estimate({ service, size, addOns, city, date, gardener }) });
});

// ---------- Bookings ----------
router.get('/', async (req, res) => {
  const u = req.user;
  await closeLapsed();
  // Newest 300 first, then back into date order.
  if (u.role === 'customer') {
    const items = (await populate(Booking.find({ customer: u._id }).sort({ startAt: -1 }).limit(300))).reverse();
    return res.json({ items: items.map((b) => view(b, u)) });
  }
  if (u.role === 'gardener') {
    const mine = (await populate(Booking.find({ gardener: u._id }).sort({ startAt: -1 }).limit(300))).reverse();
    const openRaw = await populate(Booking.find({ gardener: null, status: 'requested', passedBy: { $ne: u._id } }).sort({ startAt: 1 }).limit(100));
    const open = openRaw.filter((b) => B.servesCity(u, b.city));
    return res.json({ items: mine.map((b) => view(b, u)), open: open.map((b) => view(b, u)) });
  }
  if (u.role !== 'admin') return bad(res, 'You do not have access to this area.', 403);

  const filter = {};
  const status = req.query.status;
  if (status === 'open') Object.assign(filter, { gardener: null, status: 'requested' });
  else if (status && status !== 'all') {
    if (!Booking.STATUSES.includes(status)) return bad(res, 'Unknown status filter.');
    filter.status = status;
  }
  const q = trimStr(req.query.q, 60);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const people = await User.find({ $or: [{ name: rx }, { email: rx }] }, { _id: 1 }).lean();
    const ids = people.map((p) => p._id);
    const services = B.SERVICES.filter((s) => rx.test(s.name)).map((s) => s.id);
    filter.$or = [{ ref: rx }, { customer: { $in: ids } }, { gardener: { $in: ids } }, { serviceId: { $in: services } }, { 'address.area': rx }];
  }
  const items = await populate(Booking.find(filter).sort({ startAt: -1 }).limit(300));
  const grouped = await Booking.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, value: { $sum: '$price.total' } } }]);
  const counts = { all: 0, open: await Booking.countDocuments({ gardener: null, status: 'requested' }) };
  for (const s of Booking.STATUSES) counts[s] = 0;
  for (const g of grouped) {
    counts[g._id] = g.n;
    counts.all += g.n;
  }
  const completedValue = grouped.find((g) => g._id === 'completed')?.value ?? 0;
  res.json({ items: items.map((b) => view(b, u)), counts, completedValue });
});

router.post('/', requireRole('customer'), async (req, res) => {
  const u = req.user;
  const body = req.body || {};
  const service = B.serviceById(body.serviceId);
  if (!service) return bad(res, 'Please choose a service.');
  const sizeErr = checkSize(service, body.size);
  if (sizeErr) return bad(res, sizeErr);
  const { addOns, error } = cleanAddOns(body.addOns);
  if (error) return bad(res, error);
  const timeErr = checkDateSlot(body.date, body.slot);
  if (timeErr) return bad(res, timeErr);
  const addr = u.addresses.find((a) => a.id === body.addressId);
  if (!addr) return bad(res, 'Please choose the address for the visit.');
  if (!cityById(addr.city)) return bad(res, 'That address has an unknown city. Please edit it first.');

  if (body.photos !== undefined && !Array.isArray(body.photos)) return bad(res, 'Photos could not be read.');
  const photos = body.photos || [];
  if (photos.length > 4) return bad(res, 'You can add up to 4 photos.');
  if (photos.some((p) => typeof p !== 'string' || !PHOTO_RE.test(p))) return bad(res, 'Please upload photos through the app.');

  let gardener = null;
  if (body.gardenerId) {
    gardener = await findGardener(body.gardenerId);
    if (!gardener) return bad(res, 'That gardener is not available.');
    if (!B.servesCity(gardener, addr.city)) return bad(res, `${gardener.name} does not work in ${cityById(addr.city).name}. Choose another gardener or any available gardener.`);
    if (!B.worksOn(gardener, body.date)) return bad(res, `${gardener.name} does not work on ${B.weekdayOf(body.date)}s. Please pick another day.`);
  } else {
    const pool = (await cityGardeners(addr.city)).filter((g) => B.worksOn(g, body.date));
    if (!pool.length) return bad(res, `No gardeners are available in ${cityById(addr.city).name} on that day yet.`);
    const busy = await busyKeys(pool.map((g) => g._id), [body.date]);
    if (pool.every((g) => busy.has(`${g._id}|${body.date}|${body.slot}`))) return bad(res, 'Every gardener is booked at that time. Please pick another slot.', 409);
  }
  if ((await customerKeys(u._id, [body.date])).has(`${body.date}|${body.slot}`)) return bad(res, 'You already have a visit booked at that time.', 409);

  const { startAt, endAt } = B.slotTimes(body.date, body.slot);
  const b = new Booking({
    ref: await newRef(),
    customer: u._id,
    gardener: gardener?._id ?? null,
    serviceId: service.id,
    date: body.date,
    slot: body.slot,
    startAt,
    endAt,
    city: addr.city,
    address: { label: addr.label, line1: addr.line1, area: addr.area, city: addr.city, notes: addr.notes },
    size: body.size,
    addOns,
    notes: trimStr(body.notes, 500),
    photos,
    price: B.estimate({ service, size: body.size, addOns, city: addr.city, date: body.date, gardener }),
    status: 'requested',
    wasOpen: !gardener,
    history: [event(u, 'created', gardener ? `Sent to ${gardener.name}` : 'Open to gardeners nearby')],
  });
  if (!(await saveSafely(b, res, `${gardener?.name ?? 'The gardener'} was just booked at that time. Please pick another slot.`))) return;
  await respond(res, b._id, u, 201);
});

router.get('/:id', async (req, res) => {
  await closeLapsed();
  const b = await loadVisible(req, res);
  if (b) res.json({ booking: view(b, req.user) });
});

router.post('/:id/reschedule', requireRole('customer'), async (req, res) => {
  const u = req.user;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (!CHANGEABLE.includes(b.status)) return bad(res, 'Only requested or confirmed visits can be rescheduled.', 409);
  if (!changeable(b)) return bad(res, cutoffMsg('rescheduled'), 409);
  const { date, slot } = req.body || {};
  const timeErr = checkDateSlot(date, slot);
  if (timeErr) return bad(res, timeErr);
  if (date === b.date && slot === b.slot) return bad(res, 'Please choose a different time from the current one.');
  if (b.gardener && !B.worksOn(b.gardener, date)) return bad(res, `${b.gardener.name} does not work on ${B.weekdayOf(date)}s. Please pick another day.`);
  if (!b.gardener) {
    const pool = (await cityGardeners(b.city)).filter((g) => B.worksOn(g, date));
    if (!pool.length) return bad(res, 'No gardeners are available on that day. Please pick another day.');
  }
  if ((await customerKeys(u._id, [date], b._id)).has(`${date}|${slot}`)) return bad(res, 'You already have a visit booked at that time.', 409);

  const before = B.whenLabel(b.date, b.slot);
  const oldTotal = b.price.total;
  const { startAt, endAt } = B.slotTimes(date, slot);
  Object.assign(b, { date, slot, startAt, endAt });
  b.price = B.estimate({ service: B.serviceById(b.serviceId), size: b.size, addOns: b.addOns, city: b.city, date, gardener: b.gardener });
  const priceNote = b.price.total !== oldTotal ? ` New total ${B.formatPKR(b.price.total)}.` : '';
  // A confirmed gardener has to accept the new time again.
  const reconfirm = b.gardener && b.status === 'confirmed';
  if (reconfirm) b.status = 'requested';
  const askNote = reconfirm ? ` Waiting for ${b.gardener.name} to confirm the new time.` : '';
  b.history.push(event(u, 'rescheduled', `Moved from ${before} to ${B.whenLabel(date, slot)}.${priceNote}${askNote}`));
  if (!(await saveSafely(b, res, `${b.gardener?.name ?? 'The gardener'} is already booked at that time. Please pick another slot.`))) return;
  await respond(res, b._id, u);
});

router.post('/:id/cancel', requireRole('customer', 'admin'), async (req, res) => {
  const u = req.user;
  const b = await loadVisible(req, res);
  if (!b) return;
  const reason = trimStr(req.body?.reason, 300);
  if (reason.length < 3) return bad(res, 'Please tell us why you are cancelling.');
  if (!ACTIVE.includes(b.status)) return bad(res, 'This booking can no longer be cancelled.', 409);
  if (u.role === 'customer') {
    if (!CHANGEABLE.includes(b.status)) return bad(res, 'This visit has already started and can no longer be cancelled.', 409);
    if (!changeable(b)) return bad(res, cutoffMsg('cancelled'), 409);
  }
  b.status = 'cancelled';
  b.cancelReason = reason;
  b.history.push(event(u, 'cancelled', reason));
  if (!(await saveSafely(b, res))) return;
  await respond(res, b._id, u);
});

// An open request this gardener could see but that someone else took (or that closed) meanwhile.
async function lostOpenRequest(req, res) {
  if (!isId(req.params.id)) return false;
  const raw = await Booking.findById(req.params.id, { wasOpen: 1, gardener: 1, status: 1, city: 1 }).lean();
  if (!raw?.wasOpen || sameId(raw.gardener, req.user) || !B.servesCity(req.user, raw.city)) return false;
  if (!raw.gardener && raw.status === 'requested') return false;
  bad(res, raw.gardener ? 'Another gardener has already accepted this request.' : 'This request is no longer open.', 409);
  return true;
}

router.post('/:id/accept', requireRole('gardener'), async (req, res) => {
  const u = req.user;
  await closeLapsed();
  if (await lostOpenRequest(req, res)) return;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (b.status !== 'requested') return bad(res, 'This request has already been answered.', 409);
  if (b.startAt.getTime() <= Date.now()) return bad(res, 'The visit time has passed, so this request can no longer be accepted.', 409);
  if (!B.worksOn(u, b.date)) return bad(res, `${B.weekdayOf(b.date)} is not one of your working days. Update your availability first.`, 409);
  const conflict = 'You already have a visit at this time.';
  if (sameId(b.gardener, u)) {
    b.status = 'confirmed';
    b.history.push(event(u, 'confirmed'));
    if (!(await saveSafely(b, res, conflict))) return;
    return respond(res, b._id, u);
  }
  // Open request: the first gardener to accept gets it.
  try {
    const won = await Booking.findOneAndUpdate(
      { _id: b._id, gardener: null, status: 'requested', passedBy: { $ne: u._id } },
      {
        $set: { gardener: u._id, status: 'confirmed', slotKey: `${u._id}|${b.date}|${b.slot}`, updatedAt: new Date() },
        $push: { history: event(u, 'confirmed', `Accepted by ${u.name}`) },
        $inc: { __v: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!won) {
      if (!(await lostOpenRequest(req, res))) bad(res, 'This request is no longer open.', 409);
      return;
    }
  } catch (e) {
    if (e.code === 11000 && e.keyPattern?.slotKey) return bad(res, conflict, 409);
    throw e;
  }
  await respond(res, b._id, u);
});

router.post('/:id/decline', requireRole('gardener'), async (req, res) => {
  const u = req.user;
  if (await lostOpenRequest(req, res)) return;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (b.status !== 'requested') return bad(res, 'This request has already been answered.', 409);
  const reason = trimStr(req.body?.reason, 300);
  if (isOpen(b)) {
    // Passing on an open request only hides it for this gardener.
    await Booking.updateOne({ _id: b._id }, { $addToSet: { passedBy: u._id } });
    return res.json({ ok: true, passed: true });
  }
  if (reason.length < 3) return bad(res, 'Please give the home owner a short reason.');
  b.status = 'declined';
  b.declineReason = reason;
  b.history.push(event(u, 'declined', reason));
  if (!(await saveSafely(b, res))) return;
  await respond(res, b._id, u);
});

router.post('/:id/start', requireRole('gardener'), async (req, res) => {
  const u = req.user;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (!sameId(b.gardener, u)) return bad(res, 'Accept this request before starting it.', 409);
  if (b.status !== 'confirmed') return bad(res, 'Only confirmed visits can be started.', 409);
  if (B.todayPk() < b.date) return bad(res, 'You can start this visit on the day it is booked.', 409);
  b.status = 'in_progress';
  b.history.push(event(u, 'in_progress'));
  if (!(await saveSafely(b, res))) return;
  await respond(res, b._id, u);
});

router.post('/:id/complete', requireRole('gardener'), async (req, res) => {
  const u = req.user;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (!sameId(b.gardener, u)) return bad(res, 'This visit is not assigned to you.', 409);
  if (b.status !== 'in_progress') return bad(res, 'Mark the visit as in progress before completing it.', 409);
  b.status = 'completed';
  b.history.push(event(u, 'completed', trimStr(req.body?.note, 300)));
  if (!(await saveSafely(b, res))) return;
  await respond(res, b._id, u);
});

module.exports = router;
