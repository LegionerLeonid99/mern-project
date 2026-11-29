const express = require('express');
const mongoose = require('mongoose');
const PromoCode = require('../models/PromoCode');
const Redemption = require('../models/Redemption');
const UserState = require('../models/UserState');

/**
 * Creates the Express router for promo/cheat code redemption and unlock status.
 */
function createCodeRouter({
  PromoCodeModel = PromoCode,
  RedemptionModel = Redemption,
  UserStateModel = UserState,
  isReady,
} = {}) {
  const router = express.Router();
  const checkReady =
    typeof isReady === 'function'
      ? isReady
      : () => mongoose.connection.readyState === 1;

  function requireReady(req, res, next) {
    if (!checkReady()) {
      return res.status(503).json({
        ok: false,
        success: false,
        error: 'Database is unavailable.',
      });
    }
    return next();
  }

  router.use(requireReady);

  router.post('/redeem', async (req, res, next) => {
    try {
      const rawCode = req.body?.code;
      const rawSessionId = req.body?.sessionId || req.header('x-browser-id');

      if (
        typeof rawCode !== 'string' ||
        typeof rawSessionId !== 'string' ||
        !rawCode.trim() ||
        !rawSessionId.trim() ||
        rawCode.trim().length > 64 ||
        rawSessionId.trim().length > 128
      ) {
        return res.status(400).json({
          ok: false,
          success: false,
          error: 'Code and sessionId are required.',
        });
      }

      const code = rawCode.trim().toUpperCase();
      const sessionId = rawSessionId.trim();

      const promo = await PromoCodeModel.findOne({ code, active: true }).lean();
      if (!promo) {
        return res.status(404).json({
          ok: false,
          success: false,
          error: 'INVALID CHEAT CODE',
        });
      }

      let existing = await RedemptionModel.findOne({
        sessionId,
        code: promo.code,
      }).lean();

      const userId = req.user?._id ? String(req.user._id) : null;
      const redeemedAt = existing?.redeemedAt || new Date();

      if (!existing) {
        try {
          await RedemptionModel.create({
            code: promo.code,
            sessionId,
            userId,
            ip: req.ip || '',
            rewardTitle: promo.rewardTitle,
            themeUnlock: promo.themeUnlock,
            perks: Array.isArray(promo.perks) ? promo.perks : [],
            redeemedAt,
          });
        } catch (err) {
          if (err && err.code === 11000) {
            existing = await RedemptionModel.findOne({
              sessionId,
              code: promo.code,
            }).lean();
          } else {
            throw err;
          }
        }
      }

      const perksList = Array.isArray(promo.perks) ? promo.perks : [];
      const rewardPayload = {
        code: promo.code,
        rewardTitle: promo.rewardTitle,
        rewardDescription: promo.rewardDescription || '',
        themeUnlock: promo.themeUnlock,
        perks: perksList,
        redeemedAt: existing?.redeemedAt || redeemedAt,
      };

      let state = await UserStateModel.findOne({ sessionId });
      if (!state) {
        state = await UserStateModel.create({
          sessionId,
          userId,
          unlockedThemes: [promo.themeUnlock],
          activeTheme: promo.themeUnlock,
          unlockedPerks: [...perksList],
          rewards: [rewardPayload],
          lastRedeemedAt: rewardPayload.redeemedAt,
        });
      } else {
        const themes = new Set(
          Array.isArray(state.unlockedThemes) ? state.unlockedThemes : [],
        );
        themes.add(promo.themeUnlock);

        const perks = new Set(
          Array.isArray(state.unlockedPerks) ? state.unlockedPerks : [],
        );
        for (const perk of perksList) {
          perks.add(perk);
        }

        const existingRewards = Array.isArray(state.rewards)
          ? state.rewards
          : [];
        const hasReward = existingRewards.some((r) => r.code === promo.code);
        const nextRewards = hasReward
          ? existingRewards
          : [...existingRewards, rewardPayload];

        state.unlockedThemes = Array.from(themes);
        state.unlockedPerks = Array.from(perks);
        state.activeTheme = promo.themeUnlock;
        if (userId && !state.userId) {
          state.userId = userId;
        }
        state.rewards = nextRewards;
        state.lastRedeemedAt = rewardPayload.redeemedAt;

        if (typeof state.save === 'function') {
          await state.save();
        }
      }

      return res.status(200).json({
        ok: true,
        success: true,
        alreadyRedeemed: Boolean(existing),
        theme: promo.themeUnlock,
        unlockedThemes: Array.isArray(state.unlockedThemes)
          ? state.unlockedThemes
          : [promo.themeUnlock],
        reward: rewardPayload,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/status/:sessionId', async (req, res, next) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      if (!sessionId || sessionId.length > 128) {
        return res.status(400).json({
          ok: false,
          error: 'Valid sessionId is required.',
        });
      }

      const authUserId = req.user?._id ? String(req.user._id) : null;
      let state = null;
      if (authUserId) {
        state = await UserStateModel.findOne({ userId: authUserId }).lean();
        if (!state) {
          const bySession = await UserStateModel.findOne({ sessionId }).lean();
          if (bySession && (!bySession.userId || String(bySession.userId) === authUserId)) {
            state = bySession;
          }
        }
      } else {
        const bySession = await UserStateModel.findOne({ sessionId }).lean();
        if (bySession && !bySession.userId) {
          state = bySession;
        }
      }

      const unlockedThemes = Array.isArray(state?.unlockedThemes)
        ? state.unlockedThemes
        : [];
      const viceModeUnlocked = unlockedThemes.includes('vice-mode');

      return res.status(200).json({
        ok: true,
        unlocked: viceModeUnlocked,
        viceModeUnlocked,
        unlockedThemes,
        activeTheme: state?.activeTheme || null,
        unlockedPerks: Array.isArray(state?.unlockedPerks)
          ? state.unlockedPerks
          : [],
        rewards: Array.isArray(state?.rewards) ? state.rewards : [],
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createCodeRouter;
