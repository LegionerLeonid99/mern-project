// server/tests/members.test.js
//
// SPRINT 5 - Automated tests for the Members page.
//
// Tests existing Sprint 1 and Sprint 2 functionality:
// - Retrieve project members.
// - Invite and remove project members.
// - Change project member roles.
//
// Tests Sprint 3 functionality:
// - Authentication and project membership.
// - Role-Based Access Control (RBAC).
// - Secure invitation creation and cancellation.
// - Invitation acceptance and expiration.
// - Invitation token hashing.
// - Protection of project owners.
// - Prevention of unauthorised membership changes.
//
// Tests Sprint 4 functionality:
// - Saved profile picture integration.
// - Project-specific member activity tracking.
// - Prevention of outdated cached membership information.
//
// Uses mocked database operations and real Express middleware.
// No connection to MongoDB is required.
//
// Run with: node --test tests/members.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');

const User = require('../models/User');
const Project = require('../models/Project');
const ProjectPreference = require('../models/ProjectPreference');
const { Task } = require('../kanban/models');

const {
  attachUser,
  bindUserSession,
} = require('../middleware/auth');

const {
  createInvitationToken,
  hashInvitationToken,
  isValidInvitationToken,
  isInvitationExpired,
  INVITATION_EXPIRY_DAYS,
} = require('../utils/invitationTokens');

const {
  getPermissions,
} = require('../middleware/projectPermissions');

const memberRoutes = require('../routes/memberRoutes');

// SPRINT 5 - Prevent the project invitation acceptance
// endpoint from writing to the real Activity Log database.
const activityLog = require('../utils/activityLog');
const originalLogActivity = activityLog.logActivity;

const loggedActivities = [];

let projectRoutes;

try {
  activityLog.logActivity = (activity) => {
    loggedActivities.push(activity);
    return Promise.resolve();
  };

  projectRoutes = require('../routes/projectRoutes');
} finally {
  activityLog.logActivity = originalLogActivity;
}

// ---- Test data ---------------------------------------------------------

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OWNER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const MEMBER_ID = 'cccccccccccccccccccccccc';
const MANAGER_ID = 'dddddddddddddddddddddddd';
const INVITED_ID = 'eeeeeeeeeeeeeeeeeeeeeeee';

const OWNER_EMAIL = 'owner@example.com';
const MEMBER_EMAIL = 'member@example.com';
const MANAGER_EMAIL = 'manager@example.com';
const INVITED_EMAIL = 'invited@example.com';

const BROWSER_ID = 'members-test-browser';

const JOINED_DATE = '2026-11-17T10:00:00.000Z';
const LAST_ACTIVITY = '2026-11-20T12:00:00.000Z';

const VALID_PICTURE =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';

// ---- Fake database and test server ------------------------------------

// SPRINT 5 - Create isolated project data for every test.
// Preserve the real authentication, project access,
// permissions and membership route handlers.

