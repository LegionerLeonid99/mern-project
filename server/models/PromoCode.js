const mongoose = require('mongoose');

const promoCodeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    rewardTitle: {
      type: String,
      required: true,
      trim: true,
    },
    rewardDescription: {
      type: String,
      default: '',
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
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true, collection: 'promo_codes' },
);

module.exports =
  mongoose.models.PromoCode || mongoose.model('PromoCode', promoCodeSchema);
