// server/tests/memberProfile.test.js
//
// SPRINT 5 - Automated tests for the Member Profile page.
//
// Tests existing Sprint 1 and Sprint 2 functionality:
// - Retrieve individual project member information.
// - Retrieve tasks assigned to the selected member.
// - Handle missing members and empty task lists.
//
// Tests Sprint 3 functionality:
// - Authentication and project membership.
// - Role-Based Access Control (RBAC).
// - Prevent unauthorised access to member information.
// - Maintain project-specific task isolation.
//
// Tests Sprint 4 functionality:
// - Retrieve saved account profile pictures.
// - Handle missing or unlinked profile pictures.
// - Prevent outdated profile information from being cached.
// - Record activity for the authenticated project member.
//
// Uses fake database operations and the real Express middleware.
// No connection to MongoDB is required.
//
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

const memberRoutes = require('../routes/memberRoutes');

// ---- Test data ---------------------------------------------------------

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_PROJECT_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const CURRENT_USER_ID = 'cccccccccccccccccccccccc';
const MEMBER_USER_ID = 'dddddddddddddddddddddddd';
const OTHER_USER_ID = 'eeeeeeeeeeeeeeeeeeeeeeee';

const CURRENT_EMAIL = 'owner@example.com';
const MEMBER_EMAIL = 'member@example.com';
const OTHER_EMAIL = 'other@example.com';

const BROWSER_ID = 'member-profile-test-browser';

const JOINED_DATE = '2026-11-17T10:00:00.000Z';
const LAST_ACTIVITY = '2026-11-20T12:00:00.000Z';

// SPRINT 5 - Sample saved profile picture.
const VALID_PICTURE =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';

// ---- Fake database and test server ------------------------------------

