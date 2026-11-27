// client/src/utils/projectRoles.test.js
// Unit tests for the invite roles. They need no browser or server.
// Run with: node --test src/utils/projectRoles.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { INVITE_ROLES, roleLabel, rolesFor } from './projectRoles.js';

test('every role has a unique value, a label and a description', () => {
  const values = INVITE_ROLES.map((role) => role.value);
  assert.equal(new Set(values).size, values.length);
  INVITE_ROLES.forEach((role) => assert.ok(role.label && role.description, role.value));
});

test('owner is never offered, and only an owner can give out Project Manager', () => {
  assert.equal(INVITE_ROLES.some((role) => role.value === 'owner'), false);
  assert.ok(rolesFor('owner').some((role) => role.value === 'project manager'));
  assert.equal(rolesFor('project manager').some((role) => role.value === 'project manager'), false);
  assert.equal(rolesFor('member').length, INVITE_ROLES.length - 1);
});

test('roleLabel: known roles, old roles and nothing', () => {
  assert.equal(roleLabel('ui designer'), 'UI Designer');
  assert.equal(roleLabel('developer'), 'Developer');
  assert.equal(roleLabel(undefined), '');
});