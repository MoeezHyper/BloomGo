// Bouquet & Gift Builder API (mounted at /api/gifts).
// Home owners design and order bouquets; decorators act as florists for their
// service areas; the admin sees every order.
const express = require('express');
const mongoose = require('mongoose');
const { requireAuth, requireRole } = require('../middleware/auth');
const GiftOrder = require('../models/GiftOrder');
const GiftDesign = require('../models/GiftDesign');
const User = require('../models/User');
const { cityById } = require('../data/cities');
const { trimStr } = require('../utils');
const G = require('../services/giftsCatalog');

const router = express.Router();
router.use(requireAuth);

const { STATUSES } = GiftOrder;
const OPEN = ['placed', 'preparing', 'out_for_delivery'];
const FINAL = ['delivered', 'cancelled'];
const NEXT = { placed: 'preparing', preparing: 'out_for_delivery', out_for_delivery: 'delivered' };
const STATUS_LABEL = { placed: 'placed', preparing: 'being prepared', out_for_delivery: 'out for delivery', delivered: 'delivered', cancelled: 'cancelled' };
const MAX_DESIGNS = 30;

const bad = (res, error, status = 400) => res.status(status).json({ error });
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const person = (u) => (u && u._id ? { id: String(u._id), name: u.name, phone: u.phone || '' } : null);

// Pakistani mobile numbers: 03XX XXXXXXX, +92 3XX XXXXXXX, 923XXXXXXXXX.
function normalisePhone(v) {
  const m = String(v || '')
    .replace(/[\s\-().]/g, '')
    .match(/^(?:\+92|0092|92|0)?(3\d{9})$/);
  return m ? `+92 ${m[1].slice(0, 3)} ${m[1].slice(3)}` : null;
}

// Which orders a user may see. null: none (gardeners).
function visibleTo(user) {
  if (user.role === 'admin') return {};
  if (user.role === 'customer') return { customer: user._id };
  if (user.role === 'decorator') {
    const areas = user.professional?.serviceAreas || [];
    return { $or: [{ florist: user._id }, { florist: null, 'address.city': { $in: areas } }] };
  }
  return null;
}

// Not yet out for delivery although its delivery day has passed.
const isOverdue = (o) => ['placed', 'preparing'].includes(o.status) && o.delivery.date < G.todayPK();

function permissions(o, user) {
  const today = G.todayPK();
  const final = FINAL.includes(o.status);
  const overdue = isOverdue(o);
  const isOwner = user.role === 'customer' && String(o.customer?._id ?? o.customer) === String(user._id);
  const editable = isOwner && ['placed', 'preparing'].includes(o.status) && today < o.delivery.date;
  const staff = user.role === 'decorator' || user.role === 'admin';
  const advance = staff ? NEXT[o.status] || null : null;
  let advanceNote = null;
  if (advance === 'out_for_delivery' && today < o.delivery.date) advanceNote = `It can go out for delivery on ${G.dayLabel(o.delivery.date)}.`;
  let lockNote = null;
  if (isOwner && overdue) lockNote = 'This delivery is overdue. Choose a new date, or contact the florist.';
  else if (isOwner && !final && !editable) lockNote = o.status === 'out_for_delivery' ? 'The florist is already on the way.' : 'Changes close the day before delivery.';
  return {
    cancel: (isOwner && o.status === 'placed') || (user.role === 'admin' && !final),
    reschedule: editable || (isOwner && overdue),
    editCard: editable,
    advance,
    advanceNote,
    lockNote,
  };
}

function present(doc, user) {
  const o = doc.toObject();
  const w = G.windowByKey(o.delivery.window);
  return {
    id: String(o._id),
    code: o.code,
    title: o.title,
    template: o.template,
    status: o.status,
    design: o.design,
    addOns: o.addOns,
    card: o.card || null,
    recipient: o.recipient,
    address: { ...o.address, cityName: cityById(o.address.city)?.name ?? o.address.city },
    delivery: { date: o.delivery.date, window: o.delivery.window, label: G.dayLabel(o.delivery.date), windowLabel: w ? `${w.label}, ${w.range}` : o.delivery.window },
    overdue: isOverdue(o),
    surprise: o.surprise,
    price: o.price,
    timeline: o.timeline,
    cancelReason: o.cancelReason || '',
    customer: person(o.customer),
    florist: person(o.florist),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    can: permissions(o, user),
  };
}