// SPRINT 5 - Create isolated test data for every test.
// Mock database operations while preserving the real authentication,
// project membership, permissions and Member Profile route handlers.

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

  const currentUser = {
    _id: CURRENT_USER_ID,
    name: 'Project Owner',
    email: CURRENT_EMAIL,
  };

  // Create a valid authenticated session using the
  // existing authentication middleware.
  const { token } = bindUserSession(currentUser, {
    remember: true,
    browserId: BROWSER_ID,
  });

  const currentMember = {
    userId: CURRENT_USER_ID,
    name: 'Project Owner',
    email: CURRENT_EMAIL,
    username: 'project.owner',
    role: options.role || 'owner',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
  };

  const selectedMember = {
    userId: MEMBER_USER_ID,
    name: 'Test Member',
    email: MEMBER_EMAIL,
    username: 'test.member',
    role: 'junior developer',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
    ...options.member,
  };

  const otherMember = {
    userId: OTHER_USER_ID,
    name: 'Other Member',
    email: OTHER_EMAIL,
    username: 'other.member',
    role: 'tester',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
  };

  const project = {
    _id: PROJECT_ID,
    name: 'Test Project',
    archived: false,
    members: [
      ...(options.nonMember ? [] : [currentMember]),
      selectedMember,
      otherMember,
    ],
  };

  // Fake linked User accounts.
  // Include private fields to ensure the profile response
  // does not accidentally expose sensitive account data.
  const accounts = [
    {
      _id: CURRENT_USER_ID,
      picture: '',
    },
    {
      _id: MEMBER_USER_ID,
      picture: VALID_PICTURE,
      passwordHash: 'private-password-hash',
      resetPasswordToken: 'private-reset-token',
      sessions: [{ sessionId: 'private-session-id' }],
    },
    {
      _id: OTHER_USER_ID,
      picture: '',
    },
  ];

  if (options.missingAccount) {
    const index = accounts.findIndex(
      (account) => account._id === MEMBER_USER_ID
    );

    accounts.splice(index, 1);
  }

  if (options.noPicture) {
    const account = accounts.find(
      (item) => item._id === MEMBER_USER_ID
    );

    if (account) account.picture = '';
  }

  // SPRINT 5 - Test tasks assigned using different identifiers.
  const tasks = [
    {
      _id: '111111111111111111111111',
      projectId: PROJECT_ID,
      title: 'Task assigned by user ID',
      description: 'Implement member functionality.',
      status: 'todo',
      assigneeUserId: MEMBER_USER_ID,
    },
    {
      _id: '222222222222222222222222',
      projectId: PROJECT_ID,
      title: 'Task assigned by email',
      description: 'Review member functionality.',
      status: 'in-progress',
      assigneeUserId: MEMBER_EMAIL,
    },
    {
      _id: '333333333333333333333333',
      projectId: PROJECT_ID,
      title: 'Task assigned by name',
      description: 'Complete member functionality.',
      status: 'done',
      assigneeUserId: 'Test Member',
    },
    {
      _id: '444444444444444444444444',
      projectId: PROJECT_ID,
      title: 'Other member task',
      status: 'review',
      assigneeUserId: OTHER_USER_ID,
    },
    {
      _id: '555555555555555555555555',
      projectId: OTHER_PROJECT_ID,
      title: 'Task from another project',
      status: 'todo',
      assigneeUserId: MEMBER_USER_ID,
    },
    {
      _id: '666666666666666666666666',
      projectId: PROJECT_ID,
      title: 'Unassigned task',
      status: 'todo',
      assigneeUserId: null,
    },
  ];

  const taskData = options.noTasks ? [] : tasks;

  // Record database operations for assertions.
  const calls = {
    projectQueries: [],
    userQueries: [],
    taskQueries: [],
    activityUpdates: [],
  };

  // Fake authenticated user lookup.
  t.mock.method(User, 'findById', (id) => ({
    select: () => ({
      lean: async () =>
        String(id) === CURRENT_USER_ID
          ? { ...currentUser }
          : null,
    }),
  }));

  // Fake project lookup used by requireProjectMember.
  t.mock.method(Project, 'findById', async (id) => {
    calls.projectQueries.push(String(id));

    if (
      options.missingProject ||
      String(id) !== PROJECT_ID
    ) {
      return null;
    }

    return project;
  });

  // Fake saved profile picture lookup.
  t.mock.method(User, 'find', (query, projection) => {
    calls.userQueries.push({
      query,
      projection,
    });

    return {
      lean: async () => {
        if (options.pictureError) {
          throw new Error('Simulated picture lookup failure');
        }

        const ids = query._id.$in.map(String);

        return accounts
          .filter((account) =>
            ids.includes(String(account._id))
          )
          .map((account) => ({ ...account }));
      },
    };
  });

  // Fake task lookup.
  // Apply the actual project and assignee conditions
  // supplied by the Member Profile route.
  t.mock.method(Task, 'find', (query) => {
    calls.taskQueries.push(query);

    return {
      lean: async () => {
        if (options.taskError) {
          throw new Error('Simulated task lookup failure');
        }

        return taskData.filter(
          (task) =>
            String(task.projectId) ===
              String(query.projectId) &&
            query.assigneeUserId.$in.includes(
              task.assigneeUserId
            )
        );
      },
    };
  });

  // Fake project activity update.
  // Only update the authenticated member identified
  // by the real memberActivity utility.
  t.mock.method(
    Project,
    'updateOne',
    async (query, update, updateOptions) => {
      calls.activityUpdates.push({
        query,
        update,
        options: updateOptions,
      });

      if (options.activityError) {
        throw new Error('Simulated activity update failure');
      }

      const member = project.members.find(
        (item) =>
          String(item.userId) ===
          String(query['members.userId'])
      );

      if (
        String(query._id) !== PROJECT_ID ||
        !member
      ) {
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
        };
      }

      const activityTime =
        update.$max['members.$.lastActivityAt'];

      if (
        !member.lastActivityAt ||
        activityTime > member.lastActivityAt
      ) {
        member.lastActivityAt = activityTime;
      }

      return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
      };
    }
  );

  // Use the real Express member router.
  const app = express();

  app.use(express.json());
  app.use(attachUser(User));

  app.use(
    '/api/projects/:projectId/members',
    memberRoutes
  );

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl =
    `http://127.0.0.1:${server.address().port}`;

  // Send a request to the Member Profile endpoints.
  async function request({
    memberId = MEMBER_EMAIL,
    projectId = PROJECT_ID,
    tasks = false,
    authenticated = true,
    browserId = BROWSER_ID,
  } = {}) {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (authenticated) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Browser-Id'] = browserId;
    }

    const path =
      `/api/projects/${projectId}/members/` +
      encodeURIComponent(memberId) +
      (tasks ? '/tasks' : '');

    const response = await fetch(
      `${baseUrl}${path}`,
      {
        method: 'GET',
        headers,
      }
    );

    return {
      status: response.status,
      headers: response.headers,
      body: await response.json(),
    };
  }

  try {
    await check({
      request,
      project,
      currentMember,
      selectedMember,
      otherMember,
      accounts,
      calls,
    });
  } finally {

    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

// ---- Member information -----------------------------------------------

test('member profile: retrieves the selected member successfully', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.name, 'Test Member');
    assert.equal(result.body.data.email, MEMBER_EMAIL);
  });
});

