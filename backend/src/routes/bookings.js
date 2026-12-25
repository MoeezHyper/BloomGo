// Garden Service Booking API (mounted at /api/bookings).
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const User = require('../models/User');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadImages, uploadExists } = require('../middleware/upload');
const { trimStr } = require('../utils');
const { cityById } = require('../data/cities');
const B = require('../services/bookings');

const router = express.Router();
router.use(requireAuth);

const { ACTIVE } = Booking;
const CHANGEABLE = ['requested', 'confirmed'];
const AGREED = ['confirmed', 'in_progress'];
// The gardener's contact details and the full address are shared from these states on.
const SHARED = ['confirmed', 'in_progress', 'completed'];
const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v);
const sameId = (a, b) => !!a && !!b && String(a._id ?? a) === String(b._id ?? b);
const bad = (res, error, status = 400, extra) => res.status(status).json({ error, ...extra });

// Visits whose time has passed are closed before anything reads or changes a booking, so they
// never hold a slot.
router.use(async (_req, _res, next) => {
  await B.closeLapsed();
  next();
});

// ---------- Helpers ----------
const customerCity = (u) => (u.addresses.find((a) => a.isDefault) || u.addresses[0])?.city || u.city || 'islamabad';

async function cityGardeners(city) {
  const list = await User.find({ role: 'gardener', status: 'active' }).sort({ createdAt: 1 });
  return list.filter((g) => B.servesCity(g, city));
}

const isWorking = (g) => g.role === 'gardener' && g.status === 'active';

async function findGardener(id) {
  if (!isId(id)) return null;
  const g = await User.findById(id);
  return g && isWorking(g) ? g : null;
}

const hoursOf = (b) => B.visitHours(b.serviceId, b.addOns);
// "date|slot" for every slot a booking runs into.
const slotKeys = (b) => B.slotsCovered(b.slot, hoursOf(b)).map((s) => `${b.date}|${s}`);
const VISIT_FIELDS = { gardener: 1, date: 1, slot: 1, serviceId: 1, addOns: 1 };

// Keys "gardenerId|date|slot" of active bookings that block a gardener's slots.
async function busyKeys(gardenerIds, dates, excludeId) {
  if (!gardenerIds.length) return new Set();
  const q = { gardener: { $in: gardenerIds }, date: { $in: dates }, status: { $in: ACTIVE } };
  if (excludeId) q._id = { $ne: excludeId };
  const rows = await Booking.find(q, VISIT_FIELDS).lean();
  return new Set(rows.flatMap((r) => slotKeys(r).map((k) => `${r.gardener}|${k}`)));
}

// Keys "date|slot" where this customer already has an active visit.
async function customerKeys(customerId, dates, excludeId) {
  const q = { customer: customerId, date: { $in: dates }, status: { $in: ACTIVE } };
  if (excludeId) q._id = { $ne: excludeId };
  const rows = await Booking.find(q, VISIT_FIELDS).lean();
  return new Set(rows.flatMap(slotKeys));
}

const isFree = (busy, g, date, slot, hours) => B.slotsCovered(slot, hours).every((s) => !busy.has(`${g._id}|${date}|${s}`));

// Every start time of a day for a visit of `hours`; `current` is the booking being moved.
function slotsFor(date, { gardeners, hours, current }, busy, mine, now = Date.now()) {
  return B.SLOTS.map((s) => {
    const able = gardeners.filter((g) => B.canCover(g, date, s.id, hours));
    let reason = null;
    if (current && current.date === date && current.slot === s.id) reason = 'current';
    else if (B.isTooSoon(date, s.id, now)) reason = 'past';
    else if (!able.length) reason = 'off';
    else if (B.slotsCovered(s.id, hours).some((id) => mine.has(`${date}|${id}`))) reason = 'yours';
    else if (!able.some((g) => isFree(busy, g, date, s.id, hours))) reason = gardeners.length === 1 ? 'booked' : 'full';
    return { id: s.id, label: B.rangeLabel(s.id, hours), startLabel: s.startLabel, available: !reason, reason };
  });
}

const inactiveMsg = (g) => `${g.name} is no longer available. Please cancel this visit and book another gardener.`;
const DUPLICATE_MSG = 'You already have a visit booked at that time.';