const withPeople = (q) => q.populate('customer', 'name phone').populate('florist', 'name phone');

// Loads an order the user may see, or sends 404.
async function loadOrder(req, res) {
  const filter = visibleTo(req.user);
  if (!filter || !mongoose.isValidObjectId(req.params.id)) {
    bad(res, 'Order not found.', 404);
    return null;
  }
  const o = await withPeople(GiftOrder.findOne({ _id: req.params.id, ...filter }));
  if (!o) bad(res, 'Order not found.', 404);
  return o;
}

// Saves a change to an order only if nobody else has changed it since it was read, in one database
// step, so two people acting at the same moment can't both succeed. Sends 409 to the one who was late.
async function applyChange(req, res, o, set, event) {
  const update = { $set: set, $inc: { __v: 1 } };
  if (event) update.$push = { timeline: { status: event, at: new Date(), by: req.user.name } };
  const saved = await withPeople(GiftOrder.findOneAndUpdate({ _id: o._id, status: o.status, __v: o.__v ?? null }, update, { returnDocument: 'after', runValidators: true }));
  if (!saved) return bad(res, 'This order has just changed. Please check it and try again.', 409);
  res.json({ order: present(saved, req.user) });
}

const servedBy = (city) => ({ role: 'decorator', status: 'active', 'professional.serviceAreas': city });

// The active decorator covering the city with the fewest open orders.
async function pickFlorist(city) {
  const florists = await User.find(servedBy(city)).select('_id name');
  if (!florists.length) return null;
  const loads = await GiftOrder.aggregate([
    { $match: { florist: { $in: florists.map((f) => f._id) }, status: { $in: OPEN } } },
    { $group: { _id: '$florist', n: { $sum: 1 } } },
  ]);
  const load = Object.fromEntries(loads.map((l) => [String(l._id), l.n]));
  florists.sort((a, b) => (load[a._id] || 0) - (load[b._id] || 0));
  return florists[0]._id;
}

async function newCode() {
  for (let i = 0; i < 8; i++) {
    const code = `GF-${Math.floor(100000 + Math.random() * 900000)}`;
    if (!(await GiftOrder.exists({ code }))) return code;
  }
  return `GF-${Date.now().toString(36).toUpperCase()}`;
}

function addressProblem(a) {
  if (!a || typeof a !== 'object') return { error: 'Add the delivery address.' };
  const line1 = trimStr(a.line1, 200);
  const area = trimStr(a.area, 100);
  if (line1.length < 3) return { error: 'Add the street address (house and street).' };
  if (line1.length > 160) return { error: 'The street address is too long (160 characters max).' };
  if (area.length < 2) return { error: 'Add the area or sector for delivery.' };
  if (area.length > 80) return { error: 'The area name is too long (80 characters max).' };
  if (!cityById(a.city)) return { error: 'Choose a delivery city from the list.' };
  return { address: { line1, area, city: a.city, notes: trimStr(a.notes, 200) } };
}

function recipientProblem(r) {
  if (!r || typeof r !== 'object') return { error: 'Add the recipient’s name and phone number.' };
  const name = trimStr(r.name, 100);
  if (name.length < 2) return { error: 'Add the recipient’s name.' };
  if (name.length > 60) return { error: 'The recipient’s name is too long (60 characters max).' };
  const phone = normalisePhone(r.phone);
  if (!phone) return { error: 'Enter the recipient’s mobile number, for example 0300 1234567.' };
  return { recipient: { name, phone } };
}

// ---------- Catalog & templates ----------
router.get('/catalog', (_req, res) => res.json(G.catalog()));

router.get('/templates', (req, res) => {
  const { occasion } = req.query;
  if (occasion && !G.OCCASIONS.includes(occasion)) return bad(res, 'Unknown occasion.');
  res.json({ items: occasion ? G.TEMPLATES.filter((t) => t.occasions.includes(occasion)) : G.TEMPLATES });
});