test('member profile: returns the correct member identifiers', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(result.body.data.id, MEMBER_EMAIL);
    assert.equal(
      result.body.data.userId,
      MEMBER_USER_ID
    );
  });
});

test('member profile: returns the correct username', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.username,
      'test.member'
    );
  });
});

test('member profile: returns the project-specific role', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.role,
      'junior developer'
    );
  });
});

test('member profile: returns the correct joined date', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.joinedAt,
      JOINED_DATE
    );
  });
});

test('member profile: returns the selected member last activity', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.lastActivityAt,
      LAST_ACTIVITY
    );
  });
});

test('member profile: handles a missing username', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.username, '');
    },
    {
      member: {
        username: undefined,
      },
    }
  );
});

test('member profile: handles missing membership dates', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.joinedAt, null);
      assert.equal(
        result.body.data.lastActivityAt,
        null
      );
    },
    {
      member: {
        joinedAt: undefined,
        lastActivityAt: undefined,
      },
    }
  );
});

test('member profile: normalises the requested member email', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      memberId: '  MEMBER@EXAMPLE.COM  ',
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.data.email, MEMBER_EMAIL);
  });
});

// ---- SPRINT 4 - Profile picture integration ---------------------------

test('member picture: returns the selected member saved picture', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.picture,
      VALID_PICTURE
    );
  });
});

test('member picture: retrieves the picture using the linked user ID', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(calls.userQueries.length, 1);

    assert.deepEqual(
      calls.userQueries[0].query,
      {
        _id: {
          $in: [MEMBER_USER_ID],
        },
      }
    );
  });
});

test('member picture: requests only the required account fields', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.deepEqual(
      calls.userQueries[0].projection,
      {
        _id: 1,
        picture: 1,
      }
    );
  });
});

test('member picture: returns an empty picture when none is saved', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.picture, '');
    },
    { noPicture: true }
  );
});

test('member picture: handles a missing linked account', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.picture, '');
    },
    { missingAccount: true }
  );
});

test('member picture: handles a member without a linked user ID', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.userId, null);
      assert.equal(result.body.data.picture, '');
      assert.equal(calls.userQueries.length, 0);
    },
    {
      member: {
        userId: null,
      },
    }
  );
});

test('member picture: skips invalid linked user IDs', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.picture, '');
      assert.equal(calls.userQueries.length, 0);
    },
    {
      member: {
        userId: 'invalid-user-id',
      },
    }
  );
});

test('member picture: does not return another member picture', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      memberId: OTHER_EMAIL,
    });

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.userId,
      OTHER_USER_ID
    );
    assert.equal(result.body.data.picture, '');
  });
});

test('member picture: retrieves the latest saved picture information', async (t) => {
  await withServer(
    t,
    async ({ request, accounts }) => {
      const before = await request();

      assert.equal(before.status, 200);
      assert.equal(
        before.body.data.picture,
        VALID_PICTURE
      );

      // Simulate the selected member removing their
      // profile picture through My Profile.
      const account = accounts.find(
        (item) => item._id === MEMBER_USER_ID
      );

      account.picture = '';

      const after = await request();

      assert.equal(after.status, 200);
      assert.equal(after.body.data.picture, '');
    }
  );
});

test('member picture: prevents caching of member profile information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      result.headers.get('cache-control'),
      'no-store'
    );
  });
});

// ---- Assigned tasks ---------------------------------------------------

test('member tasks: retrieves tasks assigned to the selected member', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.length, 3);
  });
});

test('member tasks: includes tasks assigned by user ID', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.ok(
      result.body.data.some(
        (task) =>
          task.assigneeUserId === MEMBER_USER_ID
      )
    );
  });
});

test('member tasks: includes tasks assigned by email', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.ok(
      result.body.data.some(
        (task) =>
          task.assigneeUserId === MEMBER_EMAIL
      )
    );
  });
});

test('member tasks: supports legacy tasks assigned by name', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.ok(
      result.body.data.some(
        (task) =>
          task.assigneeUserId === 'Test Member'
      )
    );
  });
});

test('member tasks: excludes tasks assigned to other members', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.equal(
      result.body.data.some(
        (task) =>
          task.assigneeUserId === OTHER_USER_ID
      ),
      false
    );
  });
});

test('member tasks: excludes tasks from unrelated projects', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.ok(
      result.body.data.every(
        (task) => task.projectId === PROJECT_ID
      )
    );

    assert.equal(
      result.body.data.some(
        (task) =>
          task.projectId === OTHER_PROJECT_ID
      ),
      false
    );
  });
});

