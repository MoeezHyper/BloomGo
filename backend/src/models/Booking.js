const mongoose = require('mongoose');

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
    history: { type: [eventSchema], default: [] },
    // `${gardener}|${date}|${slot}` while the booking is active and assigned; the unique
    // sparse index stops two active bookings taking the same gardener's slot.
    slotKey: { type: String },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  // Every save checks the version, so racing changes fail instead of overwriting each other.
  { id: false, optimisticConcurrency: true }
);

bookingSchema.index({ slotKey: 1 }, { unique: true, sparse: true });

bookingSchema.methods.syncSlotKey = function syncSlotKey() {
  const gardenerId = this.gardener?._id ?? this.gardener; // may be populated
  this.slotKey = gardenerId && ACTIVE.includes(this.status) ? `${gardenerId}|${this.date}|${this.slot}` : undefined;
};

bookingSchema.pre('save', function () {
  this.syncSlotKey();
  this.updatedAt = new Date();
});

const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
Booking.STATUSES = STATUSES;
Booking.ACTIVE = ACTIVE;

module.exports = Booking;
