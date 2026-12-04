// server/tests/projectPermissions.test.js
// SPRINT 6 - Comprehensive Role-Based Access Control testing.
// - Aiysha Asif
//
// Tests permitted and restricted actions for every project role,
// authentication, project membership, permission inheritance,
// invalid inputs and activity visibility.
//
// No database connection is required.
//
// Run with:
// node --test tests/projectPermissions.test.js

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  hasPermission,
  getPermissions,
  requirePermission,
  getActivityVisibility,
  ROLE_PERMISSIONS,
} = require('../middleware/projectPermissions');

// ---- SPRINT 6 - Expected permission rules ----------------------------

// Define expected permissions independently from the production
// implementation so incorrect permission changes can be detected.

const READ_PERMISSIONS = [
  'view_project',
  'view_members',
  'view_tasks',
];

const CONTRIBUTOR_PERMISSIONS = [
  ...READ_PERMISSIONS,
  'create_tasks',
  'edit_own_tasks',
  'delete_own_tasks',
  'assign_tasks',
  'edit_deliverables',
];

const MANAGER_PERMISSIONS = [
  ...CONTRIBUTOR_PERMISSIONS,
  'edit_all_tasks',
  'delete_tasks',
  'invite_members',
  'remove_members',
  'edit_project',
];

const OWNER_PERMISSIONS = [
  ...MANAGER_PERMISSIONS,
  'change_roles',
  'archive_project',
  'delete_project',
];

const CONTRIBUTOR_ROLES = [
  'member',
  'senior developer',
  'junior developer',
  'designer',
  'ui designer',
  'tester',
  'developer',
];

const EXPECTED_PERMISSIONS = {
  owner: OWNER_PERMISSIONS,
  'project manager': MANAGER_PERMISSIONS,
  observer: READ_PERMISSIONS,
};

for (const role of CONTRIBUTOR_ROLES) {
  EXPECTED_PERMISSIONS[role] = CONTRIBUTOR_PERMISSIONS;
}

const ALL_ROLES = Object.keys(EXPECTED_PERMISSIONS);
const ALL_PERMISSIONS = [...OWNER_PERMISSIONS];

// ---- SPRINT 6 - Role consistency -------------------------------------

test('RBAC: all expected project roles are registered', () => {
  assert.deepEqual(
    Object.keys(ROLE_PERMISSIONS).sort(),
    [...ALL_ROLES].sort()
  );
});

test('RBAC: permission lists contain no duplicate entries', () => {
  for (const role of ALL_ROLES) {
    const permissions = getPermissions(role);

    assert.equal(
      new Set(permissions).size,
      permissions.length,
      `${role} contains duplicate permissions`
    );
  }
});

// ---- SPRINT 6 - Complete role permission matrix ----------------------

// Check every permission against every role.
// This verifies both allowed and restricted actions.

for (const role of ALL_ROLES) {
  for (const permission of ALL_PERMISSIONS) {
    const expected =
      EXPECTED_PERMISSIONS[role].includes(permission);

    test(
      `RBAC: ${role} ${expected ? 'can' : 'cannot'} ${permission}`,
      () => {
        assert.equal(
          hasPermission(role, permission),
          expected
        );
      }
    );
  }
}

// ---- SPRINT 6 - Permission retrieval ---------------------------------

for (const role of ALL_ROLES) {
  test(`getPermissions: returns correct permissions for ${role}`, () => {
    assert.deepEqual(
      getPermissions(role).sort(),
      [...EXPECTED_PERMISSIONS[role]].sort()
    );
  });
}

test('getPermissions: returns an independent copy', () => {
  const permissions = getPermissions('observer');

  permissions.push('delete_project');

  assert.equal(
    hasPermission('observer', 'delete_project'),
    false
  );

  assert.deepEqual(
    getPermissions('observer'),
    READ_PERMISSIONS
  );
});

test('getPermissions: removing returned permissions does not affect the owner', () => {
  const permissions = getPermissions('owner');

  permissions.length = 0;

  assert.equal(
    hasPermission('owner', 'delete_project'),
    true
  );

  assert.deepEqual(
    getPermissions('owner'),
    OWNER_PERMISSIONS
  );
});

test('getPermissions: repeated calls return different arrays', () => {
  const first = getPermissions('owner');
  const second = getPermissions('owner');

  assert.notStrictEqual(first, second);
  assert.deepEqual(first, second);
});

// ---- SPRINT 6 - Role normalisation -----------------------------------

const NORMALISED_ROLES = [
  ['OWNER', 'owner'],
  [' Owner ', 'owner'],
  ['PROJECT MANAGER', 'project manager'],
  ['  Project Manager  ', 'project manager'],
  ['Senior Developer', 'senior developer'],
  ['JUNIOR DEVELOPER', 'junior developer'],
  [' UI Designer ', 'ui designer'],
  ['DESIGNER', 'designer'],
  [' Tester ', 'tester'],
  ['OBSERVER', 'observer'],
  [' Developer ', 'developer'],
  [' MEMBER ', 'member'],
];

