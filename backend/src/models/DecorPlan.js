const mongoose = require('mongoose');

const { Schema } = mongoose;

const elementSchema = new Schema(
  {
    key: { type: String, required: true },
    option: { type: String, required: true },
    qty: { type: Number, required: true },
  },
  { _id: false, id: false }
);

// A home owner's saved ceremony decor plan. `theme` and `estimate` are snapshots
// computed by the server when the plan is saved.
const decorPlanSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    eventType: { type: String, required: true, index: true },
    date: { type: Date, required: true },
    city: { type: String, default: 'islamabad' },
    venueType: { type: String, required: true },
    venueName: { type: String, default: '' },
    guests: { type: Number, required: true },
    area: { type: Number, required: true },
    budget: { type: Number, required: true },
    themeId: { type: String, required: true },
    theme: { type: Schema.Types.Mixed, default: null },
    elements: { type: [elementSchema], default: [] },
    estimate: { type: Schema.Types.Mixed, default: null },
    notes: { type: String, default: '' },
    photos: { type: [String], default: [] },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

module.exports = mongoose.models.DecorPlan || mongoose.model('DecorPlan', decorPlanSchema);