async function withServer(t, check, options = {}) {
  loggedActivities.length = 0;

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

  t.mock.method(ProjectPreference, 'find', () => ({ lean: async () => [] }));
  t.mock.method(ProjectPreference, 'findOne', () => ({ lean: async () => null }));

  const owner = {
    userId: OWNER_ID,
    name: 'Project Owner',
    email: OWNER_EMAIL,
    username: 'project.owner',
    role: 'owner',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
  };

  const member = {
    userId: MEMBER_ID,
    name: 'Test Member',
    email: MEMBER_EMAIL,
    username: 'test.member',
    role: 'junior developer',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
  };

  const manager = {
    userId: MANAGER_ID,
    name: 'Project Manager',
    email: MANAGER_EMAIL,
    username: 'project.manager',
    role: 'project manager',
    joinedAt: new Date(JOINED_DATE),
    lastActivityAt: new Date(LAST_ACTIVITY),
  };

  const invitedUser = {
    _id: INVITED_ID,
    name: 'Invited User',
    email: INVITED_EMAIL,
  };

  // Select the account performing the membership action.
  const actor = options.actor || 'owner';

  let actorMember = owner;

  if (actor === 'manager') {
    actorMember = manager;
  }

  if (actor === 'member') {
    actorMember = member;
  }

  if (options.role) {
    actorMember.role = options.role;
  }

  const currentUser = actor === 'invited'
    ? { ...invitedUser }
    : {
        _id: actorMember.userId,
        name: actorMember.name,
        email: actorMember.email,
      };

  if (options.wrongAccount) {
    currentUser.email = 'wrong@example.com';
  }

  // Generate a valid authenticated browser session.
  const { token } = bindUserSession(currentUser, {
    remember: true,
    browserId: BROWSER_ID,
  });

  // Generate a real secure invitation for testing.
  const invitation = createInvitationToken();

  const existingInvitation = {
    email: INVITED_EMAIL,
    role: options.invitationRole || 'tester',
    invitedBy: OWNER_ID,
    invitedAt: new Date(),
    tokenHash: invitation.tokenHash,
    expiresAt: options.expiredInvitation
      ? new Date(Date.now() - 60000)
      : invitation.expiresAt,
  };

  if (options.legacyInvitation) {
    delete existingInvitation.tokenHash;
    delete existingInvitation.expiresAt;
  }

  const calls = {
    projectQueries: [],
    invitationQueries: [],
    invitationUpdates: [],
    userQueries: [],
    taskQueries: [],
    activityUpdates: [],
    saves: 0,
  };

  const project = {
    _id: PROJECT_ID,
    name: 'Test Project',
    description: 'Members automated testing.',
    archived: Boolean(options.archived),

    members: [
      owner,
      member,
      manager,
    ],

    invites: options.existingInvitation
      ? [INVITED_EMAIL]
      : [],

    inviteDetails: options.existingInvitation
      ? [existingInvitation]
      : [],

    getTaskStats(counts) {
      return counts || {
        total: 0,
        done: 0,
        overdue: 0,
      };
    },

    canBeDeleted() {
      return false;
    },

    async save() {
      calls.saves += 1;

      if (options.saveError) {
        throw new Error('Simulated project save failure');
      }

      return this;
    },
  };

  if (options.nonMember) {
    project.members = project.members.filter(
      (item) =>
        String(item.userId) !== String(currentUser._id)
    );
  }

  if (options.alreadyJoined) {
    project.members.push({
      userId: INVITED_ID,
      name: invitedUser.name,
      email: INVITED_EMAIL,
      role: 'member',
      joinedAt: new Date(),
    });
  }

  if (options.unlinkedMember) {
    member.userId = null;
  }

  // Fake account profile pictures.
  const accounts = [
    {
      _id: OWNER_ID,
      picture: VALID_PICTURE,
      passwordHash: 'private-password-hash',
    },
    {
      _id: MEMBER_ID,
      picture: '',
    },
    {
      _id: MANAGER_ID,
      picture: '',
    },
  ];

  // ---- Mock authenticated user lookup -------------------------------

  t.mock.method(User, 'findById', (id) => ({
    select: () => ({
      lean: async () =>
        String(id) === String(currentUser._id)
          ? { ...currentUser }
          : null,
    }),
  }));

  // ---- Mock project lookup ------------------------------------------

  t.mock.method(Project, 'findById', (id) => {
    calls.projectQueries.push(String(id));

    const getProject = async () => {
      if (options.projectError) {
        throw new Error('Simulated project lookup failure');
      }

      if (
        options.missingProject ||
        String(id) !== PROJECT_ID
      ) {
        return null;
      }

      return project;
    };

    // Support both:
    // await Project.findById(id)
    // Project.findById(id).select(...).lean()
    return {
      then: (resolve, reject) =>
        getProject().then(resolve, reject),

      select: () => ({
        lean: getProject,
      }),
    };
  });

  // SPRINT 5 - Mock project listing for pending invitations.
  t.mock.method(Project, 'find', () => ({
    sort: async () => {
      if (options.missingProject || project.archived) {
        return [];
      }

      return [project];
    },
  }));

  // ---- Mock account picture lookup ----------------------------------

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

        return accounts.filter(
          (account) =>
            query._id.$in.includes(String(account._id))
        );
      },
    };
  });

  // ---- Mock assigned task checks ------------------------------------

  t.mock.method(Task, 'exists', async (query) => {
    calls.taskQueries.push(query);

    if (options.taskError) {
      throw new Error('Simulated task lookup failure');
    }

    return options.assignedTasks
      ? { _id: '111111111111111111111111' }
      : null;
  });

  // Support the Projects endpoint task statistics query.
  t.mock.method(Task, 'find', () => ({
    select: () => ({
      lean: async () => [],
    }),
    lean: async () => [],
  }));

  // ---- Mock invitation lookup ---------------------------------------

  t.mock.method(Project, 'findOne', (query) => {
    calls.invitationQueries.push(query);

    return {
      select: async () => {
        if (
          options.missingProject ||
          project.archived ||
          String(query._id) !== PROJECT_ID
        ) {
          return null;
        }

        const match = query.inviteDetails?.$elemMatch;

        if (!match) return null;

        const found = project.inviteDetails.some(
          (item) => {
            const hashMatches =
              typeof match.tokenHash === 'string'
                ? item.tokenHash === match.tokenHash
                : Boolean(item.tokenHash);

            return (
              item.email === match.email &&
              match.role.$in.includes(item.role) &&
              new Date(item.expiresAt) >
                match.expiresAt.$gt &&
              hashMatches
            );
          }
        );

        return found ? project : null;
      },
    };
  });

  // ---- Mock atomic invitation updates -------------------------------

  t.mock.method(
    Project,
    'findOneAndUpdate',
    async (query, update, updateOptions) => {
      calls.invitationUpdates.push({
        query,
        update,
        options: updateOptions,
      });

      if (
        options.conflict ||
        project.archived ||
        String(query._id) !== PROJECT_ID
      ) {
        return null;
      }

      // SPRINT 5 - Simulate secure invitation creation
      // using the aggregation update pipeline.
      if (Array.isArray(update)) {
        const changes = update[0].$set;

        const newInvitation =
          changes.inviteDetails.$concatArrays[1]
            .$literal[0];

        project.invites = [
          ...new Set([
            ...project.invites,
            newInvitation.email,
          ]),
        ];

        project.inviteDetails = [
          ...project.inviteDetails.filter(
            (item) =>
              item.email !== newInvitation.email
          ),
          newInvitation,
        ];

        return project;
      }

      // SPRINT 5 - Simulate atomic invitation acceptance.
      if (update.$push?.members) {
        const newMember = update.$push.members;

        project.members.push(newMember);

        project.invites = project.invites.filter(
          (email) => email !== update.$pull.invites
        );

        project.inviteDetails =
          project.inviteDetails.filter(
            (item) =>
              item.email !==
              update.$pull.inviteDetails.email
          );

        return project;
      }

      return null;
    }
  );

  // ---- Mock project member activity tracking ------------------------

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
        throw new Error('Simulated activity failure');
      }

      const target = project.members.find(
        (item) =>
          String(item.userId) ===
          String(query['members.userId'])
      );

      if (
        String(query._id) !== PROJECT_ID ||
        !target
      ) {
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
        };
      }

      const activityTime =
        update.$max?.['members.$.lastActivityAt'];

      if (
        activityTime &&
        (
          !target.lastActivityAt ||
          activityTime > target.lastActivityAt
        )
      ) {
        target.lastActivityAt = activityTime;
      }

      return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
      };
    }
  );

  // ---- Express test application -------------------------------------

  const app = express();

  app.use(express.json());
  app.use(attachUser(User));

  app.use(
    '/api/projects/:projectId/members',
    memberRoutes
  );

  app.use('/api/projects', projectRoutes);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl =
    `http://127.0.0.1:${server.address().port}`;

  // Send authenticated requests to the test application.
  async function request({
    path = '',
    method = 'GET',
    body,
    authenticated = true,
    projectId = PROJECT_ID,
    projectsRoute = false,
    browserId = BROWSER_ID,
  } = {}) {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (authenticated) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Browser-Id'] = browserId;
    }

    const url = projectsRoute
      ? `${baseUrl}/api/projects${path}`
      : `${baseUrl}/api/projects/${projectId}/members${path}`;

    const response = await fetch(url, {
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

  // Reusable invitation creation request.
  function invite(body = {}, extra = {}) {
    return request({
      path: '/invite',
      method: 'POST',
      body: {
        email: INVITED_EMAIL,
        role: 'tester',
        ...body,
      },
      ...extra,
    });
  }

  // Reusable invitation cancellation request.
  function cancelInvitation(email = INVITED_EMAIL) {
    return request({
      path: `/invites/${encodeURIComponent(email)}`,
      method: 'DELETE',
    });
  }

  // Reusable role change request.
  function changeRole(role, email = MEMBER_EMAIL) {
    return request({
      path: `/${encodeURIComponent(email)}`,
      method: 'PATCH',
      body: { role },
    });
  }

  // Reusable member removal request.
  function removeMember(email = MEMBER_EMAIL) {
    return request({
      path: `/${encodeURIComponent(email)}`,
      method: 'DELETE',
    });
  }

  // Reusable invitation acceptance request.
  function acceptInvitation(body = {
    token: invitation.token,
  }, extra = {}) {
    return request({
      path: `/${PROJECT_ID}/accept-invitation`,
      projectsRoute: true,
      method: 'POST',
      body,
      ...extra,
    });
  }

  try {
    await check({
      request,
      invite,
      cancelInvitation,
      changeRole,
      removeMember,
      acceptInvitation,
      invitation,
      project,
      owner,
      member,
      manager,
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

// ---- Members list -----------------------------------------------------

test('members: retrieves all project members', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.length, 3);
  });
});

test('members: returns correct membership information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    const member = result.body.data.find(
      (item) => item.email === MEMBER_EMAIL
    );

    assert.equal(member.name, 'Test Member');
    assert.equal(member.userId, MEMBER_ID);
    assert.equal(member.id, MEMBER_EMAIL);
    assert.equal(member.username, 'test.member');
    assert.equal(member.role, 'junior developer');
    assert.equal(member.joinedAt, JOINED_DATE);
  });
});