for (const [input, expectedRole] of NORMALISED_ROLES) {
  test(`normalisation: recognises "${input}"`, () => {
    assert.deepEqual(
      getPermissions(input),
      getPermissions(expectedRole)
    );

    assert.equal(
      hasPermission(input, 'view_project'),
      true
    );

    assert.deepEqual(
      getActivityVisibility(input),
      getActivityVisibility(expectedRole)
    );
  });
}

test('normalisation: supports surrounding tabs and newlines', () => {
  assert.equal(
    hasPermission('\tOWNER\n', 'change_roles'),
    true
  );
});

test('normalisation: does not grant permissions for malformed role names', () => {
  assert.equal(
    hasPermission('project  manager', 'invite_members'),
    false
  );
});

// ---- SPRINT 6 - Invalid roles and permissions ------------------------

const INVALID_ROLES = [
  ['undefined', undefined],
  ['null', null],
  ['empty string', ''],
  ['whitespace', '   '],
  ['number', 123],
  ['boolean', true],
  ['object', { role: 'owner' }],
  ['array', ['owner']],
  ['unknown role', 'unknown'],
  ['administrator', 'administrator'],
  ['superuser', 'superuser'],
  ['prototype property', '__proto__'],
  ['constructor property', 'constructor'],
  ['toString property', 'toString'],
  ['hasOwnProperty property', 'hasOwnProperty'],
];

for (const [description, role] of INVALID_ROLES) {
  test(`security: denies permissions for ${description}`, () => {
    for (const permission of ALL_PERMISSIONS) {
      assert.equal(
        hasPermission(role, permission),
        false
      );
    }
  });

  test(`security: returns no permissions for ${description}`, () => {
    assert.deepEqual(getPermissions(role), []);
  });

  test(`activity: uses restricted visibility for ${description}`, () => {
    assert.deepEqual(
      getActivityVisibility(role),
      ['membership']
    );
  });
}

const INVALID_PERMISSIONS = [
  ['undefined', undefined],
  ['null', null],
  ['empty string', ''],
  ['whitespace', ' '],
  ['number', 123],
  ['boolean', true],
  ['object', { permission: 'delete_project' }],
  ['array', ['delete_project']],
  ['unknown permission', 'unknown_permission'],
  ['wildcard', '*'],
  ['prototype property', '__proto__'],
  ['constructor property', 'constructor'],
  ['uppercase permission', 'DELETE_PROJECT'],
  ['permission with whitespace', ' delete_project '],
];

for (const [description, permission] of INVALID_PERMISSIONS) {
  test(`security: denies ${description} even for the owner`, () => {
    assert.equal(
      hasPermission('owner', permission),
      false
    );
  });
}

// ---- SPRINT 6 - Permission inheritance -------------------------------

test('inheritance: contributors inherit read permissions', () => {
  for (const role of CONTRIBUTOR_ROLES) {
    for (const permission of READ_PERMISSIONS) {
      assert.equal(
        hasPermission(role, permission),
        true
      );
    }
  }
});

test('inheritance: managers inherit contributor permissions', () => {
  for (const permission of CONTRIBUTOR_PERMISSIONS) {
    assert.equal(
      hasPermission('project manager', permission),
      true
    );
  }
});

test('inheritance: owners inherit manager permissions', () => {
  for (const permission of MANAGER_PERMISSIONS) {
    assert.equal(
      hasPermission('owner', permission),
      true
    );
  }
});

test('compatibility: legacy developer retains contributor permissions', () => {
  assert.deepEqual(
    getPermissions('developer'),
    getPermissions('junior developer')
  );
});

// ---- SPRINT 6 - Activity visibility ----------------------------------

for (const role of ALL_ROLES) {
  test(`activity: returns correct visibility for ${role}`, () => {
    const expected =
      role === 'observer'
        ? ['membership']
        : ['task', 'membership'];

    assert.deepEqual(
      getActivityVisibility(role),
      expected
    );
  });
}

// ---- SPRINT 6 - Express middleware test helper -----------------------

// Simulate Express request and response objects.
// Track whether the protected route is allowed to continue.

function runPermissionMiddleware(permission, request) {
  let statusCode = 200;
  let responseBody;
  let nextCalls = 0;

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

  const next = () => {
    nextCalls += 1;
  };

  const middleware = requirePermission(permission);

  middleware(request, res, next);

  return {
    statusCode,
    responseBody,
    nextCalls,
  };
}

function createRequest(role) {
  return {
    user: {
      _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    },

    project: {
      _id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    },

    currentMember: {
      userId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      role,
    },
  };
}

function assertAllowed(result) {
  assert.equal(result.statusCode, 200);
  assert.equal(result.nextCalls, 1);
  assert.equal(result.responseBody, undefined);
}

