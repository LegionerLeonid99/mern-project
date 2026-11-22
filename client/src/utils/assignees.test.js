/**
 * client/src/utils/assignees.test.js
 * Unit tests for the DB-user assignee helpers used by TaskWorkspace and the
 * Kanban views (run: node --test client/src/utils/assignees.test.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectProjectMembers, defaultAssigneeName, initialsFor } from './assignees.js';

test('initialsFor returns up to two uppercase letters from a name', () => {
  assert.equal(initialsFor('Daniil Osadcenco'), 'DO');
  assert.equal(initialsFor('  Amy   Anderson  '), 'AA');
  assert.equal(initialsFor('Madonna'), 'M');
  assert.equal(initialsFor(''), 'UN');
  assert.equal(initialsFor(null), 'UN');
});

test('collectProjectMembers merges unique members across projects by email', () => {
  const projects = [
    {
      members: [
        { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk' },
        { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk' },
      ],
    },
    {
      members: [
        { name: 'Daniil Osadcenco', email: 'C24059454@cardiff.ac.uk' }, // case-insensitive dup
        { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk' },
      ],
    },
  ];
  assert.deepEqual(collectProjectMembers(projects), [
    { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', initials: 'DO' },
    { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk', initials: 'CB' },
    { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk', initials: 'RM' },
  ]);
});

test('collectProjectMembers falls back to email as name and tolerates missing data', () => {
  assert.deepEqual(collectProjectMembers([{ members: [{ email: 'amy@example.com' }] }]), [
    { name: 'amy@example.com', email: 'amy@example.com', initials: 'A' },
  ]);
  assert.deepEqual(collectProjectMembers([{}, { members: [{ name: '', email: '' }] }]), []);
  assert.deepEqual(collectProjectMembers(undefined), []);
  assert.deepEqual(collectProjectMembers(null), []);
});

test('defaultAssigneeName prefers the member matching the session email', () => {
  const members = collectProjectMembers([
    {
      members: [
        { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk' },
        { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk' },
      ],
    },
  ]);
  assert.equal(defaultAssigneeName(members, 'C24059454@CARDIFF.AC.UK'), 'Daniil Osadcenco');
  assert.equal(defaultAssigneeName(members, null), 'Carys Bowen');
  assert.equal(defaultAssigneeName(members, 'nobody@example.com'), 'Carys Bowen');
  assert.equal(defaultAssigneeName([], 'x@y.com'), '');
});

test("defaultAssigneeName tolerates members without an email (demo fallback list)", () => {
    const demo = [{ name: "Daniil Osadcenco" }, { name: "Rhys Meredith" }];
    // Signed-in user not in the list must not throw on the missing email fields.
    assert.equal(defaultAssigneeName(demo, "someone@cardiff.ac.uk"), "Daniil Osadcenco");
    assert.equal(defaultAssigneeName(demo, null), "Daniil Osadcenco");
});

test("defaultAssigneeName still matches the signed-in user by email", () => {
    const list = [
        { name: "Amy Anderson", email: "amy@cardiff.ac.uk" },
        { name: "No-Email Nick" },
    ];
    assert.equal(defaultAssigneeName(list, "AMY@cardiff.ac.uk"), "Amy Anderson");
});
