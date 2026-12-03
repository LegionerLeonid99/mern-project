// server/tests/projectAccessMiddleware.test.js
// SPRINT 6 - Project membership access middleware tests.
// - Aiysha Asif
//
// Tests authentication, project ID validation, membership access,
// legacy email matching, cross-project isolation and error handling.
//
// Database operations are mocked to avoid requiring a live database.

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Project = require('../models/Project');

const {
  requireProjectMember,
} = require('../middleware/projectAccess');

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const OTHER_USER_ID = 'cccccccccccccccccccccccc';
const OTHER_PROJECT_ID = 'dddddddddddddddddddddddd';

const USER_EMAIL = 'member@example.com';

// ---- SPRINT 6 - Test helpers ----------------------------------------

function createRequest() {
  return {
    user: {
      _id: USER_ID,
      email: USER_EMAIL,
    },
    params: {
      projectId: PROJECT_ID,
    },
  };
}

function createMember(overrides = {}) {
  return {
    userId: USER_ID,
    email: USER_EMAIL,
    role: 'junior developer',
    ...overrides,
  };
}

function createProject(members = []) {
  return {
    _id: PROJECT_ID,
    name: 'Test Project',
    members,
  };
}

// Simulate the Express request, response and next function.
async function runMiddleware(req) {
  let statusCode = 200;
  let responseBody;
  const nextCalls = [];

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },

    json(body) {
      responseBody = body;
      return this;
    },
  };

  function next(error) {
    nextCalls.push(error);
  }

  await requireProjectMember(req, res, next);

  return {
    req,
    statusCode,
    responseBody,
    nextCalls,
  };
}

// Verify that rejected requests cannot continue to protected routes.
function assertDenied(result, statusCode, message) {
  assert.equal(result.statusCode, statusCode);

  assert.deepEqual(result.responseBody, {
    ok: false,
    error: message,
  });

  assert.equal(result.nextCalls.length, 0);
  assert.equal(result.req.project, undefined);
  assert.equal(result.req.currentMember, undefined);
}

// Verify that authorised requests receive the correct membership.
function assertAllowed(result, project, member) {
  assert.equal(result.statusCode, 200);
  assert.equal(result.responseBody, undefined);
  assert.deepEqual(result.nextCalls, [undefined]);

  assert.strictEqual(result.req.project, project);
  assert.strictEqual(result.req.currentMember, member);
}

// ---- SPRINT 6 - Authentication --------------------------------------

const INVALID_USERS = [
  ['missing user', undefined],
  ['null user', null],
  ['missing user ID', {}],
  ['null user ID', { _id: null }],
  ['empty user ID', { _id: '' }],
];

for (const [description, user] of INVALID_USERS) {
  test(`access: rejects ${description}`, async (t) => {
    const find = t.mock.method(
      Project,
      'findById',
      async () => null
    );

    const req = createRequest();
    req.user = user;

    const result = await runMiddleware(req);

    assertDenied(
      result,
      401,
      'Please sign in first.'
    );

    assert.equal(find.mock.callCount(), 0);
  });
}

// ---- SPRINT 6 - Project ID validation -------------------------------

const INVALID_PROJECT_IDS = [
  ['undefined', undefined],
  ['null', null],
  ['empty string', ''],
  ['invalid string', 'invalid-project'],
  ['short identifier', '123'],
  ['non-hexadecimal identifier', 'zzzzzzzzzzzzzzzzzzzzzzzz'],
];

for (const [description, projectId] of INVALID_PROJECT_IDS) {
  test(`access: rejects ${description} project ID`, async (t) => {
    const find = t.mock.method(
      Project,
      'findById',
      async () => null
    );

    const req = createRequest();
    req.params.projectId = projectId;

    const result = await runMiddleware(req);

    assertDenied(
      result,
      400,
      'Invalid project ID.'
    );

    assert.equal(find.mock.callCount(), 0);
  });
}

test('access: checks authentication before project validation', async (t) => {
  const find = t.mock.method(
    Project,
    'findById',
    async () => null
  );

  const req = createRequest();

  req.user = null;
  req.params.projectId = 'invalid';

  const result = await runMiddleware(req);

  assertDenied(
    result,
    401,
    'Please sign in first.'
  );

  assert.equal(find.mock.callCount(), 0);
});

// ---- SPRINT 6 - Project lookup --------------------------------------