// Why a visit can't be placed at this time, as [message, status, extra], or null when it can.
async function placeProblem({ customer, gardener, city, date, slot, hours, exclude }) {
  const covered = B.slotsCovered(slot, hours);
  const mine = await customerKeys(customer._id, [date], exclude);
  if (covered.some((s) => mine.has(`${date}|${s}`))) return [DUPLICATE_MSG, 409, { code: 'duplicate' }];
  if (gardener) {
    if (!B.worksOn(gardener, date)) return [`${gardener.name} does not work on ${B.dayName(date)}s. Please pick another day.`];
    if (!B.inHours(gardener, slot, hours)) return [`${gardener.name} works ${gardener.professional.hours} and this visit takes about ${hours} hours. Please pick another slot.`];
    const busy = await busyKeys([gardener._id], [date], exclude);
    return isFree(busy, gardener, date, slot, hours) ? null : [`${gardener.name} is already booked at that time. Please pick another slot.`, 409];
  }
  const working = (await cityGardeners(city)).filter((g) => B.worksOn(g, date));
  if (!working.length) return [`No gardeners are available in ${cityById(city)?.name ?? 'your city'} on that day yet. Please pick another day.`];
  const pool = working.filter((g) => B.inHours(g, slot, hours));
  if (!pool.length) return ['No gardeners work at that time. Please pick another slot.'];
  const busy = await busyKeys(pool.map((g) => g._id), [date], exclude);
  return pool.some((g) => isFree(busy, g, date, slot, hours)) ? null : ['Every gardener is booked at that time. Please pick another slot.', 409];
}

const isOpen = (b) => !b.gardener && b.status === 'requested';

// The gardener's own visits that can stop them accepting another one.
const activeVisits = (u) => (u.role === 'gardener' ? Booking.find({ gardener: u._id, status: { $in: ACTIVE } }, { ...VISIT_FIELDS, status: 1 }).lean() : []);

// Why this gardener can't accept a request ('' when they can).
function acceptBlock(b, u, visits) {
  if (b.startAt.getTime() <= Date.now()) return 'The visit time has passed, so this request can no longer be accepted.';
  if (!B.worksOn(u, b.date)) return `${B.dayName(b.date)} is not one of your working days. Update your availability first.`;
  if (!B.inHours(u, b.slot, hoursOf(b))) return `This visit (${B.rangeLabel(b.slot, hoursOf(b))}) is outside your working hours. Update your availability first.`;
  // A request sent to this gardener already holds its time, so only agreed visits can clash with it.
  const against = b.gardener ? AGREED : ACTIVE;
  const keys = new Set(slotKeys(b));
  const clash = visits.some((v) => !sameId(v, b) && against.includes(v.status) && slotKeys(v).some((k) => keys.has(k)));
  return clash ? CONFLICT_MSG : '';
}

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

function permissions(b, u, canAccept, now = Date.now()) {
  const assigned = sameId(b.gardener, u);
  const canChange = changeable(b, now);
  const ownCustomer = u.role === 'customer' && sameId(b.customer, u);
  const gardener = u.role === 'gardener';
  return {
    cancel: (ownCustomer && canChange) || (u.role === 'admin' && ACTIVE.includes(b.status)),
    reschedule: ownCustomer && canChange,
    accept: canAccept,
    decline: gardener && b.status === 'requested' && (assigned || isOpen(b)),
    start: gardener && assigned && b.status === 'confirmed' && B.todayPk(now) >= b.date,
    complete: gardener && assigned && b.status === 'in_progress',
  };
}

const personView = (p, withPhone) => (p ? { id: String(p._id), name: p.name, avatarColor: p.avatarColor, phone: withPhone ? p.phone || '' : '' } : null);

