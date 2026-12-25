const mongoose = require('mongoose');

const { Schema } = mongoose;

const STATUSES = ['pending', 'accepted', 'declined', 'cancelled', 'completed'];

// A plan sent to a decorator. pending -> accepted (with a quote) | declined;
// pending/accepted -> cancelled by the home owner; accepted -> completed.
const decorRequestSchema = new Schema(
  {
    plan: { type: Schema.Types.ObjectId, ref: 'DecorPlan', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    decorator: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    message: { type: String, default: '' },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    quote: {
      type: new Schema({ amount: Number, note: { type: String, default: '' } }, { _id: false, id: false }),
      default: null,
    },
    declineReason: { type: String, default: '' },
    // When the home owner edited the plan while this request was waiting for a reply.
    planChangedAt: { type: Date, default: null },
    // The plan's updatedAt when the decorator last opened the request.
    planSeen: { type: Date, default: null },

    respondedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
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

// At most one open (pending or accepted) request per plan.
decorRequestSchema.index({ plan: 1 }, { unique: true, name: 'one_open_request_per_plan', partialFilterExpression: { status: { $in: ['pending', 'accepted'] } } });

decorRequestSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.models.DecorRequest || mongoose.model('DecorRequest', decorRequestSchema);
