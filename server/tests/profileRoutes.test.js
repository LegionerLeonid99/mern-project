// server/tests/profileRoutes.test.js
//
// SPRINT 5 - Automated tests for My Profile and Account Security.
//
// Tests existing Sprint 4 functionality:
// - Retrieve the authenticated user's profile.
// - Update personal information.
// - Validate profile fields.
// - Upload and remove profile pictures.
// - Change email addresses securely.
//
// Tests new Sprint 5 functionality:
// - Change passwords using the current password.
// - Validate new password requirements.
// - Prevent unauthorised password changes.
// - Verify secure password hashing.
// - Invalidate existing sessions and password reset tokens.
//
// Uses fake database operations to avoid modifying real accounts.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');

const User = require('../models/User');
const Project = require('../models/Project');
const { Task } = require('../kanban/models');

const {
  attachUser,
  bindUserSession,
} = require('../middleware/auth');

const profileRoutes = require('../routes/profileRoutes');

// ---- Test data ---------------------------------------------------------

const USER_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_USER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const PROJECT_ID = 'cccccccccccccccccccccccc';

const CURRENT_PASSWORD = 'TestPassword123!';
const NEW_PASSWORD = 'UpdatedPassword456!';
const BROWSER_ID = 'profile-test-browser';

const CURRENT_EMAIL = 'profile@example.com';
const NEW_EMAIL = 'updated@example.com';

// Small PNG image used for profile picture tests.
const VALID_PICTURE =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';

// ---- Fake database and test server ------------------------------------

// SPRINT 5 - Create an isolated test account for every test.
// Use the real User model's password hashing methods,
// but replace database operations with in-memory operations.