// The booking as the given viewer may see it (expects customer and gardener populated).
// `visits` is activeVisits() of a gardener viewer.
function view(b, u, visits = []) {
  const svc = B.serviceById(b.serviceId);
  const hours = hoursOf(b);
  const assigned = sameId(b.gardener, u);
  const admin = u.role === 'admin';
  // The assigned gardener sees the full address and phone only once they have accepted.
  const shared = assigned && SHARED.includes(b.status);
  const fullAddress = admin || u.role === 'customer' || shared;
  const g = b.gardener;
  const answerable = u.role === 'gardener' && b.status === 'requested' && (assigned || isOpen(b));
  const acceptBlockedReason = answerable ? acceptBlock(b, u, visits) : '';
  const canAccept = answerable && !acceptBlockedReason;
  return {
    id: String(b._id),
    ref: b.ref,
    status: b.status,
    open: isOpen(b),
    allPassed: isOpen(b) && b.allPassed,
    service: { id: b.serviceId, name: svc?.name ?? 'Garden service', icon: svc?.icon ?? 'leaf-outline', durationHours: hours },
    date: b.date,
    weekday: B.weekdayOf(b.date),
    slot: b.slot,
    slotLabel: B.rangeLabel(b.slot, hours),
    when: B.whenLabel(b.date, b.slot),
    startAt: b.startAt,
    endAt: B.slotTimes(b.date, b.slot, hours).endAt,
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
    can: permissions(b, u, canAccept),
    canAccept,
    acceptBlockedReason,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

const populate = (q) => q.populate('customer', 'name phone avatarColor').populate('gardener', 'name phone avatarColor professional role status');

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

const CONFLICT_MSG = 'You already have a visit at this time.';
const CHANGED_MSG = 'This booking was just updated. Please refresh and try again.';

// The unique index on `claims` refused an overlapping visit (see models/Booking.js).
const isClash = (e) => e.code === 11000 && !!e.keyPattern?.claims;
const isCustomerClash = (e) => String(e.keyValue?.claims).startsWith('c:');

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
    if (isClash(e)) {
      if (isCustomerClash(e)) bad(res, DUPLICATE_MSG, 409, { code: 'duplicate' });
      else bad(res, conflictMsg, 409);
      return false;
    }
    throw e;
  }
}