test('access: returns 404 when the project does not exist', async (t) => {
  const find = t.mock.method(
    Project,
    'findById',
    async () => null
  );

  const result = await runMiddleware(createRequest());

  assertDenied(
    result,
    404,
    'Project not found.'
  );

  assert.equal(find.mock.callCount(), 1);
});

test('access: queries the requested project ID', async (t) => {
  const member = createMember();
  const project = createProject([member]);

  const find = t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);

  assert.equal(find.mock.callCount(), 1);

  assert.deepEqual(
    find.mock.calls[0].arguments,
    [PROJECT_ID]
  );
});

test('access: accepts a valid MongoDB project ObjectId', async (t) => {
  const member = createMember();
  const project = createProject([member]);

  const find = t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const req = createRequest();

  req.params.projectId =
    new mongoose.Types.ObjectId(PROJECT_ID);

  const result = await runMiddleware(req);

  assertAllowed(result, project, member);

  assert.strictEqual(
    find.mock.calls[0].arguments[0],
    req.params.projectId
  );
});

// ---- SPRINT 6 - Registered membership -------------------------------

test('access: allows a registered project member', async (t) => {
  const member = createMember();
  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: matches membership by user ID when email differs', async (t) => {
  const member = createMember({
    email: 'previous@example.com',
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: supports an authenticated user ObjectId', async (t) => {
  const member = createMember();
  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const req = createRequest();

  req.user._id =
    new mongoose.Types.ObjectId(USER_ID);

  const result = await runMiddleware(req);

  assertAllowed(result, project, member);
});

test('access: supports an ObjectId stored in membership', async (t) => {
  const member = createMember({
    userId: new mongoose.Types.ObjectId(USER_ID),
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: finds the correct member among multiple members', async (t) => {
  const otherMember = createMember({
    userId: OTHER_USER_ID,
    email: 'other@example.com',
    role: 'owner',
  });

  const member = createMember();

  const project = createProject([
    otherMember,
    member,
  ]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

// ---- SPRINT 6 - Legacy email membership ------------------------------

test('access: allows legacy membership without a user ID', async (t) => {
  const member = createMember({
    userId: undefined,
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: allows legacy membership with a null user ID', async (t) => {
  const member = createMember({
    userId: null,
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: normalises the authenticated user email', async (t) => {
  const member = createMember({
    userId: undefined,
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const req = createRequest();

  req.user.email = '  MEMBER@EXAMPLE.COM  ';

  const result = await runMiddleware(req);

  assertAllowed(result, project, member);
});

test('access: normalises the stored membership email', async (t) => {
  const member = createMember({
    userId: undefined,
    email: '  MEMBER@EXAMPLE.COM  ',
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

test('access: permits matching user ID when authenticated email is missing', async (t) => {
  const member = createMember();
  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const req = createRequest();

  delete req.user.email;

  const result = await runMiddleware(req);

  assertAllowed(result, project, member);
});

test('access: permits matching user ID when membership email is missing', async (t) => {
  const member = createMember({
    email: undefined,
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const result = await runMiddleware(createRequest());

  assertAllowed(result, project, member);
});

// ---- SPRINT 6 - Unauthorised membership ------------------------------

test('access: rejects projects with no registered members', async (t) => {
  t.mock.method(
    Project,
    'findById',
    async () => createProject([])
  );

  const result = await runMiddleware(createRequest());

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: rejects a user whose ID and email do not match', async (t) => {
  const member = createMember({
    userId: OTHER_USER_ID,
    email: 'other@example.com',
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const result = await runMiddleware(createRequest());

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: rejects a legacy membership with a different email', async (t) => {
  const member = createMember({
    userId: undefined,
    email: 'other@example.com',
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const result = await runMiddleware(createRequest());

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: rejects unmatched membership without a stored email', async (t) => {
  const member = createMember({
    userId: OTHER_USER_ID,
    email: undefined,
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const result = await runMiddleware(createRequest());

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: rejects email fallback when authenticated email is missing', async (t) => {
  const member = createMember({
    userId: undefined,
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const req = createRequest();

  delete req.user.email;

  const result = await runMiddleware(req);

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: does not treat empty emails as matching membership', async (t) => {
  const member = createMember({
    userId: undefined,
    email: '',
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const req = createRequest();

  req.user.email = '';

  const result = await runMiddleware(req);

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

test('access: rejects whitespace-only authenticated email', async (t) => {
  const member = createMember({
    userId: undefined,
    email: '   ',
  });

  t.mock.method(
    Project,
    'findById',
    async () => createProject([member])
  );

  const req = createRequest();

  req.user.email = '   ';

  const result = await runMiddleware(req);

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

// ---- SPRINT 6 - Cross-project access --------------------------------

test('security: membership in one project does not grant access to another', async (t) => {
  const member = createMember();

  const firstProject = createProject([member]);

  const secondProject = {
    _id: OTHER_PROJECT_ID,
    name: 'Restricted Project',
    members: [
      createMember({
        userId: OTHER_USER_ID,
        email: 'other@example.com',
        role: 'owner',
      }),
    ],
  };

  t.mock.method(
    Project,
    'findById',
    async (id) => {
      if (String(id) === PROJECT_ID) {
        return firstProject;
      }

      if (String(id) === OTHER_PROJECT_ID) {
        return secondProject;
      }

      return null;
    }
  );

  const allowedRequest = createRequest();

  const allowedResult =
    await runMiddleware(allowedRequest);

  assertAllowed(
    allowedResult,
    firstProject,
    member
  );

  const restrictedRequest = createRequest();

  restrictedRequest.params.projectId =
    OTHER_PROJECT_ID;

  const restrictedResult =
    await runMiddleware(restrictedRequest);

  assertDenied(
    restrictedResult,
    403,
    'You are not a member of this project.'
  );
});

// ---- SPRINT 6 - Membership role integrity ---------------------------

test('security: uses the stored membership role instead of a supplied role', async (t) => {
  const member = createMember({
    role: 'observer',
  });

  const project = createProject([member]);

  t.mock.method(
    Project,
    'findById',
    async () => project
  );

  const req = createRequest();

  req.user.role = 'owner';

  req.body = {
    role: 'owner',
  };

  req.query = {
    role: 'owner',
  };

  const result = await runMiddleware(req);

  assertAllowed(result, project, member);

  assert.equal(
    result.req.currentMember.role,
    'observer'
  );
});

test('security: supplied membership information cannot grant project access', async (t) => {
  t.mock.method(
    Project,
    'findById',
    async () => createProject([])
  );

  const req = createRequest();

  req.body = {
    userId: USER_ID,
    email: USER_EMAIL,
    role: 'owner',
  };

  const result = await runMiddleware(req);

  assertDenied(
    result,
    403,
    'You are not a member of this project.'
  );
});

// ---- SPRINT 6 - Supported project roles -----------------------------

const PROJECT_ROLES = [
  'owner',
  'project manager',
  'member',
  'senior developer',
  'junior developer',
  'designer',
  'ui designer',
  'tester',
  'developer',
  'observer',
];

for (const role of PROJECT_ROLES) {
  test(`access: recognises registered ${role} membership`, async (t) => {
    const member = createMember({ role });

    const project = createProject([member]);

    t.mock.method(
      Project,
      'findById',
      async () => project
    );

    const result = await runMiddleware(createRequest());

    assertAllowed(result, project, member);

    assert.equal(
      result.req.currentMember.role,
      role
    );
  });
}

// ---- SPRINT 6 - Database error handling ------------------------------

test('access: forwards database errors to Express', async (t) => {
  const databaseError = new Error(
    'Database connection failed'
  );

  const find = t.mock.method(
    Project,
    'findById',
    async () => {
      throw databaseError;
    }
  );

  const result = await runMiddleware(createRequest());

  assert.equal(result.nextCalls.length, 1);

  assert.strictEqual(
    result.nextCalls[0],
    databaseError
  );

  assert.equal(result.responseBody, undefined);
  assert.equal(result.req.project, undefined);
  assert.equal(result.req.currentMember, undefined);

  assert.equal(find.mock.callCount(), 1);
});

test('access: forwards unexpected project data errors to Express', async (t) => {
  t.mock.method(
    Project,
    'findById',
    async () => ({
      _id: PROJECT_ID,
      members: null,
    })
  );

  const result = await runMiddleware(createRequest());

  assert.equal(result.nextCalls.length, 1);

  assert.ok(
    result.nextCalls[0] instanceof TypeError
  );

  assert.equal(result.responseBody, undefined);
  assert.equal(result.req.project, undefined);
  assert.equal(result.req.currentMember, undefined);
});