async function withServer(t, check, options = {}) {
  // SPRINT 6 - Simulate an active MongoDB connection
  // for the updated authentication middleware.
  const origReadyDescriptor = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    'readyState'
  );

  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1,
  });

  // SPRINT 6 - Restore the original connection state
  // after each test, even if test setup fails.
  t.after(() => {
    if (origReadyDescriptor) {
      Object.defineProperty(
        mongoose.connection,
        'readyState',
        origReadyDescriptor
      );
    } else {
      delete mongoose.connection.readyState;
    }
  });

  const user = new User({
    _id: USER_ID,
    name: 'Test User',
    email: CURRENT_EMAIL,
    handle: 'test.user',
    bio: 'Original biography',
    picture: '',
  });

  if (options.oauthOnly) {
    user.githubId = 'test-github-account';
  } else {
    await user.setPassword(CURRENT_PASSWORD);
  }

  user.setResetToken('test-reset-token');

  const { token } = bindUserSession(user, {
    remember: true,
    browserId: BROWSER_ID,
  });

  const calls = {
    profileUpdates: [],
    passwordUpdates: [],
    projectUpdates: [],
    taskUpdates: [],
    userSaves: 0,
  };

  // Fake Mongoose findById query.
  // Supports both select() and select().lean().
  t.mock.method(User, 'findById', (id) => {
    const result =
      String(id) === USER_ID ? user : null;

    return {
      select: () => ({
        lean: async () =>
          result ? result.toObject() : null,

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      }),
    };
  });

  // Fake personal profile update.
  t.mock.method(
    User,
    'findByIdAndUpdate',
    (id, update, updateOptions) => {
      calls.profileUpdates.push({
        id: String(id),
        update,
        options: updateOptions,
      });

      return {
        select: async () => {
          if (String(id) !== USER_ID) return null;

          Object.assign(user, update.$set);

          return user;
        },
      };
    }
  );

  // Fake password update.
  t.mock.method(
    User,
    'findOneAndUpdate',
    async (query, update, updateOptions) => {
      calls.passwordUpdates.push({
        query,
        update,
        options: updateOptions,
      });

      if (
        String(query._id) !== USER_ID ||
        options.passwordConflict
      ) {
        return null;
      }

      Object.assign(user, update.$set);

      return user;
    }
  );

  // Fake duplicate email check.
  t.mock.method(User, 'exists', async () => {
    return options.duplicateEmail
      ? { _id: OTHER_USER_ID }
      : null;
  });

  // Prevent the test account from being saved to MongoDB.
  t.mock.method(user, 'save', async () => {
    calls.userSaves += 1;
    return user;
  });

  // Fake account rollback operation.
  t.mock.method(User, 'updateOne', async (query, update) => {
    if (String(query._id) === USER_ID) {
      Object.assign(user, update.$set);
    }

    return { acknowledged: true };
  });

  // Fake project membership queries.
  t.mock.method(Project, 'find', () => ({
    select: () => ({
      lean: async () => [{ _id: PROJECT_ID }],
    }),
  }));

  t.mock.method(
    Project,
    'updateMany',
    async (query, update, updateOptions) => {
      calls.projectUpdates.push({
        query,
        update,
        options: updateOptions,
      });

      return {
        acknowledged: true,
        modifiedCount: 1,
      };
    }
  );

  // Fake task assignment updates.
  t.mock.method(Task, 'updateMany', async (query, update) => {
    calls.taskUpdates.push({
      query,
      update,
    });

    return {
      acknowledged: true,
      modifiedCount: 1,
    };
  });

  // Use the real Express profile router and auth middleware.
  const app = express();

  app.use(express.json({ limit: '5mb' }));
  app.use(attachUser(User));
  app.use('/api/profile', profileRoutes);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl =
    `http://127.0.0.1:${server.address().port}/api/profile`;

  // Send a request to the test server.
  async function request(
    path = '',
    method = 'GET',
    body,
    authenticated = true
  ) {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (authenticated) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Browser-Id'] = BROWSER_ID;
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {}),
    });

    return {
      status: response.status,
      headers: response.headers,
      body: await response.json(),
    };
  }

  try {
    await check({
      request,
      user,
      calls,
    });
  } finally {

    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

// ---- SPRINT 4 - Profile retrieval -------------------------------------

test('profile: retrieves the authenticated user profile', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.name, 'Test User');
    assert.equal(result.body.data.email, CURRENT_EMAIL);
    assert.equal(result.body.data.handle, 'test.user');
    assert.equal(
      result.body.data.bio,
      'Original biography'
    );
  });
});

test('profile: does not expose passwords or reset tokens', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      Object.hasOwn(result.body.data, 'passwordHash'),
      false
    );

    assert.equal(
      Object.hasOwn(result.body.data, 'resetPasswordToken'),
      false
    );

    assert.equal(
      Object.hasOwn(result.body.data, 'activeSessionId'),
      false
    );
  });
});

test('profile: prevents caching of private profile information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.headers.get('cache-control'),
      'no-store'
    );
  });
});

test('profile: rejects unauthenticated profile retrieval', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request(
      '',
      'GET',
      undefined,
      false
    );

    assert.equal(result.status, 401);
    assert.equal(result.body.ok, false);
  });
});

// ---- SPRINT 4 - Personal information ----------------------------------

test('profile: updates personal information successfully', async (t) => {
  await withServer(t, async ({ request, user, calls }) => {
    const result = await request('', 'PATCH', {
      name: 'Updated User',
      handle: 'updated.user',
      bio: 'Updated biography',
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);

    assert.equal(user.name, 'Updated User');
    assert.equal(user.handle, 'updated.user');
    assert.equal(user.bio, 'Updated biography');

    assert.equal(calls.profileUpdates.length, 1);
    assert.equal(calls.profileUpdates[0].id, USER_ID);

    assert.equal(
      calls.profileUpdates[0].options.runValidators,
      true
    );
  });
});

test('profile: removes unnecessary whitespace from personal information', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const result = await request('', 'PATCH', {
      name: '  Updated User  ',
      handle: '  updated.user  ',
      bio: '  Updated biography  ',
    });

    assert.equal(result.status, 200);
    assert.equal(user.name, 'Updated User');
    assert.equal(user.handle, 'updated.user');
    assert.equal(user.bio, 'Updated biography');
  });
});

