const mongoose = require('mongoose');

const rewardRecordSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    rewardTitle: { type: String, required: true, trim: true },
    rewardDescription: { type: String, default: '', trim: true },
    themeUnlock: { type: String, required: true, trim: true },
    perks: { type: [String], default: [] },
    redeemedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userStateSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      default: null,
      index: true,
    },
    unlockedThemes: {
      type: [String],
      default: [],
    },
    activeTheme: {
      type: String,
      default: null,
    },
    unlockedPerks: {
      type: [String],
      default: [],
    },
    rewards: {
      type: [rewardRecordSchema],
      default: [],
    },
    lastRedeemedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true, collection: 'user_states' },
);

module.exports =
  mongoose.models.UserState || mongoose.model('UserState', userStateSchema);