router.get('/templates/:slug', (req, res) => {
  const t = G.templateBySlug(req.params.slug);
  if (!t) return bad(res, 'That bouquet is no longer available.', 404);
  res.json({ template: t });
});

// Live price: { design, city?, addOns?, card? } -> { quote, hasFlorist } (hasFlorist: null without a city).
router.post('/quote', async (req, res) => {
  const { design, error } = G.normaliseDesign(req.body?.design);
  if (error) return bad(res, error);
  const city = req.body?.city;
  if (city !== undefined && city !== null && city !== '' && !cityById(city)) return bad(res, 'Choose a delivery city from the list.');
  const a = G.addOnsProblem(req.body?.addOns, !!req.body?.card);
  if (a.error) return bad(res, a.error);
  const hasFlorist = city ? !!(await User.exists(servedBy(city))) : null;
  res.json({ quote: G.priceDesign(design, { city: city || null, addOns: a.addOns }), hasFlorist });
});

// ---------- Saved designs (home owners) ----------
const presentDesign = (d) => {
  const p = G.priceDesign(d.design);
  return { id: String(d._id), name: d.name, design: d.design, price: p.bouquet, stems: p.stems, createdAt: d.createdAt };
};

router.get('/designs', requireRole('customer'), async (req, res) => {
  const items = await GiftDesign.find({ owner: req.user._id }).sort({ createdAt: -1 });
  res.json({ items: items.map(presentDesign) });
});

router.get('/designs/:id', requireRole('customer'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Design not found.', 404);
  const d = await GiftDesign.findOne({ _id: req.params.id, owner: req.user._id });
  if (!d) return bad(res, 'Design not found.', 404);
  res.json({ design: presentDesign(d) });
});

function designProblem(body) {
  const name = trimStr(body?.name, 100);
  if (name.length < 2) return { error: 'Give your design a name (at least 2 characters).' };
  if (name.length > 40) return { error: 'Design names can be up to 40 characters.' };
  const { design, error } = G.normaliseDesign(body?.design);
  if (error) return { error };
  return { name, design: { ...design, name } };
}

router.post('/designs', requireRole('customer'), async (req, res) => {
  const { name, design, error } = designProblem(req.body);
  if (error) return bad(res, error);
  // Saving the same bouquet under the same name again gives back the one already saved.
  const same = (await GiftDesign.find({ owner: req.user._id, name })).find((x) => G.sameDesign(x.design, design));
  if (same) return res.json({ design: presentDesign(same), existing: true });
  if ((await GiftDesign.countDocuments({ owner: req.user._id })) >= MAX_DESIGNS) {
    return bad(res, `You can keep up to ${MAX_DESIGNS} saved designs. Delete one to save another.`);
  }
  const d = await GiftDesign.create({ owner: req.user._id, name, design });
  res.status(201).json({ design: presentDesign(d) });
});

router.patch('/designs/:id', requireRole('customer'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Design not found.', 404);
  const { name, design, error } = designProblem(req.body);
  if (error) return bad(res, error);
  const d = await GiftDesign.findOneAndUpdate({ _id: req.params.id, owner: req.user._id }, { name, design }, { returnDocument: 'after', runValidators: true });
  if (!d) return bad(res, 'Design not found.', 404);
  res.json({ design: presentDesign(d) });
});

router.delete('/designs/:id', requireRole('customer'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Design not found.', 404);
  const d = await GiftDesign.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!d) return bad(res, 'Design not found.', 404);
  res.json({ ok: true });
});

// ---------- Orders ----------
const orderRoles = requireRole('customer', 'decorator', 'admin');
const WINDOW_ORDER = { morning: 0, afternoon: 1, evening: 2 };
const bySlot = (a, b) => a.delivery.date.localeCompare(b.delivery.date) || WINDOW_ORDER[a.delivery.window] - WINDOW_ORDER[b.delivery.window];