test('profile: rejects names shorter than two characters', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      name: 'A',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: rejects names longer than 60 characters', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      name: 'A'.repeat(61),
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: rejects invalid username characters', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      handle: 'invalid username!',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: accepts a username of exactly 20 characters', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const handle = 'a'.repeat(20);

    const result = await request('', 'PATCH', { handle });

    assert.equal(result.status, 200);
    assert.equal(user.handle, handle);
  });
});

test('profile: rejects usernames longer than 20 characters', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      handle: 'a'.repeat(21),
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: removes a leading @ from the username', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const result = await request('', 'PATCH', {
      handle: '@new.handle',
    });

    assert.equal(result.status, 200);
    assert.equal(user.handle, 'new.handle');
  });
});

test('profile: rejects biographies longer than 250 characters', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const result = await request('', 'PATCH', {
      bio: 'a'.repeat(251),
    });

    assert.equal(result.status, 400);
    assert.equal(user.bio, 'Original biography');
  });
});

test('profile: rejects attempts to update protected fields', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      passwordHash: 'unauthorised-password',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: rejects attempts to update another user account', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      userId: OTHER_USER_ID,
      name: 'Unauthorised change',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile: rejects empty profile updates', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('', 'PATCH', {});

    assert.equal(result.status, 400);
  });
});

// ---- SPRINT 4 - Profile pictures --------------------------------------

test('profile picture: accepts a valid PNG picture', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const result = await request('', 'PATCH', {
      picture: VALID_PICTURE,
    });

    assert.equal(result.status, 200);
    assert.equal(user.picture, VALID_PICTURE);
    assert.equal(
      result.body.data.picture,
      VALID_PICTURE
    );
  });
});

test('profile picture: allows an existing picture to be removed', async (t) => {
  await withServer(t, async ({ request, user }) => {
    user.picture = VALID_PICTURE;

    const result = await request('', 'PATCH', {
      picture: '',
    });

    assert.equal(result.status, 200);
    assert.equal(user.picture, '');
    assert.equal(result.body.data.picture, '');
  });
});

test('profile picture: rejects unsupported image formats', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('', 'PATCH', {
      picture: 'data:image/gif;base64,R0lGODlh',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

test('profile picture: rejects invalid image signatures', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('', 'PATCH', {
      picture:
        'data:image/png;base64,' +
        Buffer.from('not an image').toString('base64'),
    });

    assert.equal(result.status, 400);
  });
});

test('profile picture: rejects invalid base64 data', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('', 'PATCH', {
      picture: 'data:image/png;base64,INVALID!!!',
    });

    assert.equal(result.status, 400);
  });
});

test('profile picture: rejects pictures larger than 2 MB', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const image = Buffer.alloc(2 * 1024 * 1024 + 1);

    // Add a PNG signature so the test specifically
    // checks the image size restriction.
    Buffer.from([
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
    ]).copy(image);

    const result = await request('', 'PATCH', {
      picture:
        'data:image/png;base64,' +
        image.toString('base64'),
    });

    assert.equal(result.status, 400);
    assert.equal(calls.profileUpdates.length, 0);
  });
});

// ---- SPRINT 4 - Email security ----------------------------------------

test('email: changes email when the current password is correct', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: NEW_EMAIL,
      currentPassword: CURRENT_PASSWORD,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(user.email, NEW_EMAIL);
    assert.equal(result.body.data.email, NEW_EMAIL);
  });
});