test('members: identifies the authenticated project member', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      result.body.meta.currentMember.email,
      OWNER_EMAIL
    );

    assert.equal(
      result.body.meta.currentMember.role,
      'owner'
    );
  });
});

test('members: returns saved account profile pictures', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    const owner = result.body.data.find(
      (item) => item.email === OWNER_EMAIL
    );

    assert.equal(owner.picture, VALID_PICTURE);
  });
});

test('members: returns empty pictures for members without saved images', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    const member = result.body.data.find(
      (item) => item.email === MEMBER_EMAIL
    );

    assert.equal(member.picture, '');
  });
});

test('members: retrieves pictures using linked account IDs', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(calls.userQueries.length, 1);

    assert.deepEqual(
      calls.userQueries[0].query._id.$in,
      [OWNER_ID, MEMBER_ID, MANAGER_ID]
    );

    assert.deepEqual(
      calls.userQueries[0].projection,
      { _id: 1, picture: 1 }
    );
  });
});

test('members: includes the current member saved picture', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      result.body.meta.currentMember.picture,
      VALID_PICTURE
    );
  });
});

test('members: handles unlinked member accounts', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 200);

      const member = result.body.data.find(
        (item) => item.email === MEMBER_EMAIL
      );

      assert.equal(member.userId, null);
      assert.equal(member.picture, '');

      assert.equal(
        calls.userQueries[0].query._id.$in
          .includes(MEMBER_ID),
        false
      );
    },
    { unlinkedMember: true }
  );
});

test('members: retrieves updated profile pictures', async (t) => {
  await withServer(
    t,
    async ({ request, accounts }) => {
      const before = await request();

      assert.equal(before.status, 200);

      assert.equal(
        before.body.meta.currentMember.picture,
        VALID_PICTURE
      );

      accounts[0].picture = '';

      const after = await request();

      assert.equal(after.status, 200);

      assert.equal(
        after.body.meta.currentMember.picture,
        ''
      );
    }
  );
});

test('members: does not expose private account information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      JSON.stringify(result.body)
        .includes('private-password-hash'),
      false
    );

    for (const member of result.body.data) {
      assert.equal(
        Object.hasOwn(member, 'passwordHash'),
        false
      );

      assert.equal(
        Object.hasOwn(member, 'resetPasswordToken'),
        false
      );
    }
  });
});

test('members: prevents caching of membership information', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      result.headers.get('cache-control'),
      'no-store'
    );
  });
});

// ---- Authentication and project access -------------------------------

test('members: rejects unauthenticated requests', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      authenticated: false,
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.ok, false);
    assert.equal(calls.projectQueries.length, 0);
  });
});

test('members: rejects a session from another browser', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request({
      browserId: 'different-browser',
    });

    assert.equal(result.status, 401);
  });
});

test('members: rejects users outside the project', async (t) => {
  await withServer(
    t,
    async ({ request, calls }) => {
      const result = await request();

      assert.equal(result.status, 403);
      assert.equal(calls.userQueries.length, 0);
      assert.equal(calls.activityUpdates.length, 0);
    },
    { nonMember: true }
  );
});

test('members: rejects invalid project IDs', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request({
      projectId: 'invalid-project-id',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.projectQueries.length, 0);
  });
});

test('members: handles missing projects', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 404);
      assert.equal(result.body.error, 'Project not found.');
    },
    { missingProject: true }
  );
});

test('members: rejects unknown project roles', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 403);
    },
    { role: 'unknown-role' }
  );
});

// ---- SPRINT 3 - Role-Based Access Control -----------------------------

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
  test(`members: returns correct permissions for ${role}`, async (t) => {
    await withServer(
      t,
      async ({ request }) => {
        const result = await request();

        assert.equal(result.status, 200);

        assert.deepEqual(
          result.body.meta.permissions,
          getPermissions(role)
        );

        assert.ok(
          result.body.meta.permissions
            .includes('view_members')
        );
      },
      { role }
    );
  });
}

