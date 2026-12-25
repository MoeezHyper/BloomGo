const mongoose = require('mongoose');

const { Schema } = mongoose;
const plain = { _id: false, id: false };

const STATUSES = ['placed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];

const lineSchema = new Schema({ flower: String, name: String, color: String, count: Number }, plain);

// Shared with GiftDesign: the bouquet itself.
const designSchema = new Schema(
  {
    name: { type: String, default: '' },
    lines: { type: [lineSchema], default: [] },
    greenery: { type: [String], default: [] },
    wrapping: String,
    ribbon: String,
    size: String,
  },
  plain
);

const priceSchema = new Schema(
  {
    items: { type: [new Schema({ group: String, key: String, label: String, detail: String, amount: Number }, plain)], default: [] },
    stems: Number,
    bouquet: Number,
    addOns: Number,
    deliveryFee: Number,
    total: Number,
    city: String,
  },
  plain
);

const giftOrderSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    florist: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    template: { type: String, default: null },
    title: { type: String, default: 'Custom bouquet' },
    design: { type: designSchema, required: true },
    addOns: { type: [String], default: [] },
    card: { type: new Schema({ style: String, to: String, message: String, from: String }, plain), default: null },
    recipient: { type: new Schema({ name: String, phone: String }, plain), required: true },
    address: { type: new Schema({ line1: String, area: String, city: String, notes: String }, plain), required: true },
    delivery: { type: new Schema({ date: String, window: String }, plain), required: true },
    surprise: { type: Boolean, default: false },
    price: { type: priceSchema, required: true },
    status: { type: String, enum: STATUSES, default: 'placed', index: true },
    timeline: { type: [new Schema({ status: String, at: Date, by: String }, plain)], default: [] },
    cancelReason: { type: String, default: '' },
    // "<customer id>:<key made by the app at checkout>", so a retried order is saved only once.
    requestKey: { type: String },
  },
  { timestamps: true }
);

giftOrderSchema.index({ 'address.city': 1, status: 1 });
giftOrderSchema.index({ requestKey: 1 }, { unique: true, sparse: true });

const GiftOrder = mongoose.models.GiftOrder || mongoose.model('GiftOrder', giftOrderSchema);
module.exports = GiftOrder;
module.exports.STATUSES = STATUSES;
module.exports.designSchema = designSchema;
