// server/tests/memberActivity.test.js
// SPRINT 6 - Member activity tracking unit tests.
// - Aiysha Asif
//
// Tests identifier validation, activity timestamp updates,
// missing memberships, database failures and timestamp protection.
//
// No live database connection is required.
//
// Run with:
// node --test tests/memberActivity.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Project = require('../models/Project');

const {
  updateMemberActivity,
} = require('../utils/memberActivity');

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// ---- SPRINT 6 - Identifier validation ----

const INVALID_PROJECT_IDS = [
  ['undefined', undefined],
  ['null', null],
  ['empty string', ''],
  ['invalid string', 'invalid-project'],
  ['short identifier', '123'],
  ['non-hexadecimal identifier', 'zzzzzzzzzzzzzzzzzzzzzzzz'],
];

for (const [description, projectId] of INVALID_PROJECT_IDS) {
  test(`activity: rejects ${description} project ID`, async (t) => {
    const update = t.mock.method(
      Project,
      'updateOne',
      async () => ({ matchedCount: 1 })
    );

    const result = await updateMemberActivity(
      projectId,
      USER_ID
    );

    assert.equal(result, null);
    assert.equal(update.mock.callCount(), 0);
  });
}

const MISSING_USER_IDS = [
  ['undefined', undefined],
  ['null', null],
  ['empty string', ''],
  ['false', false],
  ['zero', 0],
];

for (const [description, userId] of MISSING_USER_IDS) {
  test(`activity: rejects ${description} user ID`, async (t) => {
    const update = t.mock.method(
      Project,
      'updateOne',
      async () => ({ matchedCount: 1 })
    );

    const result = await updateMemberActivity(
      PROJECT_ID,
      userId
    );

    assert.equal(result, null);
    assert.equal(update.mock.callCount(), 0);
  });
}

test('activity: rejects missing project and user identifiers', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  const result = await updateMemberActivity();

  assert.equal(result, null);
  assert.equal(update.mock.callCount(), 0);
});

// ---- SPRINT 6 - Successful activity updates ----

test('activity: returns a Date when membership exists', async (t) => {
  t.mock.method(
    Project,
    'updateOne',
    async () => ({
      matchedCount: 1,
      modifiedCount: 1,
    })
  );

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  assert.ok(result instanceof Date);
  assert.ok(Number.isFinite(result.getTime()));
});

test('activity: records the current activity time', async (t) => {
  t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  const before = Date.now();

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  const after = Date.now();

  assert.ok(result.getTime() >= before);
  assert.ok(result.getTime() <= after);
});

test('activity: performs exactly one database update', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  await updateMemberActivity(PROJECT_ID, USER_ID);

  assert.equal(update.mock.callCount(), 1);
});

// ---- SPRINT 6 - Project and member isolation ----

test('activity: targets only the specified project and member', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  await updateMemberActivity(PROJECT_ID, USER_ID);

  const [filter] = update.mock.calls[0].arguments;

  assert.deepEqual(filter, {
    _id: PROJECT_ID,
    'members.userId': USER_ID,
  });
});

test('activity: accepts a valid MongoDB project ObjectId', async (t) => {
  const projectId = new mongoose.Types.ObjectId(PROJECT_ID);

  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  const result = await updateMemberActivity(
    projectId,
    USER_ID
  );

  assert.ok(result instanceof Date);

  const [filter] = update.mock.calls[0].arguments;

  assert.equal(filter._id, projectId);
});

test('activity: converts a MongoDB user ObjectId to a string', async (t) => {
  const userId = new mongoose.Types.ObjectId(USER_ID);

  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  await updateMemberActivity(PROJECT_ID, userId);

  const [filter] = update.mock.calls[0].arguments;

  assert.equal(filter['members.userId'], USER_ID);
  assert.equal(typeof filter['members.userId'], 'string');
});

// ---- SPRINT 6 - Timestamp protection ----

test('activity: uses $max to prevent older timestamps overwriting newer ones', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  const [, changes] = update.mock.calls[0].arguments;

  assert.deepEqual(changes, {
    $max: {
      'members.$.lastActivityAt': result,
    },
  });

  assert.equal(Object.hasOwn(changes, '$set'), false);
});

test('activity: preserves the project updatedAt timestamp', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({ matchedCount: 1 })
  );

  await updateMemberActivity(PROJECT_ID, USER_ID);

  const [, , options] = update.mock.calls[0].arguments;

  assert.deepEqual(options, {
    timestamps: false,
  });
});

test('activity: returns the recorded time even when no timestamp changes', async (t) => {
  t.mock.method(
    Project,
    'updateOne',
    async () => ({
      matchedCount: 1,
      modifiedCount: 0,
    })
  );

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  assert.ok(result instanceof Date);
});

// ---- SPRINT 6 - Missing memberships ----

test('activity: returns null when no membership matches', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({
      matchedCount: 0,
      modifiedCount: 0,
    })
  );

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  assert.equal(result, null);
  assert.equal(update.mock.callCount(), 1);
});

test('activity: does not create a missing project or membership', async (t) => {
  const update = t.mock.method(
    Project,
    'updateOne',
    async () => ({
      matchedCount: 0,
      modifiedCount: 0,
    })
  );

  const result = await updateMemberActivity(
    PROJECT_ID,
    USER_ID
  );

  const [, , options] = update.mock.calls[0].arguments;

  assert.equal(result, null);
  assert.notEqual(options.upsert, true);
});

// ---- SPRINT 6 - Database failure handling ---

test('activity: propagates database failures to the calling route', async (t) => {
  const databaseError = new Error(
    'Database connection failed'
  );

  const update = t.mock.method(
    Project,
    'updateOne',
    async () => {
      throw databaseError;
    }
  );

  await assert.rejects(
    () => updateMemberActivity(PROJECT_ID, USER_ID),
    (error) => error === databaseError
  );

  assert.equal(update.mock.callCount(), 1);
});

test('activity: does not report success when the database update fails', async (t) => {
  t.mock.method(
    Project,
    'updateOne',
    async () => {
      throw new Error('Activity update failed');
    }
  );

  await assert.rejects(
    () => updateMemberActivity(PROJECT_ID, USER_ID),
    {
      message: 'Activity update failed',
    }
  );
});