test('members: owner can manage invitations, roles and removals', async (t) => {
  await withServer(t, async ({ request }) => {
    const result = await request();
    const permissions = result.body.meta.permissions;

    assert.equal(result.status, 200);
    assert.ok(permissions.includes('invite_members'));
    assert.ok(permissions.includes('change_roles'));
    assert.ok(permissions.includes('remove_members'));
  });
});

test('members: project manager cannot change member roles', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();
      const permissions = result.body.meta.permissions;

      assert.equal(result.status, 200);
      assert.ok(permissions.includes('invite_members'));
      assert.ok(permissions.includes('remove_members'));

      assert.equal(
        permissions.includes('change_roles'),
        false
      );
    },
    { actor: 'manager' }
  );
});

test('members: observers have read-only permissions', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);

      assert.deepEqual(
        result.body.meta.permissions,
        [
          'view_project',
          'view_members',
          'view_tasks',
        ]
      );
    },
    {
      actor: 'member',
      role: 'observer',
    }
  );
});

// ---- SPRINT 3 - Secure invitation token utilities ---------------------

test('invitation token: generates a valid 64-character token', () => {
  const invitation = createInvitationToken();

  assert.equal(invitation.token.length, 64);
  assert.equal(
    isValidInvitationToken(invitation.token),
    true
  );
});

test('invitation token: generates unique tokens', () => {
  const first = createInvitationToken();
  const second = createInvitationToken();

  assert.notEqual(first.token, second.token);
  assert.notEqual(first.tokenHash, second.tokenHash);
});

test('invitation token: hashes the original token', () => {
  const invitation = createInvitationToken();

  assert.notEqual(
    invitation.token,
    invitation.tokenHash
  );

  assert.equal(
    invitation.tokenHash,
    hashInvitationToken(invitation.token)
  );
});

test('invitation token: expires after seven days', () => {
  const before = Date.now();
  const invitation = createInvitationToken();
  const after = Date.now();

  const duration =
    7 * 24 * 60 * 60 * 1000;

  assert.equal(INVITATION_EXPIRY_DAYS, 7);

  assert.ok(
    invitation.expiresAt.getTime() >= before + duration
  );

  assert.ok(
    invitation.expiresAt.getTime() <= after + duration
  );
});

test('invitation token: recognises active invitations', () => {
  const invitation = createInvitationToken();

  assert.equal(
    isInvitationExpired(invitation.expiresAt),
    false
  );
});

test('invitation token: recognises expired invitations', () => {
  assert.equal(
    isInvitationExpired(
      new Date(Date.now() - 1000)
    ),
    true
  );
});

test('invitation token: treats missing expiry dates as expired', () => {
  assert.equal(isInvitationExpired(null), true);
});

test('invitation token: rejects invalid expiry dates', () => {
  assert.equal(
    isInvitationExpired('invalid-date'),
    true
  );
});

test('invitation token: rejects malformed tokens', () => {
  const invalidTokens = [
    '',
    null,
    undefined,
    12345,
    'invalid-token',
    'a'.repeat(63),
    'a'.repeat(65),
    'z'.repeat(64),
  ];

  for (const token of invalidTokens) {
    assert.equal(
      isValidInvitationToken(token),
      false
    );
  }
});

// ---- Secure invitation creation --------------------------------------

test('members invite: owner creates a secure invitation', async (t) => {
  await withServer(t, async ({ invite, project }) => {
    const result = await invite();

    assert.equal(result.status, 201);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.data.email, INVITED_EMAIL);
    assert.equal(result.body.data.role, 'tester');
    assert.equal(result.body.data.status, 'pending');
    assert.equal(result.body.data.projectId, PROJECT_ID);
    assert.equal(project.inviteDetails.length, 1);
  });
});

test('members invite: normalises email and role values', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite({
      email: '  INVITED@EXAMPLE.COM  ',
      role: '  TESTER  ',
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.data.email, INVITED_EMAIL);
    assert.equal(result.body.data.role, 'tester');
  });
});

test('members invite: returns a valid private invitation token', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite();

    assert.equal(result.status, 201);

    assert.equal(
      isValidInvitationToken(result.body.data.token),
      true
    );
  });
});

test('members invite: stores the token hash instead of the original token', async (t) => {
  await withServer(t, async ({ invite, project }) => {
    const result = await invite();

    assert.equal(result.status, 201);

    const stored = project.inviteDetails[0];

    assert.equal(
      stored.tokenHash,
      hashInvitationToken(result.body.data.token)
    );

    assert.equal(
      Object.hasOwn(stored, 'token'),
      false
    );

    assert.notEqual(
      stored.tokenHash,
      result.body.data.token
    );
  });
});

test('members invite: does not expose the stored token hash', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite();

    assert.equal(result.status, 201);

    assert.equal(
      Object.hasOwn(result.body.data, 'tokenHash'),
      false
    );
  });
});

test('members invite: records the authenticated inviter', async (t) => {
  await withServer(t, async ({ invite, project }) => {
    const result = await invite();

    assert.equal(result.status, 201);

    assert.equal(
      project.inviteDetails[0].invitedBy,
      OWNER_ID
    );
  });
});

test('members invite: uses an atomic database update', async (t) => {
  await withServer(t, async ({ invite, calls }) => {
    const result = await invite();

    assert.equal(result.status, 201);
    assert.equal(calls.invitationUpdates.length, 1);

    const operation = calls.invitationUpdates[0];

    assert.ok(Array.isArray(operation.update));
    assert.equal(operation.options.updatePipeline, true);
    assert.equal(operation.options.returnDocument, 'after');

    assert.equal(
      operation.query.members.$elemMatch.userId,
      OWNER_ID
    );

    assert.equal(
      operation.query.members.$elemMatch.role,
      'owner'
    );

    assert.deepEqual(
      operation.query['members.email'],
      { $ne: INVITED_EMAIL }
    );
  });
});

test('members invite: prevents caching of invitation tokens', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite();

    assert.equal(result.status, 201);

    assert.equal(
      result.headers.get('cache-control'),
      'no-store'
    );
  });
});