function assertDenied(result, statusCode, message) {
  assert.equal(result.statusCode, statusCode);
  assert.equal(result.nextCalls, 0);

  assert.deepEqual(result.responseBody, {
    ok: false,
    error: message,
  });
}

const AUTH_ERROR = 'Please sign in first.';

const MEMBERSHIP_ERROR =
  'You are not a member of this project.';

const PERMISSION_ERROR =
  'You do not have permission to perform this action.';

// ---- SPRINT 6 - Authentication and membership guards -----------------

test('middleware: rejects unauthenticated requests', () => {
  const result = runPermissionMiddleware(
    'view_project',
    {}
  );

  assertDenied(result, 401, AUTH_ERROR);
});

test('middleware: rejects a null authenticated user', () => {
  const request = createRequest('owner');

  request.user = null;

  const result = runPermissionMiddleware(
    'delete_project',
    request
  );

  assertDenied(result, 401, AUTH_ERROR);
});

test('middleware: authentication is checked before membership', () => {
  const result = runPermissionMiddleware(
    'delete_project',
    {
      project: null,
      currentMember: null,
    }
  );

  assertDenied(result, 401, AUTH_ERROR);
});

test('middleware: rejects authenticated users without a project', () => {
  const request = createRequest('owner');

  delete request.project;

  const result = runPermissionMiddleware(
    'view_project',
    request
  );

  assertDenied(result, 403, MEMBERSHIP_ERROR);
});

test('middleware: rejects users without verified membership', () => {
  const request = createRequest('owner');

  delete request.currentMember;

  const result = runPermissionMiddleware(
    'view_project',
    request
  );

  assertDenied(result, 403, MEMBERSHIP_ERROR);
});

test('middleware: rejects null project membership', () => {
  const request = createRequest('owner');

  request.currentMember = null;

  const result = runPermissionMiddleware(
    'delete_project',
    request
  );

  assertDenied(result, 403, MEMBERSHIP_ERROR);
});

test('middleware: rejects missing member roles', () => {
  const request = createRequest('owner');

  delete request.currentMember.role;

  const result = runPermissionMiddleware(
    'delete_project',
    request
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('middleware: rejects unknown member roles', () => {
  const result = runPermissionMiddleware(
    'view_project',
    createRequest('administrator')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

// ---- SPRINT 6 - Complete middleware permission matrix ----------------

// Verify every role and permission through the middleware itself.
// Denied requests must never reach the protected route.

for (const role of ALL_ROLES) {
  for (const permission of ALL_PERMISSIONS) {
    const expected =
      EXPECTED_PERMISSIONS[role].includes(permission);

    test(
      `middleware: ${role} is ${expected ? 'allowed' : 'denied'} ${permission}`,
      () => {
        const result = runPermissionMiddleware(
          permission,
          createRequest(role)
        );

        if (expected) {
          assertAllowed(result);
        } else {
          assertDenied(
            result,
            403,
            PERMISSION_ERROR
          );
        }
      }
    );
  }
}

// ---- SPRINT 6 - Privilege escalation prevention ----------------------

test('security: ignores an owner role supplied in the request body', () => {
  const request = createRequest('observer');

  request.body = {
    role: 'owner',
  };

  const result = runPermissionMiddleware(
    'change_roles',
    request
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: ignores an owner role supplied in query parameters', () => {
  const request = createRequest('junior developer');

  request.query = {
    role: 'owner',
  };

  const result = runPermissionMiddleware(
    'delete_project',
    request
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: ignores an owner role supplied in request headers', () => {
  const request = createRequest('observer');

  request.headers = {
    'x-role': 'owner',
  };

  const result = runPermissionMiddleware(
    'archive_project',
    request
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: uses project membership instead of the global user role', () => {
  const request = createRequest('observer');

  request.user.role = 'owner';

  const result = runPermissionMiddleware(
    'change_roles',
    request
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: rejects unknown permissions in protected routes', () => {
  const result = runPermissionMiddleware(
    'unknown_permission',
    createRequest('owner')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: rejects missing permissions in protected routes', () => {
  const result = runPermissionMiddleware(
    undefined,
    createRequest('owner')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: rejects wildcard permissions', () => {
  const result = runPermissionMiddleware(
    '*',
    createRequest('owner')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('security: rejects prototype property roles in middleware', () => {
  const result = runPermissionMiddleware(
    'delete_project',
    createRequest('__proto__')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});

test('middleware: recognises normalised authorised roles', () => {
  const result = runPermissionMiddleware(
    'change_roles',
    createRequest('  OWNER  ')
  );

  assertAllowed(result);
});

test('middleware: recognises normalised restricted roles', () => {
  const result = runPermissionMiddleware(
    'change_roles',
    createRequest('  OBSERVER  ')
  );

  assertDenied(result, 403, PERMISSION_ERROR);
});