test('member tasks: excludes unassigned tasks', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.equal(
      result.body.data.some(
        (task) => !task.assigneeUserId
      ),
      false
    );
  });
});

test('member tasks: uses the correct project and member query', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);
    assert.equal(calls.taskQueries.length, 1);

    assert.deepEqual(
      calls.taskQueries[0],
      {
        projectId: PROJECT_ID,
        assigneeUserId: {
          $in: [
            MEMBER_USER_ID,
            MEMBER_EMAIL,
            'Test Member',
          ],
        },
      }
    );
  });
});

test('member tasks: preserves task titles and statuses', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);

    assert.deepEqual(
      result.body.data.map((task) => task.status),
      ['todo', 'in-progress', 'done']
    );

    assert.equal(
      result.body.data[0].title,
      'Task assigned by user ID'
    );

    assert.equal(
      result.body.data[0].description,
      'Implement member functionality.'
    );
  });
});

test('member tasks: returns an empty list when no tasks are assigned', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 200);
      assert.equal(result.body.ok, true);
      assert.deepEqual(result.body.data, []);
    },
    { noTasks: true }
  );
});

test('member tasks: supports members without a linked user ID', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 200);
      assert.equal(result.body.data.length, 2);

      assert.deepEqual(
        calls.taskQueries[0].assigneeUserId.$in,
        [
          MEMBER_EMAIL,
          'Test Member',
        ]
      );
    },
    {
      member: {
        userId: null,
      },
    }
  );
});

// ---- SPRINT 3 - Authentication and access control ---------------------

test('member profile: rejects unauthenticated requests', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      authenticated: false,
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.ok, false);
    assert.equal(calls.projectQueries.length, 0);
    assert.equal(calls.userQueries.length, 0);
  });
});

test('member tasks: rejects unauthenticated requests', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      tasks: true,
      authenticated: false,
    });

    assert.equal(result.status, 401);
    assert.equal(calls.taskQueries.length, 0);
  });
});

test('member profile: rejects a session from a different browser', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      browserId: 'unauthorised-browser',
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.ok, false);
  });
});

test('member profile: rejects users outside the project', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 403);
      assert.equal(result.body.ok, false);
      assert.equal(calls.userQueries.length, 0);
      assert.equal(calls.activityUpdates.length, 0);
    },
    { nonMember: true }
  );
});

test('member tasks: rejects users outside the project', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 403);
      assert.equal(calls.taskQueries.length, 0);
    },
    { nonMember: true }
  );
});

// SPRINT 5 - Verify that all supported project roles
// can view member profiles and assigned tasks.

const readableRoles = [
  'owner',
  'project manager',
  'member',
  'developer',
  'senior developer',
  'junior developer',
  'designer',
  'ui designer',
  'tester',
  'observer',
];

for (const role of readableRoles) {
  test(`member profile: allows the ${role} role to view member information`, async (t) => {
    await withServer(
      t,
      async ({ request }) => {
        const result = await request();

        assert.equal(result.status, 200);
        assert.equal(result.body.ok, true);
      },
      { role }
    );
  });

  test(`member tasks: allows the ${role} role to view assigned tasks`, async (t) => {
    await withServer(
      t,
      async ({ request }) => {
        const result = await request({
          tasks: true,
        });

        assert.equal(result.status, 200);
        assert.equal(result.body.ok, true);
        assert.equal(result.body.data.length, 3);
      },
      { role }
    );
  });
}

test('member profile: rejects unknown project roles', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 403);
      assert.equal(calls.userQueries.length, 0);
    },
    { role: 'unknown-role' }
  );
});

test('member tasks: rejects unknown project roles', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 403);
      assert.equal(calls.taskQueries.length, 0);
    },
    { role: 'unknown-role' }
  );
});

// ---- Error handling ---------------------------------------------------

test('member profile: rejects an invalid project ID', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      projectId: 'invalid-project-id',
    });

    assert.equal(result.status, 400);
    assert.equal(
      result.body.error,
      'Invalid project ID.'
    );

    assert.equal(calls.projectQueries.length, 0);
  });
});

test('member profile: handles a project that does not exist', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 404);
      assert.equal(
        result.body.error,
        'Project not found.'
      );
    },
    { missingProject: true }
  );
});

test('member profile: handles a member that does not exist', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      memberId: 'missing@example.com',
    });

    assert.equal(result.status, 404);
    assert.equal(
      result.body.error,
      'Member not found.'
    );

    assert.equal(calls.userQueries.length, 0);
    assert.equal(calls.activityUpdates.length, 0);
  });
});

