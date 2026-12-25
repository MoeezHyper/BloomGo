const mongoose = require('mongoose');
const B = require('../services/bookings');

const { Schema } = mongoose;
const plain = { _id: false, id: false };

const STATUSES = ['requested', 'confirmed', 'in_progress', 'completed', 'cancelled', 'declined'];
const ACTIVE = ['requested', 'confirmed', 'in_progress'];

const addressSchema = new Schema(
  {
    label: { type: String, default: 'Home' },
    line1: { type: String, default: '' },
    area: { type: String, default: '' },
    city: { type: String, default: 'islamabad' },
    notes: { type: String, default: '' },
  },
  plain
);

const priceLineSchema = new Schema({ key: String, label: String, detail: String, amount: Number }, plain);

const eventSchema = new Schema(
  {
    type: { type: String, required: true }, // created, confirmed, declined, rescheduled, in_progress, completed, cancelled, passed
    at: { type: Date, default: Date.now },
    byRole: { type: String, default: 'system' },
    byName: { type: String, default: '' },
    note: { type: String, default: '' },
  },
  plain
);

const bookingSchema = new Schema(
  {
    ref: { type: String, required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // null until a gardener accepts an "any available gardener" request.
    gardener: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    serviceId: { type: String, required: true },
    date: { type: String, required: true }, // YYYY-MM-DD, Pakistan time
    slot: { type: String, required: true },
    startAt: { type: Date, required: true, index: true },
    endAt: { type: Date, required: true },
    city: { type: String, required: true, index: true },
    address: { type: addressSchema, required: true },
    size: { type: String, enum: ['small', 'medium', 'large'], required: true },
    addOns: { type: [String], default: [] },
    notes: { type: String, default: '' },
    photos: { type: [String], default: [] },
    price: {
      lines: { type: [priceLineSchema], default: [] },
      subtotal: Number,
      visitFee: Number,
      discount: Number,
      total: Number,
      currency: { type: String, default: 'PKR' },
    },
    status: { type: String, enum: STATUSES, default: 'requested', index: true },
    cancelReason: { type: String, default: '' },
    declineReason: { type: String, default: '' },
    // Sent to "any available gardener" (stays true after someone accepts).
    wasOpen: { type: Boolean, default: false },
    // Gardeners who passed on an open request; it stays open for everyone else.
    passedBy: { type: [Schema.Types.ObjectId], default: [] },
    // Every gardener who could take an open request has passed on it.
    allPassed: { type: Boolean, default: false },
    history: { type: [eventSchema], default: [] },
    // While the booking is active: one `c:${customer}|${date}|${slot}` and (once assigned) one
    // `g:${gardener}|${date}|${slot}` for every slot the visit runs into. The unique index stops
    // overlapping visits for the same person, even when two requests arrive together.
    claims: { type: [String], default: undefined },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  // Every save checks the version, so racing changes fail instead of overwriting each other.
  { id: false, optimisticConcurrency: true }
);

bookingSchema.index({ claims: 1 }, { unique: true, sparse: true });

const claimsFor = (who, id, b) => B.slotsCovered(b.slot, B.visitHours(b.serviceId, b.addOns)).map((s) => `${who}:${id}|${b.date}|${s}`);
const customerClaims = (b) => claimsFor('c', b.customer?._id ?? b.customer, b); // may be populated
const gardenerClaims = (b, gardener = b.gardener) => (gardener ? claimsFor('g', gardener._id ?? gardener, b) : []);

bookingSchema.pre('save', function () {
  if (!ACTIVE.includes(this.status)) this.claims = undefined;
  else if (this.isNew || ['date', 'slot', 'gardener'].some((p) => this.isModified(p))) this.claims = [...customerClaims(this), ...gardenerClaims(this)];
  this.updatedAt = new Date();
});

const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
Booking.STATUSES = STATUSES;
Booking.ACTIVE = ACTIVE;
Booking.gardenerClaims = gardenerClaims;

// Adds claims to active bookings saved before they existed. Bookings that already overlap keep
// none; the availability checks read the bookings themselves, so those still count.
Booking.addMissingClaims = async () => {
  await Booking.init(); // the unique index must be ready first
  for (const b of await Booking.find({ status: { $in: ACTIVE }, claims: { $exists: false } }).lean()) {
    try {
      await Booking.updateOne({ _id: b._id }, { $set: { claims: [...customerClaims(b), ...gardenerClaims(b)] } });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
};

module.exports = Booking;
