const crypto = require('crypto');
const mongoose = require('mongoose');

const { Schema } = mongoose;
const plain = { _id: false, id: false };

const addressSchema = new Schema(
  {
    id: { type: String, default: () => crypto.randomUUID() },
    label: { type: String, default: 'Home' },
    line1: { type: String, default: '' },
    area: { type: String, default: '' },
    city: { type: String, default: 'islamabad' },
    notes: { type: String, default: '' },
    isDefault: { type: Boolean, default: false },
  },
  plain
);

const gardenSchema = new Schema(
  {
    spaceType: String,
    size: String,
    sunlight: String,
    waterAccess: String,
    experience: String,
    hasPets: { type: Boolean, default: false },
    preferredColors: { type: [String], default: [] },
    goals: { type: [String], default: [] },
    city: String,
    updatedAt: Date,
  },
  plain
);

const professionalSchema = new Schema(
  {
    skills: { type: [String], default: [] },
    experienceYears: { type: Number, default: 0 },
    serviceAreas: { type: [String], default: [] },
    availableDays: { type: [String], default: [] },
    hours: { type: String, default: '' },
    bio: { type: String, default: '' },
    rate: { type: Number, default: 0 },
  },
  plain
);

// Never leave the server: credentials, reset codes and session bookkeeping.
const PRIVATE = ['_id', '__v', 'passwordHash', 'googleId', 'tokenVersion', 'resetCodeHash', 'resetCodeExpires', 'resetAttempts'];

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    role: { type: String, enum: ['customer', 'gardener', 'decorator', 'admin'], default: 'customer', index: true },
    city: { type: String, default: 'islamabad' },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    avatarColor: { type: String, default: '#DDE8DA' },
    addresses: { type: [addressSchema], default: [] },
    garden: { type: gardenSchema, default: null },
    professional: { type: professionalSchema, default: null },
    favorites: { type: [String], default: [] },
    passwordHash: { type: String, default: null },
    // No default: the sparse unique index must skip accounts without Google.
    googleId: { type: String, index: { unique: true, sparse: true } },
    tokenVersion: { type: Number, default: 0 },
    resetCodeHash: { type: String, default: null },
    resetCodeExpires: { type: Date, default: null },
    resetAttempts: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    lastLoginAt: { type: Date },
  },
  {
    id: false,
    toJSON: {
      transform(doc, ret) {
        if (ret._id !== undefined) ret.id = String(ret._id);
        for (const k of PRIVATE) delete ret[k];
        return ret;
      },
    },
  }
);

// The public shape the app uses: id first, then the rest. hasPassword is false for
// accounts created with Google, which can set a password without a current one.
userSchema.methods.toPublic = function toPublic() {
  const { id, ...rest } = this.toJSON();
  return { id, ...rest, hasPassword: !!this.passwordHash };
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