async function respond(res, id, u, status = 200) {
  const fresh = await populate(Booking.findById(id));
  res.status(status).json({ booking: view(fresh, u, await activeVisits(u)) });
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

function checkDateSlot(date, slot, service, hours) {
  if (!B.isValidDate(date)) return 'Please choose a date.';
  if (!B.slotById(slot)) return 'Please choose a time slot.';
  if (date < B.todayPk()) return 'That day has passed. Please pick a day from today on.';
  if (!B.inWindow(date)) return `Visits can be booked up to ${B.BOOKING_WINDOW_DAYS} days ahead.`;
  if (B.isTooSoon(date, slot)) return 'That time has passed or is too soon. Please pick a later slot.';
  if (B.runsLate(slot, hours)) return `${service?.name ?? 'This visit'} takes about ${hours} hours, so it can’t start at ${B.slotById(slot).startLabel}. Please pick another slot.`;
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

// Resolves who a slot check is for: a booking being rescheduled, one gardener or everyone in a
// city. `serviceId` and `addOns` (comma separated) say how long the new visit takes.
async function slotTarget(req) {
  const u = req.user;
  if (req.query.bookingId) {
    if (!isId(req.query.bookingId)) return { error: 'Booking not found.', status: 404 };
    const b = await populate(Booking.findById(req.query.bookingId));
    if (!b || !sameId(b.customer, u)) return { error: 'Booking not found.', status: 404 };
    if (b.gardener && !isWorking(b.gardener)) return { error: inactiveMsg(b.gardener), status: 409 };
    const gardeners = b.gardener ? [b.gardener] : await cityGardeners(b.city);
    return { gardeners, hours: hoursOf(b), exclude: b._id, current: b };
  }
  const hours = B.visitHours(req.query.serviceId, String(req.query.addOns ?? '').split(','));
  if (req.query.gardenerId) {
    const g = await findGardener(req.query.gardenerId);
    if (!g) return { error: 'That gardener is not available.', status: 404 };
    return { gardeners: [g], hours };
  }
  const city = req.query.city || customerCity(u);
  if (!cityById(city)) return { error: 'Unknown city.' };
  return { gardeners: await cityGardeners(city), hours };
}

// Free and taken time slots for one day.
router.get('/slots', requireRole('customer'), async (req, res) => {
  const { date } = req.query;
  if (!B.isValidDate(date)) return bad(res, 'Please choose a date.');
  if (date < B.todayPk()) return bad(res, 'That day has passed. Please pick a day from today on.');
  if (!B.inWindow(date)) return bad(res, `Visits can be booked up to ${B.BOOKING_WINDOW_DAYS} days ahead.`);
  const t = await slotTarget(req);
  if (t.error) return bad(res, t.error, t.status);
  const busy = await busyKeys(t.gardeners.map((g) => g._id), [date], t.exclude);
  const mine = await customerKeys(req.user._id, [date], t.exclude);
  const slots = slotsFor(date, t, busy, mine);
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
    const slots = slotsFor(date, t, busy, mine);
    const working = t.gardeners.some((g) => B.SLOTS.some((s) => B.canCover(g, date, s.id, t.hours)));
    const passed = slots.some((s) => s.reason === 'past') && slots.every((s) => s.reason === 'past' || s.reason === 'off');
    return { date, weekday: B.weekdayOf(date), free: slots.filter((s) => s.available).length, off: !working, passed, discount: B.DISCOUNT_DAYS.includes(B.weekdayOf(date)) };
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
  // Newest 300 first, then back into date order.
  if (u.role === 'customer') {
    const items = (await populate(Booking.find({ customer: u._id }).sort({ startAt: -1 }).limit(300))).reverse();
    return res.json({ items: items.map((b) => view(b, u)) });
  }
  if (u.role === 'gardener') {
    const mine = (await populate(Booking.find({ gardener: u._id }).sort({ startAt: -1 }).limit(300))).reverse();
    const openRaw = await populate(Booking.find({ gardener: null, status: 'requested', passedBy: { $ne: u._id } }).sort({ startAt: 1 }).limit(100));
    const open = openRaw.filter((b) => B.servesCity(u, b.city));
    const visits = await activeVisits(u);
    return res.json({ items: mine.map((b) => view(b, u, visits)), open: open.map((b) => view(b, u, visits)) });
  }
  if (u.role !== 'admin') return bad(res, 'You do not have access to this area.', 403);

  const search = {};
  const status = req.query.status;
  const byStatus = {};
  if (status === 'open') Object.assign(byStatus, { gardener: null, status: 'requested' });
  else if (status && status !== 'all') {
    if (!Booking.STATUSES.includes(status)) return bad(res, 'Unknown status filter.');
    byStatus.status = status;
  }
  const q = trimStr(req.query.q, 60);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const people = await User.find({ $or: [{ name: rx }, { email: rx }] }, { _id: 1 }).lean();
    const ids = people.map((p) => p._id);
    const services = B.SERVICES.filter((s) => rx.test(s.name)).map((s) => s.id);
    search.$or = [{ ref: rx }, { customer: { $in: ids } }, { gardener: { $in: ids } }, { serviceId: { $in: services } }, { 'address.area': rx }];
  }
  const items = await populate(Booking.find({ ...search, ...byStatus }).sort({ startAt: -1 }).limit(300));
  // `counts` follow the search (for the filter chips); `totals` cover every booking.
  const totals = await statusCounts({});
  const counts = q ? await statusCounts(search) : totals;
  res.json({ items: items.map((b) => view(b, u)), counts, totals, completedValue: totals.completedValue });
});

async function statusCounts(match) {
  const [grouped, open] = await Promise.all([
    Booking.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 }, value: { $sum: '$price.total' } } }]),
    Booking.countDocuments({ ...match, gardener: null, status: 'requested' }),
  ]);
  const counts = { all: 0, open, completedValue: grouped.find((g) => g._id === 'completed')?.value ?? 0 };
  for (const s of Booking.STATUSES) counts[s] = 0;
  for (const g of grouped) {
    counts[g._id] = g.n;
    counts.all += g.n;
  }
  return counts;
}

router.post('/', requireRole('customer'), async (req, res) => {
  const u = req.user;
  const body = req.body || {};
  const service = B.serviceById(body.serviceId);
  if (!service) return bad(res, 'Please choose a service.');
  const sizeErr = checkSize(service, body.size);
  if (sizeErr) return bad(res, sizeErr);
  const { addOns, error } = cleanAddOns(body.addOns);
  if (error) return bad(res, error);
  const hours = B.visitHours(service.id, addOns);
  const timeErr = checkDateSlot(body.date, body.slot, service, hours);
  if (timeErr) return bad(res, timeErr);
  const addr = u.addresses.find((a) => a.id === body.addressId);
  if (!addr) return bad(res, 'Please choose the address for the visit.');
  if (!cityById(addr.city)) return bad(res, 'That address has an unknown city. Please edit it first.');

  if (body.photos !== undefined && !Array.isArray(body.photos)) return bad(res, 'Photos could not be read.');
  const photos = body.photos || [];
  if (photos.length > 4) return bad(res, 'You can add up to 4 photos.');
  if (!photos.every(uploadExists)) return bad(res, 'One of the photos could not be found. Please add it again.');

  let gardener = null;
  if (body.gardenerId) {
    gardener = await findGardener(body.gardenerId);
    if (!gardener) return bad(res, 'That gardener is not available.');
    if (!B.servesCity(gardener, addr.city)) return bad(res, `${gardener.name} does not work in ${cityById(addr.city).name}. Choose another gardener or any available gardener.`);
  }
  const problem = await placeProblem({ customer: u, gardener, city: addr.city, date: body.date, slot: body.slot, hours });
  if (problem) return bad(res, ...problem);

  const { startAt, endAt } = B.slotTimes(body.date, body.slot, hours);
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
  const b = await loadVisible(req, res);
  if (b) res.json({ booking: view(b, req.user, await activeVisits(req.user)) });
});

