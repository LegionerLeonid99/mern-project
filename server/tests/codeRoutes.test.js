const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createCodeRouter = require('../routes/codeRoutes');

function makePromoCodeModel(docs) {
  return {
    findOne: (query) => ({
      lean: async () =>
        docs.find(
          (doc) =>
            doc.code === query.code &&
            (query.active === undefined || doc.active === query.active),
        ) || null,
    }),
  };
}

function makeRedemptionModel(store) {
  return {
    findOne: (query) => ({
      lean: async () =>
        store.find(
          (doc) =>
            doc.sessionId === query.sessionId && doc.code === query.code,
        ) || null,
    }),
    create: async (doc) => {
      const dup = store.find(
        (item) =>
          item.sessionId === doc.sessionId && item.code === doc.code,
      );
      if (dup) {
        const err = new Error('Duplicate key');
        err.code = 11000;
        throw err;
      }
      const created = { ...doc };
      store.push(created);
      return created;
    },
  };
}

function makeUserStateModel(store) {
  function attachSave(doc) {
    if (!doc) return null;
    doc.save = async () => doc;
    return doc;
  }
  return {
    findOne: (query) => {
      const match = () => {
        if (query.sessionId) {
          return store.find((item) => item.sessionId === query.sessionId) || null;
        }
        if (query.userId) {
          return store.find((item) => item.userId === query.userId) || null;
        }
        return null;
      };
      const promise = Promise.resolve().then(() => attachSave(match()));
      promise.lean = async () => match();
      return promise;
    },
    create: async (doc) => {
      const created = { ...doc };
      store.push(created);
      return attachSave(created);
    },
  };
}

async function startServer(router) {
  const app = express();
  app.use(express.json());
  app.use('/api/codes', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
  };
}

const SAMPLE_PROMO = {
  code: 'GTA',
  rewardTitle: 'Leonida VIP Nightlife Pass',
  rewardDescription: 'Unlocks Vice Mode.',
  themeUnlock: 'vice-mode',
  perks: ['Leonida Sunset Theme (App-Wide)', 'Vice City Pager'],
  active: true,
};

test('redeem: valid code (case-insensitive) unlocks vice-mode and logs once without duplicates', async () => {
  const redemptions = [];
  const states = [];
  const router = createCodeRouter({
    PromoCodeModel: makePromoCodeModel([SAMPLE_PROMO]),
    RedemptionModel: makeRedemptionModel(redemptions),
    UserStateModel: makeUserStateModel(states),
    isReady: () => true,
  });

  const { server, baseUrl } = await startServer(router);
  try {
    const firstRes = await fetch(`${baseUrl}/api/codes/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '  gta ', sessionId: 'browser-1' }),
    });
    assert.equal(firstRes.status, 200);
    const firstJson = await firstRes.json();
    assert.equal(firstJson.ok, true);
    assert.equal(firstJson.success, true);
    assert.equal(firstJson.alreadyRedeemed, false);
    assert.equal(firstJson.theme, 'vice-mode');
    assert.equal(firstJson.reward.rewardTitle, 'Leonida VIP Nightlife Pass');
    assert.equal(redemptions.length, 1);

    const secondRes = await fetch(`${baseUrl}/api/codes/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'GTA', sessionId: 'browser-1' }),
    });
    assert.equal(secondRes.status, 200);
    const secondJson = await secondRes.json();
    assert.equal(secondJson.ok, true);
    assert.equal(secondJson.alreadyRedeemed, true);
    assert.equal(redemptions.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('redeem: invalid code returns 404 INVALID CHEAT CODE', async () => {
  const router = createCodeRouter({
    PromoCodeModel: makePromoCodeModel([SAMPLE_PROMO]),
    RedemptionModel: makeRedemptionModel([]),
    UserStateModel: makeUserStateModel([]),
    isReady: () => true,
  });

  const { server, baseUrl } = await startServer(router);
  try {
    const res = await fetch(`${baseUrl}/api/codes/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'HESOYAM', sessionId: 'browser-1' }),
    });
    assert.equal(res.status, 404);
    const json = await res.json();
    assert.equal(json.ok, false);
    assert.equal(json.success, false);
    assert.equal(json.error, 'INVALID CHEAT CODE');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('redeem: missing code or sessionId returns 400', async () => {
  const router = createCodeRouter({
    PromoCodeModel: makePromoCodeModel([SAMPLE_PROMO]),
    RedemptionModel: makeRedemptionModel([]),
    UserStateModel: makeUserStateModel([]),
    isReady: () => true,
  });

  const { server, baseUrl } = await startServer(router);
  try {
    const res = await fetch(`${baseUrl}/api/codes/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '', sessionId: 'browser-1' }),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.ok, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('status: reflects unlocked false before redemption and true after', async () => {
  const redemptions = [];
  const states = [];
  const router = createCodeRouter({
    PromoCodeModel: makePromoCodeModel([SAMPLE_PROMO]),
    RedemptionModel: makeRedemptionModel(redemptions),
    UserStateModel: makeUserStateModel(states),
    isReady: () => true,
  });

  const { server, baseUrl } = await startServer(router);
  try {
    const before = await fetch(`${baseUrl}/api/codes/status/browser-2`);
    assert.equal(before.status, 200);
    const beforeJson = await before.json();
    assert.equal(beforeJson.viceModeUnlocked, false);
    assert.equal(beforeJson.unlocked, false);

    await fetch(`${baseUrl}/api/codes/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'gta', sessionId: 'browser-2' }),
    });

    const after = await fetch(`${baseUrl}/api/codes/status/browser-2`);
    assert.equal(after.status, 200);
    const afterJson = await after.json();
    assert.equal(afterJson.viceModeUnlocked, true);
    assert.equal(afterJson.unlocked, true);
    assert.equal(afterJson.rewards.length, 1);
    assert.equal(afterJson.rewards[0].code, 'GTA');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('returns 503 when database is unavailable', async () => {
  const router = createCodeRouter({
    PromoCodeModel: makePromoCodeModel([]),
    RedemptionModel: makeRedemptionModel([]),
    UserStateModel: makeUserStateModel([]),
    isReady: () => false,
  });

  const { server, baseUrl } = await startServer(router);
  try {
    const res = await fetch(`${baseUrl}/api/codes/status/browser-1`);
    assert.equal(res.status, 503);
    const json = await res.json();
    assert.equal(json.ok, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
