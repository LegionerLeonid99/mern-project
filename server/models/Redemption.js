const mongoose = require('mongoose');

const redemptionSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      default: null,
      index: true,
    },
    ip: {
      type: String,
      default: '',
    },
    rewardTitle: {
      type: String,
      required: true,
      trim: true,
    },
    themeUnlock: {
      type: String,
      required: true,
      trim: true,
    },
    perks: {
      type: [String],
      default: [],
    },
    redeemedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true, collection: 'redemptions' },
);

redemptionSchema.index({ sessionId: 1, code: 1 }, { unique: true });

module.exports =
  mongoose.models.Redemption || mongoose.model('Redemption', redemptionSchema);