// ?scope=upcoming|past  ?status=placed,preparing  ?city=islamabad  ?q=search
router.get('/orders', orderRoles, async (req, res) => {
  const base = { ...visibleTo(req.user) };
  const and = [];
  const { scope, status, city } = req.query;
  const q = trimStr(req.query.q, 60);
  if (scope && !['upcoming', 'past', 'all'].includes(scope)) return bad(res, 'Unknown list.');
  const statuses = status ? String(status).split(',') : null;
  if (statuses && statuses.some((s) => !STATUSES.includes(s))) return bad(res, 'Unknown order status.');
  if (city) {
    if (!cityById(city)) return bad(res, 'Unknown city.');
    and.push({ 'address.city': city });
  }
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    const or = [{ code: re }, { 'recipient.name': re }];
    if (req.user.role !== 'customer') {
      const people = await User.find({ name: re }).select('_id').limit(50);
      if (people.length) or.push({ customer: { $in: people.map((p) => p._id) } });
    }
    and.push({ $or: or });
  }
  const filter = and.length ? { $and: [base, ...and] } : base;

  const grouped = await GiftOrder.aggregate([{ $match: filter }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const g of grouped) counts[g._id] = g.n;
  counts.all = grouped.reduce((n, g) => n + g.n, 0);

  let wanted = statuses;
  if (scope === 'upcoming') wanted = (wanted || OPEN).filter((s) => OPEN.includes(s));
  if (scope === 'past') wanted = (wanted || FINAL).filter((s) => FINAL.includes(s));
  // Past orders and the admin's full list read newest first; work queues soonest first.
  const newestFirst = scope === 'past' || (!scope && req.user.role === 'admin');
  const dir = newestFirst ? -1 : 1;
  const list = await withPeople(
    GiftOrder.find(wanted ? { $and: [filter, { status: { $in: wanted } }] } : filter)
      .sort({ 'delivery.date': dir, createdAt: dir })
      .limit(300)
  );
  list.sort(newestFirst ? (a, b) => bySlot(b, a) : bySlot);
  res.json({ items: list.map((o) => present(o, req.user)), counts });
});

router.get('/orders/:id', orderRoles, async (req, res) => {
  const o = await loadOrder(req, res);
  if (o) res.json({ order: present(o, req.user) });
});

router.post('/orders', requireRole('customer'), async (req, res) => {
  const body = req.body || {};
  // The app sends the same requestKey when it retries, and gets the order it already placed.
  if (body.requestKey !== undefined && !/^[\w-]{8,80}$/.test(body.requestKey)) return bad(res, 'The order could not be read. Please try again.');
  const requestKey = body.requestKey ? `${req.user._id}:${body.requestKey}` : undefined;
  const placedBefore = async () => {
    const first = requestKey && (await withPeople(GiftOrder.findOne({ requestKey })));
    if (first) res.json({ order: present(first, req.user), repeated: true });
    return !!first;
  };
  if (await placedBefore()) return;

  const d = G.normaliseDesign(body.design);
  if (d.error) return bad(res, d.error);
  const c = G.normaliseCard(body.card);
  if (c.error) return bad(res, c.error);
  const a = G.addOnsProblem(body.addOns, !!c.card);
  if (a.error) return bad(res, a.error);
  const r = recipientProblem(body.recipient);
  if (r.error) return bad(res, r.error);
  const ad = addressProblem(body.address);
  if (ad.error) return bad(res, ad.error);
  const when = G.deliveryProblem(body.delivery);
  if (when) return bad(res, when);
  if (body.surprise !== undefined && typeof body.surprise !== 'boolean') return bad(res, 'The surprise option could not be read.');

  // A template stays linked (and named, unless renamed) only when ordered exactly as designed.
  let template = null;
  let title = d.design.name || 'Custom bouquet';
  if (body.template) {
    const t = G.templateBySlug(body.template);
    if (!t) return bad(res, 'That ready-made bouquet is no longer available.');
    if (G.sameDesign(t.design, d.design)) {
      template = t.slug;
      title = d.design.name || t.name;
    }
  }
  d.design.name = title;

  const price = G.priceDesign(d.design, { city: ad.address.city, addOns: a.addOns });
  const florist = await pickFlorist(ad.address.city);
  const doc = {
    code: await newCode(),
    requestKey,
    customer: req.user._id,
    florist,
    template,
    title,
    design: d.design,
    addOns: a.addOns,
    card: c.card,
    recipient: r.recipient,
    address: ad.address,
    delivery: { date: body.delivery.date, window: body.delivery.window },
    surprise: !!body.surprise,
    price,
    status: 'placed',
    timeline: [{ status: 'placed', at: new Date(), by: req.user.name }],
  };
  let o;
  try {
    o = await GiftOrder.create(doc);
  } catch (e) {
    // Two copies of the same request arrived together: the other one was saved first.
    if (e?.code === 11000 && e.keyPattern?.requestKey && (await placedBefore())) return;
    throw e;
  }
  await o.populate([
    { path: 'customer', select: 'name phone' },
    { path: 'florist', select: 'name phone' },
  ]);
  res.status(201).json({ order: present(o, req.user) });
});