test('members invite: rejects invalid email addresses', async (t) => {
  await withServer(t, async ({ invite, calls }) => {
    const result = await invite({
      email: 'invalid-email',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.invitationUpdates.length, 0);
  });
});

test('members invite: rejects missing email addresses', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite({
      email: '',
    });

    assert.equal(result.status, 400);
  });
});

test('members invite: rejects invalid roles', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite({
      role: 'invalid-role',
    });

    assert.equal(result.status, 400);
  });
});

test('members invite: prevents assigning the owner role', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite({
      role: 'owner',
    });

    assert.equal(result.status, 400);
  });
});

test('members invite: rejects existing project members', async (t) => {
  await withServer(t, async ({ invite, calls }) => {
    const result = await invite({
      email: MEMBER_EMAIL,
    });

    assert.equal(result.status, 409);
    assert.equal(calls.invitationUpdates.length, 0);
  });
});

test('members invite: rejects duplicate active invitations', async (t) => {
  await withServer(
    t,
    async ({ invite, calls }) => {
      const result = await invite();

      assert.equal(result.status, 409);
      assert.equal(calls.invitationUpdates.length, 0);
    },
    { existingInvitation: true }
  );
});

test('members invite: allows expired invitations to be reissued', async (t) => {
  await withServer(
    t,
    async ({ invite, project, invitation }) => {
      const result = await invite();

      assert.equal(result.status, 201);
      assert.equal(result.body.data.reissued, true);
      assert.equal(project.inviteDetails.length, 1);

      assert.notEqual(
        project.inviteDetails[0].tokenHash,
        invitation.tokenHash
      );
    },
    {
      existingInvitation: true,
      expiredInvitation: true,
    }
  );
});

test('members invite: allows legacy invitations to be reissued', async (t) => {
  await withServer(
    t,
    async ({ invite, project }) => {
      const result = await invite();

      assert.equal(result.status, 201);
      assert.equal(result.body.data.reissued, true);
      assert.equal(project.inviteDetails.length, 1);
      assert.ok(project.inviteDetails[0].tokenHash);
    },
    {
      existingInvitation: true,
      legacyInvitation: true,
    }
  );
});

test('members invite: rejects invitations to archived projects', async (t) => {
  await withServer(
    t,
    async ({ invite }) => {
      const result = await invite();

      assert.equal(result.status, 409);
    },
    { archived: true }
  );
});

test('members invite: project manager can invite contributors', async (t) => {
  await withServer(
    t,
    async ({ invite }) => {
      const result = await invite({
        role: 'junior developer',
      });

      assert.equal(result.status, 201);
    },
    { actor: 'manager' }
  );
});

test('members invite: project manager cannot invite another project manager', async (t) => {
  await withServer(
    t,
    async ({ invite }) => {
      const result = await invite({
        role: 'project manager',
      });

      assert.equal(result.status, 403);
    },
    { actor: 'manager' }
  );
});

test('members invite: owner can invite a project manager', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite({
      role: 'project manager',
    });

    assert.equal(result.status, 201);
  });
});

test('members invite: manager cannot replace protected invitations', async (t) => {
  await withServer(
    t,
    async ({ invite, calls }) => {
      const result = await invite();

      assert.equal(result.status, 403);
      assert.equal(calls.invitationUpdates.length, 0);
    },
    {
      actor: 'manager',
      existingInvitation: true,
      expiredInvitation: true,
      invitationRole: 'project manager',
    }
  );
});

test('members invite: rejects contributor invitation attempts', async (t) => {
  await withServer(
    t,
    async ({ invite }) => {
      const result = await invite();

      assert.equal(result.status, 403);
    },
    { actor: 'member' }
  );
});

test('members invite: rejects observer invitation attempts', async (t) => {
  await withServer(
    t,
    async ({ invite }) => {
      const result = await invite();

      assert.equal(result.status, 403);
    },
    {
      actor: 'member',
      role: 'observer',
    }
  );
});

test('members invite: rejects unauthenticated invitation attempts', async (t) => {
  await withServer(t, async ({ invite }) => {
    const result = await invite(
      {},
      { authenticated: false }
    );

    assert.equal(result.status, 401);
  });
});

test('members invite: handles conflicting invitation updates', async (t) => {
  await withServer(
    t,
    async ({ invite, project }) => {
      const result = await invite();

      assert.equal(result.status, 409);
      assert.equal(project.inviteDetails.length, 0);
    },
    { conflict: true }
  );
});

// ---- Pending invitations ---------------------------------------------

test('pending invitations: owner can retrieve invitation information', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        projectsRoute: true,
      });

      assert.equal(result.status, 200);

      const project = result.body.data[0];

      assert.equal(project.inviteDetails.length, 1);

      assert.equal(
        project.inviteDetails[0].email,
        INVITED_EMAIL
      );

      assert.equal(
        project.inviteDetails[0].status,
        'pending'
      );
    },
    { existingInvitation: true }
  );
});

test('pending invitations: does not expose invitation token hashes', async (t) => {
  await withServer(
    t,
    async ({ request, invitation }) => {
      const result = await request({
        projectsRoute: true,
      });

      assert.equal(result.status, 200);

      assert.equal(
        JSON.stringify(result.body)
          .includes(invitation.tokenHash),
        false
      );
    },
    { existingInvitation: true }
  );
});

test('pending invitations: identifies expired invitations', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        projectsRoute: true,
      });

      assert.equal(result.status, 200);

      assert.equal(
        result.body.data[0].inviteDetails[0].status,
        'expired'
      );
    },
    {
      existingInvitation: true,
      expiredInvitation: true,
    }
  );
});

test('pending invitations: hides invitation information from contributors', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        projectsRoute: true,
      });

      assert.equal(result.status, 200);
      assert.deepEqual(result.body.data[0].invites, []);
      assert.deepEqual(result.body.data[0].inviteDetails, []);
    },
    {
      actor: 'member',
      existingInvitation: true,
    }
  );
});