router.post('/:id/reschedule', requireRole('customer'), async (req, res) => {
  const u = req.user;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (!CHANGEABLE.includes(b.status)) return bad(res, 'Only requested or confirmed visits can be rescheduled.', 409);
  if (!changeable(b)) return bad(res, cutoffMsg('rescheduled'), 409);
  const { date, slot } = req.body || {};
  const service = B.serviceById(b.serviceId);
  const hours = hoursOf(b);
  const timeErr = checkDateSlot(date, slot, service, hours);
  if (timeErr) return bad(res, timeErr);
  if (date === b.date && slot === b.slot) return bad(res, 'Please choose a different time from the current one.');
  if (b.gardener && !isWorking(b.gardener)) return bad(res, inactiveMsg(b.gardener), 409);
  const problem = await placeProblem({ customer: u, gardener: b.gardener, city: b.city, date, slot, hours, exclude: b._id });
  if (problem) return bad(res, ...problem);

  const before = B.whenLabel(b.date, b.slot);
  const oldTotal = b.price.total;
  const { startAt, endAt } = B.slotTimes(date, slot, hours);
  // Gardeners who passed on the old time get to see the new one.
  Object.assign(b, { date, slot, startAt, endAt, passedBy: [], allPassed: false });
  b.price = B.estimate({ service, size: b.size, addOns: b.addOns, city: b.city, date, gardener: b.gardener, agreed: b.price });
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

// Accepting confirms one exact time: the app sends the `date` and `slot` it is showing.
router.post('/:id/accept', requireRole('gardener'), async (req, res) => {
  const u = req.user;
  if (await lostOpenRequest(req, res)) return;
  const b = await loadVisible(req, res);
  if (!b) return;
  if (b.status !== 'requested') return bad(res, 'This request has already been answered.', 409);
  const { date = b.date, slot = b.slot } = req.body || {};
  const visits = await activeVisits(u);
  const moved = (now) => bad(res, `The home owner moved this visit to ${B.whenLabel(now.date, now.slot)}. Please check the new time.`, 409, { code: 'changed', booking: view(now, u, visits) });
  if (date !== b.date || slot !== b.slot) return moved(b);
  const blocked = acceptBlock(b, u, visits);
  if (blocked) return bad(res, blocked, 409);
  // Matches only while the request is unchanged, so the first gardener to accept an open one
  // gets it and nobody confirms a time that has just been moved.
  const open = isOpen(b);
  try {
    const won = await Booking.findOneAndUpdate(
      { _id: b._id, gardener: open ? null : u._id, status: 'requested', date, slot, passedBy: { $ne: u._id } },
      {
        $set: { gardener: u._id, status: 'confirmed', updatedAt: new Date() },
        ...(open && { $addToSet: { claims: { $each: Booking.gardenerClaims(b, u) } } }),
        $push: { history: event(u, 'confirmed', open ? `Accepted by ${u.name}` : '') },
        $inc: { __v: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!won) {
      if (await lostOpenRequest(req, res)) return;
      const now = await loadVisible(req, res);
      if (!now) return;
      return now.status === 'requested' ? moved(now) : bad(res, CHANGED_MSG, 409);
    }
  } catch (e) {
    if (isClash(e)) return bad(res, CONFLICT_MSG, 409);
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
    const { date, slot } = b;
    const after = await Booking.findOneAndUpdate({ _id: b._id, gardener: null, status: 'requested', date, slot }, { $addToSet: { passedBy: u._id } }, { returnDocument: 'after' });
    if (!after) return bad(res, CHANGED_MSG, 409);
    const able = (await cityGardeners(b.city)).filter((g) => B.canCover(g, date, slot, hoursOf(b)));
    if (able.every((g) => after.passedBy.some((id) => sameId(id, g)))) await Booking.updateOne({ _id: b._id, gardener: null, date, slot }, { $set: { allPassed: true } });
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
