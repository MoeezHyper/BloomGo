// A home owner's saved ("favourite") bouquet design.
const mongoose = require('mongoose');
const { designSchema } = require('./GiftOrder');

const { Schema } = mongoose;

const giftDesignSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    design: { type: designSchema, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.models.GiftDesign || mongoose.model('GiftDesign', giftDesignSchema);