test('pending invitations: hides invitation information from observers', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request({
        projectsRoute: true,
      });

      assert.equal(result.status, 200);
      assert.deepEqual(result.body.data[0].inviteDetails, []);
    },
    {
      actor: 'member',
      role: 'observer',
      existingInvitation: true,
    }
  );
});

// ---- Invitation cancellation -----------------------------------------

test('invitation cancellation: owner cancels an existing invitation', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation, project, calls }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.cancelled, true);
      assert.deepEqual(project.invites, []);
      assert.deepEqual(project.inviteDetails, []);
      assert.equal(calls.saves, 1);
    },
    { existingInvitation: true }
  );
});

test('invitation cancellation: allows expired invitations to be cancelled', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 200);
    },
    {
      existingInvitation: true,
      expiredInvitation: true,
    }
  );
});

test('invitation cancellation: rejects missing invitations', async (t) => {
  await withServer(t, async ({ cancelInvitation }) => {
    const result = await cancelInvitation();

    assert.equal(result.status, 404);
  });
});

test('invitation cancellation: manager can cancel contributor invitations', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 200);
    },
    {
      actor: 'manager',
      existingInvitation: true,
    }
  );
});

test('invitation cancellation: manager cannot cancel protected invitations', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation, project }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 403);
      assert.equal(project.inviteDetails.length, 1);
    },
    {
      actor: 'manager',
      existingInvitation: true,
      invitationRole: 'project manager',
    }
  );
});

test('invitation cancellation: contributors cannot cancel invitations', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 403);
    },
    {
      actor: 'member',
      existingInvitation: true,
    }
  );
});

test('invitation cancellation: does not remove existing project members', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation, project }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 200);
      assert.equal(project.members.length, 3);
    },
    { existingInvitation: true }
  );
});

// ---- Secure invitation acceptance ------------------------------------

test('invitation acceptance: invited account joins successfully', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);
      assert.equal(result.body.ok, true);
      assert.equal(result.body.data.projectId, PROJECT_ID);
      assert.equal(result.body.data.projectName, 'Test Project');
      assert.equal(project.members.length, 4);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: assigns the correct account and invited role', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);

      const member = project.members.find(
        (item) => item.userId === INVITED_ID
      );

      assert.equal(member.email, INVITED_EMAIL);
      assert.equal(member.name, 'Invited User');
      assert.equal(member.role, 'tester');
      assert.ok(member.joinedAt instanceof Date);
      assert.ok(member.lastActivityAt instanceof Date);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: returns the correct role permissions', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);

      assert.deepEqual(
        result.body.data.permissions,
        getPermissions('tester')
      );
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: removes the accepted pending invitation', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);
      assert.deepEqual(project.invites, []);
      assert.deepEqual(project.inviteDetails, []);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: prevents invitation token reuse', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const first = await acceptInvitation();
      const second = await acceptInvitation();

      assert.equal(first.status, 200);
      assert.equal(second.status, 400);
      assert.equal(project.members.length, 4);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: rejects the wrong signed-in account', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 400);
      assert.equal(project.members.length, 3);
      assert.equal(project.inviteDetails.length, 1);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      wrongAccount: true,
    }
  );
});

test('invitation acceptance: rejects expired invitations', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 400);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      expiredInvitation: true,
    }
  );
});

test('invitation acceptance: rejects incorrect invitation tokens', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation({
        token: 'f'.repeat(64),
      });

      assert.equal(result.status, 400);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: rejects malformed invitation tokens', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, calls }) => {
      const result = await acceptInvitation({
        token: 'invalid-token',
      });

      assert.equal(result.status, 400);
      assert.equal(calls.invitationQueries.length, 0);
    },
    { actor: 'invited' }
  );
});

test('invitation acceptance: rejects missing invitation tokens', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation({});

      assert.equal(result.status, 400);
    },
    { actor: 'invited' }
  );
});

test('invitation acceptance: rejects archived projects', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 400);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      archived: true,
    }
  );
});

test('invitation acceptance: prevents duplicate memberships', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 409);
      assert.equal(project.members.length, 4);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      alreadyJoined: true,
    }
  );
});

test('invitation acceptance: rejects unauthenticated users', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, invitation }) => {
      const result = await acceptInvitation(
        { token: invitation.token },
        { authenticated: false }
      );

      assert.equal(result.status, 401);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: handles conflicting membership updates', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, project }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 409);
      assert.equal(project.members.length, 3);
      assert.equal(project.inviteDetails.length, 1);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      conflict: true,
    }
  );
});

test('invitation acceptance: supports authorised inbox acceptance', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation({
        source: 'inbox',
      });

      assert.equal(result.status, 200);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: rejects legacy invitations without secure tokens', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation({
        source: 'inbox',
      });

      assert.equal(result.status, 400);
    },
    {
      actor: 'invited',
      existingInvitation: true,
      legacyInvitation: true,
    }
  );
});

test('invitation acceptance: prevents caching of acceptance responses', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);

      assert.equal(
        result.headers.get('cache-control'),
        'no-store'
      );
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: uses an atomic membership update', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation, calls, invitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);
      assert.equal(calls.invitationUpdates.length, 1);

      const operation = calls.invitationUpdates[0];

      assert.deepEqual(
        operation.query['members.email'],
        { $ne: INVITED_EMAIL }
      );

      assert.deepEqual(
        operation.query['members.userId'],
        { $ne: INVITED_ID }
      );

      assert.equal(
        operation.query.inviteDetails.$elemMatch.tokenHash,
        invitation.tokenHash
      );

      assert.equal(
        operation.update.$push.members.userId,
        INVITED_ID
      );

      assert.equal(operation.options.runValidators, true);
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

test('invitation acceptance: records the membership event in the activity log', async (t) => {
  await withServer(
    t,
    async ({ acceptInvitation }) => {
      const result = await acceptInvitation();

      assert.equal(result.status, 200);
      assert.equal(loggedActivities.length, 1);

      assert.equal(
        loggedActivities[0].verb,
        'joined_project'
      );

      assert.equal(
        loggedActivities[0].actorEmail,
        INVITED_EMAIL
      );

      assert.equal(
        loggedActivities[0].inviterEmail,
        OWNER_EMAIL
      );
    },
    {
      actor: 'invited',
      existingInvitation: true,
    }
  );
});

