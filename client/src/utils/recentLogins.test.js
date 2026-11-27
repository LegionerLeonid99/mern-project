import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RECENT_LOGINS,
  RECENT_LOGINS_KEY,
  mergeClientRecentUsers,
  readRecentLogins,
  recordRecentLogin,
  removeRecentLoginByEmail,
} from './recentLogins.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('recordRecentLogin stores non-token user entries newest-first, deduplicates, and caps', () => {
  const storage = createMemoryStorage();
  for (let i = 1; i <= MAX_RECENT_LOGINS + 2; i += 1) {
    recordRecentLogin(
      {
        id: `id-${i}`,
        name: `User ${i}`,
        email: `User${i}@Cardiff.ac.uk`,
        lastLoginAt: `2026-11-24T10:0${i}:00.000Z`,
        token: 'secret-jwt-should-never-be-stored',
      },
      storage
    );
  }

  // Re-recording an earlier user moves them to the top without duplicating.
  recordRecentLogin(
    {
      id: 'id-5',
      name: 'User 5 Updated',
      email: 'user5@cardiff.ac.uk',
      lastLoginAt: '2026-11-24T12:00:00.000Z',
    },
    storage
  );

  const list = readRecentLogins(storage);
  assert.equal(list.length, MAX_RECENT_LOGINS);
  assert.equal(list[0].email, 'user5@cardiff.ac.uk');
  assert.equal(list[0].name, 'User 5 Updated');
  assert.equal(list[1].email, 'user7@cardiff.ac.uk');
  assert.equal(list.filter((u) => u.email === 'user5@cardiff.ac.uk').length, 1);

  const raw = JSON.parse(storage.getItem(RECENT_LOGINS_KEY));
  for (const item of raw) {
    assert.equal(item.token, undefined);
  }
});

test('removeRecentLoginByEmail removes entry and clears key when empty', () => {
  const storage = createMemoryStorage();
  recordRecentLogin({ id: '1', name: 'Alice', email: 'alice@example.com' }, storage);
  recordRecentLogin({ id: '2', name: 'Bob', email: 'bob@example.com' }, storage);

  removeRecentLoginByEmail('  ALICE@example.com ', storage);
  assert.deepEqual(
    readRecentLogins(storage).map((u) => u.email),
    ['bob@example.com']
  );

  removeRecentLoginByEmail('bob@example.com', storage);
  assert.deepEqual(readRecentLogins(storage), []);
  assert.equal(storage.getItem(RECENT_LOGINS_KEY), null);
});

test('mergeClientRecentUsers deduplicates against savedAccounts and omits tokens', () => {
  const recent = [
    { id: '1', name: 'Alice', email: 'alice@example.com', lastLoginAt: '2026-11-24T10:00:00.000Z' },
  ];
  const saved = [
    {
      user: { id: '1', name: 'Alice', email: 'alice@example.com', lastLoginAt: '2026-11-24T10:00:00.000Z' },
      token: 'jwt-a',
      remember: true,
    },
    {
      user: { id: '2', name: 'Carol', email: 'carol@example.com', lastLoginAt: '2026-11-24T09:00:00.000Z' },
      token: 'jwt-c',
      remember: false,
    },
  ];

  const merged = mergeClientRecentUsers(recent, saved, 5);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((u) => u.email),
    ['alice@example.com', 'carol@example.com']
  );
  assert.equal(merged[0].token, undefined);
  assert.equal(merged[1].token, undefined);
});