test('email: updates project memberships and assigned tasks', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: NEW_EMAIL,
      currentPassword: CURRENT_PASSWORD,
    });

    assert.equal(result.status, 200);
    assert.equal(calls.projectUpdates.length, 1);
    assert.equal(calls.taskUpdates.length, 1);

    assert.deepEqual(
      calls.projectUpdates[0].query,
      { 'members.userId': USER_ID }
    );

    assert.equal(
      calls.projectUpdates[0].update.$set[
        'members.$[member].email'
      ],
      NEW_EMAIL
    );

    assert.deepEqual(
      calls.taskUpdates[0].query,
      {
        projectId: { $in: [PROJECT_ID] },
        assigneeUserId: CURRENT_EMAIL,
      }
    );

    assert.equal(
      calls.taskUpdates[0].update.$set.assigneeUserId,
      NEW_EMAIL
    );
  });
});

test('email: rejects an incorrect current password', async (t) => {
  await withServer(t, async ({ request, user, calls }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: NEW_EMAIL,
      currentPassword: 'IncorrectPassword',
    });

    assert.equal(result.status, 403);
    assert.equal(user.email, CURRENT_EMAIL);
    assert.equal(calls.userSaves, 0);
  });
});

test('email: rejects invalid email addresses', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: 'invalid-email',
      currentPassword: CURRENT_PASSWORD,
    });

    assert.equal(result.status, 400);
  });
});

test('email: requires the current password', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: NEW_EMAIL,
      currentPassword: '',
    });

    assert.equal(result.status, 400);
  });
});

test('email: rejects the existing email address', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('/email', 'PATCH', {
      newEmail: CURRENT_EMAIL,
      currentPassword: CURRENT_PASSWORD,
    });

    assert.equal(result.status, 400);
  });
});

test('email: rejects an email already used by another account', async (t) => {
  await withServer(
    t,
    async ({ request, user }) => {
      const result = await request('/email', 'PATCH', {
        newEmail: NEW_EMAIL,
        currentPassword: CURRENT_PASSWORD,
      });

      assert.equal(result.status, 409);
      assert.equal(user.email, CURRENT_EMAIL);
    },
    { duplicateEmail: true }
  );
});

// ---- SPRINT 5 - Password management -----------------------------------

test('password: changes password when all details are correct', async (t) => {
  await withServer(t, async ({ request, user, calls }) => {
    const originalHash = user.passwordHash;

    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.requiresSignIn, true);

    assert.notEqual(user.passwordHash, originalHash);
    assert.equal(calls.passwordUpdates.length, 1);

    // Ensure the password update uses the authenticated
    // account and the previously verified password hash.
    assert.equal(
      String(calls.passwordUpdates[0].query._id),
      USER_ID
    );

    assert.equal(
      calls.passwordUpdates[0].query.passwordHash,
      originalHash
    );

    assert.equal(
      await user.checkPassword(NEW_PASSWORD),
      true
    );

    assert.equal(
      await user.checkPassword(CURRENT_PASSWORD),
      false
    );
  });
});

test('password: stores a secure hash instead of plaintext', async (t) => {
  await withServer(t, async ({ request, user, calls }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 200);

    assert.notEqual(user.passwordHash, NEW_PASSWORD);

    assert.match(
      user.passwordHash,
      /^\$2[aby]\$/
    );

    assert.equal(
      calls.passwordUpdates[0].update.$set.passwordHash,
      user.passwordHash
    );

    assert.equal(
      await user.checkPassword(NEW_PASSWORD),
      true
    );

    assert.equal(
      Object.hasOwn(result.body.data, 'passwordHash'),
      false
    );
  });
});

test('password: rejects an incorrect current password', async (t) => {
  await withServer(t, async ({ request, user, calls }) => {
    const originalHash = user.passwordHash;

    const result = await request('/password', 'PATCH', {
      currentPassword: 'IncorrectPassword',
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 403);
    assert.equal(user.passwordHash, originalHash);
    assert.equal(calls.passwordUpdates.length, 0);

    assert.equal(
      result.body.error,
      'Your current password is incorrect.'
    );
  });
});

test('password: rejects passwords shorter than eight characters', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: 'short',
      confirmPassword: 'short',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.passwordUpdates.length, 0);
  });
});