// ---- Member role changes ---------------------------------------------

test('member roles: owner changes a member role successfully', async (t) => {
  await withServer(
    t,
    async ({ changeRole, member, calls }) => {
      const result = await changeRole('tester');

      assert.equal(result.status, 200);
      assert.equal(result.body.data.role, 'tester');
      assert.equal(member.role, 'tester');
      assert.equal(calls.saves, 1);
    }
  );
});

test('member roles: normalises role values', async (t) => {
  await withServer(t, async ({ changeRole }) => {
    const result = await changeRole('  UI DESIGNER  ');

    assert.equal(result.status, 200);
    assert.equal(result.body.data.role, 'ui designer');
  });
});

test('member roles: rejects invalid roles', async (t) => {
  await withServer(t, async ({ changeRole, calls }) => {
    const result = await changeRole('invalid-role');

    assert.equal(result.status, 400);
    assert.equal(calls.saves, 0);
  });
});

test('member roles: rejects missing roles', async (t) => {
  await withServer(t, async ({ changeRole }) => {
    const result = await changeRole('');

    assert.equal(result.status, 400);
  });
});

test('member roles: prevents assigning the owner role', async (t) => {
  await withServer(t, async ({ changeRole }) => {
    const result = await changeRole('owner');

    assert.equal(result.status, 400);
  });
});

test('member roles: protects the existing project owner', async (t) => {
  await withServer(t, async ({ changeRole, owner }) => {
    const result = await changeRole(
      'tester',
      OWNER_EMAIL
    );

    assert.equal(result.status, 403);
    assert.equal(owner.role, 'owner');
  });
});

test('member roles: rejects role changes for missing members', async (t) => {
  await withServer(t, async ({ changeRole }) => {
    const result = await changeRole(
      'tester',
      'missing@example.com'
    );

    assert.equal(result.status, 404);
  });
});

test('member roles: project managers cannot change roles', async (t) => {
  await withServer(
    t,
    async ({ changeRole }) => {
      const result = await changeRole('tester');

      assert.equal(result.status, 403);
    },
    { actor: 'manager' }
  );
});

test('member roles: contributors cannot change roles', async (t) => {
  await withServer(
    t,
    async ({ changeRole }) => {
      const result = await changeRole('tester');

      assert.equal(result.status, 403);
    },
    { actor: 'member' }
  );
});

test('member roles: observers cannot change roles', async (t) => {
  await withServer(
    t,
    async ({ changeRole }) => {
      const result = await changeRole('tester');

      assert.equal(result.status, 403);
    },
    {
      actor: 'member',
      role: 'observer',
    }
  );
});

test('member roles: preserves the member profile picture after a role change', async (t) => {
  await withServer(
    t,
    async ({ changeRole, accounts }) => {
      const account = accounts.find(
        (item) => item._id === MEMBER_ID
      );

      account.picture = VALID_PICTURE;

      const result = await changeRole('tester');

      assert.equal(result.status, 200);
      assert.equal(result.body.data.picture, VALID_PICTURE);
    }
  );
});

test('member roles: prevents caching of updated member information', async (t) => {
  await withServer(t, async ({ changeRole }) => {
    const result = await changeRole('tester');

    assert.equal(result.status, 200);

    assert.equal(
      result.headers.get('cache-control'),
      'no-store'
    );
  });
});

// ---- Member removal ---------------------------------------------------

test('member removal: owner removes a member successfully', async (t) => {
  await withServer(
    t,
    async ({ removeMember, project, calls }) => {
      const result = await removeMember();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.removed, true);
      assert.equal(result.body.data.email, MEMBER_EMAIL);
      assert.equal(project.members.length, 2);
      assert.equal(calls.saves, 1);
    }
  );
});

test('member removal: preserves other project members', async (t) => {
  await withServer(
    t,
    async ({ removeMember, project }) => {
      const result = await removeMember();

      assert.equal(result.status, 200);

      assert.deepEqual(
        project.members.map((item) => item.email),
        [OWNER_EMAIL, MANAGER_EMAIL]
      );
    }
  );
});

test('member removal: protects the project owner', async (t) => {
  await withServer(t, async ({ removeMember, project }) => {
    const result = await removeMember(OWNER_EMAIL);

    assert.equal(result.status, 403);
    assert.equal(project.members.length, 3);
  });
});

test('member removal: rejects missing members', async (t) => {
  await withServer(t, async ({ removeMember }) => {
    const result = await removeMember(
      'missing@example.com'
    );

    assert.equal(result.status, 404);
  });
});

test('member removal: prevents removing members with assigned tasks', async (t) => {
  await withServer(
    t,
    async ({ removeMember, project, calls }) => {
      const result = await removeMember();

      assert.equal(result.status, 409);
      assert.equal(project.members.length, 3);
      assert.equal(calls.saves, 0);
    },
    { assignedTasks: true }
  );
});

test('member removal: checks assigned tasks within the correct project', async (t) => {
  await withServer(
    t,
    async ({ removeMember, calls }) => {
      const result = await removeMember();

      assert.equal(result.status, 200);

      assert.deepEqual(
        calls.taskQueries[0],
        {
          projectId: PROJECT_ID,
          assigneeUserId: {
            $in: [
              MEMBER_ID,
              MEMBER_EMAIL,
              'Test Member',
            ],
          },
        }
      );
    }
  );
});

test('member removal: manager can remove a contributor', async (t) => {
  await withServer(
    t,
    async ({ removeMember }) => {
      const result = await removeMember();

      assert.equal(result.status, 200);
    },
    { actor: 'manager' }
  );
});

test('member removal: manager cannot remove another project manager', async (t) => {
  await withServer(
    t,
    async ({ removeMember, project }) => {
      // Add a second manager to the fake project.
      project.members.push({
        userId: 'ffffffffffffffffffffffff',
        name: 'Second Manager',
        email: 'second.manager@example.com',
        role: 'project manager',
      });

      const result = await removeMember(
        'second.manager@example.com'
      );

      assert.equal(result.status, 403);
      assert.equal(project.members.length, 4);
    },
    { actor: 'manager' }
  );
});