test('member tasks: handles a member that does not exist', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      memberId: 'missing@example.com',
      tasks: true,
    });

    assert.equal(result.status, 404);
    assert.equal(
      result.body.error,
      'Member not found.'
    );

    assert.equal(calls.taskQueries.length, 0);
  });
});

test('member profile: handles profile picture lookup failures', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 500);
      assert.equal(result.body.ok, false);

      assert.equal(
        result.body.error,
        'Something went wrong on the server.'
      );
    },
    { pictureError: true }
  );
});

test('member tasks: handles task lookup failures', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 500);
      assert.equal(result.body.ok, false);

      assert.equal(
        result.body.error,
        'Something went wrong on the server.'
      );
    },
    { taskError: true }
  );
});

// ---- Privacy and account security -------------------------------------

test('member profile: does not expose password hashes', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      Object.hasOwn(
        result.body.data,
        'passwordHash'
      ),
      false
    );
  });
});

test('member profile: does not expose password reset tokens', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      Object.hasOwn(
        result.body.data,
        'resetPasswordToken'
      ),
      false
    );
  });
});

test('member profile: does not expose private session information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      Object.hasOwn(
        result.body.data,
        'sessions'
      ),
      false
    );
  });
});

// ---- SPRINT 4 - Member activity tracking -------------------------------

test('member activity: records an authorised profile visit', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(calls.activityUpdates.length, 1);

    assert.deepEqual(
      calls.activityUpdates[0].query,
      {
        _id: PROJECT_ID,
        'members.userId': CURRENT_USER_ID,
      }
    );
  });
});

test('member activity: records an authorised assigned task visit', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      tasks: true,
    });

    assert.equal(result.status, 200);
    assert.equal(calls.activityUpdates.length, 1);

    assert.equal(
      calls.activityUpdates[0].query['members.userId'],
      CURRENT_USER_ID
    );
  });
});

test('member activity: updates the visiting member activity date', async (t) => {
  await withServer(
    t,
    async ({ request, currentMember }) => {
      const originalActivity =
        currentMember.lastActivityAt.getTime();

      const result = await request();

      assert.equal(result.status, 200);

      assert.ok(
        currentMember.lastActivityAt.getTime() >
          originalActivity
      );
    }
  );
});

test('member activity: does not update the member being viewed', async (t) => {
  await withServer(
    t,
    async ({ request, selectedMember }) => {
      const originalActivity =
        selectedMember.lastActivityAt.toISOString();

      const result = await request();

      assert.equal(result.status, 200);

      assert.equal(
        selectedMember.lastActivityAt.toISOString(),
        originalActivity
      );
    }
  );
});

test('member activity: does not update unrelated project members', async (t) => {
  await withServer(
    t,
    async ({ request, otherMember }) => {
      const originalActivity =
        otherMember.lastActivityAt.toISOString();

      const result = await request();

      assert.equal(result.status, 200);

      assert.equal(
        otherMember.lastActivityAt.toISOString(),
        originalActivity
      );
    }
  );
});

test('member activity: uses max to prevent older timestamps overwriting newer ones', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);

    const update = calls.activityUpdates[0].update;

    assert.ok(
      update.$max['members.$.lastActivityAt']
        instanceof Date
    );
  });
});

test('member activity: preserves a newer existing activity timestamp', async (t) => {
  await withServer(
    t,
    async ({ request, currentMember }) => {
      const futureActivity = new Date(
        Date.now() + 60000
      );

      currentMember.lastActivityAt = futureActivity;

      const result = await request();

      assert.equal(result.status, 200);

      assert.equal(
        currentMember.lastActivityAt.getTime(),
        futureActivity.getTime()
      );
    }
  );
});

test('member activity: does not modify the project updatedAt timestamp', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      calls.activityUpdates[0].options.timestamps,
      false
    );
  });
});

test('member activity: does not record unauthenticated visits', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      authenticated: false,
    });

    assert.equal(result.status, 401);
    assert.equal(calls.activityUpdates.length, 0);
  });
});

test('member activity: profile remains available if activity tracking fails', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.ok, true);
      assert.equal(
        result.body.data.name,
        'Test Member'
      );
    },
    { activityError: true }
  );
});

test('member activity: assigned tasks remain available if activity tracking fails', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        tasks: true,
      });

      assert.equal(result.status, 200);
      assert.equal(result.body.ok, true);
      assert.equal(result.body.data.length, 3);
    },
    { activityError: true }
  );
});