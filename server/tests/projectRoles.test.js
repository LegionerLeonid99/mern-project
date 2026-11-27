// server/tests/projectRoles.test.js
// Checks that the role lists agree with each other, so a role added in one place is not forgotten in another:
// the invite roles (utils/projectRoles.js), the permissions map (middleware/projectPermissions.js)
// and the Project schema (models/Project.js). They need no database.
// Run with: node --test tests/projectRoles.test.js (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const Project = require('../models/Project');
const { ROLE_PERMISSIONS, hasPermission } = require('../middleware/projectPermissions');
const { INVITATION_ROLES } = require('../utils/projectRoles');

// The roles the schema accepts, for the members list and for the invites list.
const memberRoles = Project.schema.path('members').schema.path('role').enumValues;
const inviteRoles = Project.schema.path('inviteDetails').schema.path('role').enumValues;

test('owner is never a role someone can be invited as', () => {
  assert.equal(INVITATION_ROLES.includes('owner'), false);
});

test('every invite role has permissions, so an invited person is never locked out', () => {
  for (const role of INVITATION_ROLES) {
    assert.ok(ROLE_PERMISSIONS[role], `${role} has no entry in ROLE_PERMISSIONS`);
    assert.equal(hasPermission(role, 'view_project'), true, `${role} cannot view the project`);
  }
});

test('every invite role is accepted by the Project schema (members and invites)', () => {
  for (const role of INVITATION_ROLES) {
    assert.ok(memberRoles.includes(role), `${role} is missing from the members role enum`);
    assert.ok(inviteRoles.includes(role), `${role} is missing from the invites role enum`);
  }
});

test('only the owner and a project manager can invite members', () => {
  const canInvite = Object.keys(ROLE_PERMISSIONS).filter((role) => hasPermission(role, 'invite_members'));
  assert.deepEqual(canInvite.sort(), ['owner', 'project manager']);
});