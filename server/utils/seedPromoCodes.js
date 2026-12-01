const PromoCode = require('../models/PromoCode');

const DEFAULT_PROMO_CODES = [
  {
    code: 'GTA',
    rewardTitle: 'Leonida VIP Nightlife Pass',
    rewardDescription:
      'Unlocks the secret Leonida Sunset / Vice Mode theme across every surface of KARDEX plus the interactive Vice City Pager & Wanted Level HUD.',
    themeUnlock: 'vice-mode',
    perks: [
      'Leonida Sunset Theme (App-Wide)',
      'Vice City Pager & Wanted Level Widget',
      'Leonida VIP Nightlife Pass Credential',
    ],
    active: true,
  },
];

/**
 * Idempotently ensure default promo/cheat codes exist in MongoDB.
 */
async function ensureDefaultPromoCodes(PromoCodeModel = PromoCode) {
  let count = 0;
  for (const entry of DEFAULT_PROMO_CODES) {
    await PromoCodeModel.findOneAndUpdate(
      { code: entry.code },
      { $setOnInsert: entry },
      { upsert: true, returnDocument: 'after' },
    );
    count += 1;
  }
  return count;
}

module.exports = {
  DEFAULT_PROMO_CODES,
  ensureDefaultPromoCodes,
};
