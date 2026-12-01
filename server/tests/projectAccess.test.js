// server/tests/projectAccess.test.js
// Tests for the permission helpers the Task Archive and the Prompt Library routes share. No database needed.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const { actorEmail, roleOf, currentMember, canOnTask, canDeletePrompt } = require('../utils/projectAccess');

const project = {
  members: [
    { email: 'demo@example.com', role: 'member' },
    { email: 'boss@example.com', role: 'owner' },
    { email: 'watcher@example.com', role: 'observer' },
    { email: 'old@example.com' }, // saved without a role
  ],
};
const asUser = (email, id) => ({ user: { email, _id: id } });

test('actorEmail: the signed-in user, or the demo user when nobody is', () => {
  assert.equal(actorEmail(asUser('boss@example.com', '1')), 'boss@example.com');
  assert.equal(actorEmail({}), 'demo@example.com');
});

test('roleOf: a member saved without a role counts as member', () => {
  assert.equal(roleOf(currentMember(project, asUser('old@example.com', '9'))), 'member');
  assert.equal(roleOf(undefined), '');
});

test('canOnTask: all-permission for any task, own-permission only for assigned tasks', () => {
  const mine = { assigneeUserId: 'demo@example.com' };
  const notMine = { assigneeUserId: 'other@example.com' };
  const asMember = asUser('demo@example.com', '2');
  const member = currentMember(project, asMember);
  assert.equal(canOnTask(member, mine, asMember, 'edit_all_tasks', 'edit_own_tasks'), true);
  assert.equal(canOnTask(member, notMine, asMember, 'edit_all_tasks', 'edit_own_tasks'), false);
  const asOwner = asUser('boss@example.com', '1');
  assert.equal(canOnTask(currentMember(project, asOwner), notMine, asOwner, 'delete_tasks', 'delete_own_tasks'), true);
});

test('canOnTask: an observer can never change a task, and a non-member neither', () => {
  const asObserver = asUser('watcher@example.com', '3');
  const task = { assigneeUserId: 'watcher@example.com' };
  assert.equal(canOnTask(currentMember(project, asObserver), task, asObserver, 'edit_all_tasks', 'edit_own_tasks'), false);
  assert.equal(canOnTask(undefined, task, asObserver, 'edit_all_tasks', 'edit_own_tasks'), false);
});

test('canDeletePrompt: the project owner or the author of the prompt, nobody else', () => {
  assert.equal(canDeletePrompt(project, 'u-2', asUser('boss@example.com', '1')), true); // the owner
  assert.equal(canDeletePrompt(project, 'u-2', asUser('demo@example.com', 'u-2')), true); // the author
  assert.equal(canDeletePrompt(project, 'u-2', asUser('watcher@example.com', 'u-3')), false);
  assert.equal(canDeletePrompt(project, null, asUser('demo@example.com', 'u-2')), false); // no author saved
  assert.equal(canDeletePrompt(project, 'u-2', {}), false); // nobody signed in
  assert.equal(canDeletePrompt(null, 'u-2', asUser('boss@example.com', '1')), false);
});