// Home owner: move the delivery date/window (until the day before delivery).
router.patch('/orders/:id/schedule', requireRole('customer'), async (req, res) => {
  const o = await loadOrder(req, res);
  if (!o) return;
  if (!permissions(o, req.user).reschedule) {
    return bad(res, FINAL.includes(o.status) ? `This order is ${STATUS_LABEL[o.status]}.` : 'Delivery can only be changed until the day before it is due.');
  }
  const when = G.deliveryProblem(req.body);
  if (when) return bad(res, when);
  if (req.body.date === o.delivery.date && req.body.window === o.delivery.window) return bad(res, 'That is already the delivery slot.');
  await applyChange(req, res, o, { delivery: { date: req.body.date, window: req.body.window } });
});

// Home owner: add, edit or remove the greeting card (until the day before delivery).
router.patch('/orders/:id/card', requireRole('customer'), async (req, res) => {
  const o = await loadOrder(req, res);
  if (!o) return;
  if (!permissions(o, req.user).editCard) {
    return bad(res, FINAL.includes(o.status) ? `This order is ${STATUS_LABEL[o.status]}.` : 'The card can only be changed until the day before delivery.');
  }
  const c = G.normaliseCard(req.body?.card);
  if (c.error) return bad(res, c.error);
  if (!c.card && o.addOns.includes('premium-card')) return bad(res, 'This order includes a premium card, so it needs a message.');
  await applyChange(req, res, o, { card: c.card });
});

// Home owner (before preparation starts) or admin (any open order).
router.post('/orders/:id/cancel', requireRole('customer', 'admin'), async (req, res) => {
  const o = await loadOrder(req, res);
  if (!o) return;
  if (FINAL.includes(o.status)) return bad(res, `This order is already ${STATUS_LABEL[o.status]}.`);
  if (!permissions(o, req.user).cancel) return bad(res, 'The florist has started preparing this order, so it can no longer be cancelled.');
  await applyChange(req, res, o, { status: 'cancelled', cancelReason: trimStr(req.body?.reason, 200) }, 'cancelled');
});

// Florist (decorator) or admin: move the order one step forward.
router.post('/orders/:id/status', requireRole('decorator', 'admin'), async (req, res) => {
  const o = await loadOrder(req, res);
  if (!o) return;
  const next = req.body?.status;
  if (!STATUSES.includes(next)) return bad(res, 'Choose a valid status.');
  if (FINAL.includes(o.status)) return bad(res, `This order is already ${STATUS_LABEL[o.status]}.`);
  if (next !== NEXT[o.status]) return bad(res, `An order that is ${STATUS_LABEL[o.status]} can only move to “${STATUS_LABEL[NEXT[o.status]]}”.`);
  if (next === 'out_for_delivery' && G.todayPK() < o.delivery.date) {
    return bad(res, `This order is due on ${G.dayLabel(o.delivery.date)}. It can go out for delivery on that day.`);
  }
  const set = { status: next };
  if (!o.florist && req.user.role === 'decorator') set.florist = req.user._id;
  await applyChange(req, res, o, set, next);
});

module.exports = router;