test('password: rejects passwords exceeding 72 bytes', async (t) => {
  await withServer(t, async ({ request }) => {
    const longPassword = 'a'.repeat(73);

    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: longPassword,
      confirmPassword: longPassword,
    });

    assert.equal(result.status, 400);
  });
});

test('password: checks UTF-8 byte length for Unicode passwords', async (t) => {
  await withServer(t, async ({ request }) => {
    // Each character uses four UTF-8 bytes.
    const longPassword = '\u{1F512}'.repeat(19);

    assert.equal(
      Buffer.byteLength(longPassword, 'utf8'),
      76
    );

    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: longPassword,
      confirmPassword: longPassword,
    });

    assert.equal(result.status, 400);
  });
});

test('password: rejects mismatching password confirmation', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: 'DifferentPassword123!',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.passwordUpdates.length, 0);
  });
});

test('password: prevents reuse of the existing password', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: CURRENT_PASSWORD,
      confirmPassword: CURRENT_PASSWORD,
    });

    assert.equal(result.status, 400);
    assert.equal(calls.passwordUpdates.length, 0);
  });
});

test('password: rejects empty password fields', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    });

    assert.equal(result.status, 400);
  });
});

test('password: rejects missing confirmation', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 400);
  });
});

test('password: rejects unauthenticated password changes', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request(
      '/password',
      'PATCH',
      {
        currentPassword: CURRENT_PASSWORD,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      },
      false
    );

    assert.equal(result.status, 401);
    assert.equal(calls.passwordUpdates.length, 0);
  });
});

test('password: rejects changes for OAuth-only accounts', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request('/password', 'PATCH', {
        currentPassword: CURRENT_PASSWORD,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      });

      assert.equal(result.status, 400);
      assert.equal(calls.passwordUpdates.length, 0);
    },
    { oauthOnly: true }
  );
});

test('password: handles conflicting password updates', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request('/password', 'PATCH', {
        currentPassword: CURRENT_PASSWORD,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      });

      assert.equal(result.status, 409);
      assert.equal(result.body.ok, false);
    },
    { passwordConflict: true }
  );
});

// ---- SPRINT 5 - Session and reset token security ----------------------

test('password security: clears existing password reset tokens', async (t) => {
  await withServer(t, async ({ request, user }) => {
    assert.ok(user.resetPasswordToken);
    assert.ok(user.resetPasswordExpires);

    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 200);
    assert.equal(user.resetPasswordToken, null);
    assert.equal(user.resetPasswordExpires, null);
  });
});

test('password security: clears existing account session details', async (t) => {
  await withServer(t, async ({ request, user }) => {
    assert.ok(user.activeSessionId);

    const result = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 200);

    assert.equal(user.activeSessionId, null);
    assert.equal(user.activeSessionBrowserHash, null);
    assert.equal(user.activeSessionExpiresAt, null);
    assert.equal(user.activeSessionBootId, null);
    assert.equal(user.activeSessionRemembered, false);
  });
});

test('password security: rejects the previous session after changing password', async (t) => {
  await withServer(t, async ({ request }) => {
    // The original session should initially work.
    const before = await request();

    assert.equal(before.status, 200);

    // Change the account password.
    const changed = await request('/password', 'PATCH', {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(changed.status, 200);
    assert.equal(
      changed.body.data.requiresSignIn,
      true
    );

    // The previous authentication token must no longer
    // allow access to the user's profile.
    const after = await request();

    assert.equal(after.status, 401);
    assert.equal(after.body.ok, false);
  });
});

test('password security: failed changes preserve the existing session', async (t) => {
  await withServer(t, async ({ request, user }) => {
    const originalSession = user.activeSessionId;

    const result = await request('/password', 'PATCH', {
      currentPassword: 'IncorrectPassword',
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    assert.equal(result.status, 403);
    assert.equal(user.activeSessionId, originalSession);

    const profile = await request();

    assert.equal(profile.status, 200);
  });
});