test('member removal: contributors cannot remove project members', async (t) => {
  await withServer(
    t,
    async ({ removeMember }) => {
      const result = await removeMember(MANAGER_EMAIL);

      assert.equal(result.status, 403);
    },
    { actor: 'member' }
  );
});

test('member removal: observers cannot remove project members', async (t) => {
  await withServer(
    t,
    async ({ removeMember }) => {
      const result = await removeMember(MANAGER_EMAIL);

      assert.equal(result.status, 403);
    },
    {
      actor: 'member',
      role: 'observer',
    }
  );
});

test('member removal: owner cannot remove themselves', async (t) => {
  await withServer(t, async ({ removeMember }) => {
    const result = await removeMember(OWNER_EMAIL);

    assert.equal(result.status, 403);
  });
});

test('member removal: manager cannot remove themselves', async (t) => {
  await withServer(
    t,
    async ({ removeMember }) => {
      const result = await removeMember(MANAGER_EMAIL);

      assert.equal(result.status, 403);
    },
    { actor: 'manager' }
  );
});

// ---- SPRINT 4 - Member activity tracking ------------------------------

test('members activity: records authorised Members page visits', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(calls.activityUpdates.length, 1);

    assert.deepEqual(
      calls.activityUpdates[0].query,
      {
        _id: PROJECT_ID,
        'members.userId': OWNER_ID,
      }
    );
  });
});

test('members activity: records successful invitation creation', async (t) => {
  await withServer(t, async ({ invite, calls }) => {
    const result = await invite();

    assert.equal(result.status, 201);
    assert.equal(calls.activityUpdates.length, 1);
  });
});

test('members activity: records successful invitation cancellation', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation, calls }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 200);
      assert.equal(calls.activityUpdates.length, 1);
    },
    { existingInvitation: true }
  );
});

test('members activity: records successful role changes', async (t) => {
  await withServer(t, async ({ changeRole, calls }) => {
    const result = await changeRole('tester');

    assert.equal(result.status, 200);
    assert.equal(calls.activityUpdates.length, 1);
  });
});

test('members activity: records successful member removal', async (t) => {
  await withServer(t, async ({ removeMember, calls }) => {
    const result = await removeMember();

    assert.equal(result.status, 200);
    assert.equal(calls.activityUpdates.length, 1);
  });
});

test('members activity: updates only the authenticated member', async (t) => {
  await withServer(
    t,
    async ({ request, owner, member, manager }) => {
      const originalMemberActivity =
        member.lastActivityAt.getTime();

      const originalManagerActivity =
        manager.lastActivityAt.getTime();

      const originalOwnerActivity =
        owner.lastActivityAt.getTime();

      const result = await request();

      assert.equal(result.status, 200);

      assert.ok(
        owner.lastActivityAt.getTime() >
          originalOwnerActivity
      );

      assert.equal(
        member.lastActivityAt.getTime(),
        originalMemberActivity
      );

      assert.equal(
        manager.lastActivityAt.getTime(),
        originalManagerActivity
      );
    }
  );
});

test('members activity: does not record rejected invitation attempts', async (t) => {
  await withServer(t, async ({ invite, calls }) => {
    const result = await invite({
      email: 'invalid-email',
    });

    assert.equal(result.status, 400);
    assert.equal(calls.activityUpdates.length, 0);
  });
});

test('members activity: does not record rejected role changes', async (t) => {
  await withServer(t, async ({ changeRole, calls }) => {
    const result = await changeRole('owner');

    assert.equal(result.status, 400);
    assert.equal(calls.activityUpdates.length, 0);
  });
});

test('members activity: does not record rejected member removals', async (t) => {
  await withServer(t, async ({ removeMember, calls }) => {
    const result = await removeMember(OWNER_EMAIL);

    assert.equal(result.status, 403);
    assert.equal(calls.activityUpdates.length, 0);
  });
});

test('members activity: preserves the project updatedAt timestamp', async (t) => {
  await withServer(t, async ({ request, calls }) => {
    const result = await request();

    assert.equal(result.status, 200);

    assert.equal(
      calls.activityUpdates[0].options.timestamps,
      false
    );
  });
});

test('members activity: page remains available if activity tracking fails', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.length, 3);
    },
    { activityError: true }
  );
});

// ---- Error handling ---------------------------------------------------

test('members errors: handles project lookup failures', async (t) => {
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
    { projectError: true }
  );
});

test('members errors: handles profile picture lookup failures', async (t) => {
  await withServer(
    t,
    async ({ request }) => {
      const result = await request();

      assert.equal(result.status, 500);
      assert.equal(result.body.ok, false);
    },
    { pictureError: true }
  );
});

test('members errors: handles failed role saves', async (t) => {
  await withServer(
    t,
    async ({ changeRole, calls }) => {
      const result = await changeRole('tester');

      assert.equal(result.status, 500);
      assert.equal(calls.activityUpdates.length, 0);
    },
    { saveError: true }
  );
});

test('members errors: handles failed member removal saves', async (t) => {
  await withServer(
    t,
    async ({ removeMember, calls }) => {
      const result = await removeMember();

      assert.equal(result.status, 500);
      assert.equal(calls.activityUpdates.length, 0);
    },
    { saveError: true }
  );
});

test('members errors: handles assigned task lookup failures', async (t) => {
  await withServer(
    t,
    async ({ removeMember, calls }) => {
      const result = await removeMember();

      assert.equal(result.status, 500);
      assert.equal(calls.saves, 0);
      assert.equal(calls.activityUpdates.length, 0);
    },
    { taskError: true }
  );
});

test('members errors: handles failed invitation cancellation saves', async (t) => {
  await withServer(
    t,
    async ({ cancelInvitation, calls }) => {
      const result = await cancelInvitation();

      assert.equal(result.status, 500);
      assert.equal(calls.activityUpdates.length, 0);
    },
    {
      existingInvitation: true,
      saveError: true,
    }
  );
});