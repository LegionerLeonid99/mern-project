/**
 * server/tests/project.test.js — unit tests for the Project model's rules
 * (task stats, delete rule, validation, roles, archive/restore, lastVisitedAt).
 * Documents are built in memory with `new Project({...})` and `validate()` —
 * no MongoDB connection is needed. Uses the built-in node:test runner.
 * Run from server/ with: node --test tests/project.test.js (or npm test).
 *
 * Original note (from the author): Unit tests for the Project model's rules.
 * They need no database.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-15 (origin branch project-management, commit "test(projects): add unit tests for task numbers and delete rule")
 * Contributors: Gustas Jarusevicius (5), daniil osadcenco (1), c24059454 (1) | total commits: 7
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const Project = require('../models/Project');

// Small helper to build a project in memory (it is never saved).
function makeProject(fields) {
  return new Project({
    name: 'Test project',
    members: [{ name: 'Owner', email: 'owner@test.com', role: 'owner' }],
    ...fields,
  });
}

test('getTaskStats: on track is total minus done minus overdue', () => {
  const project = makeProject({ tasksTotal: 10, tasksDone: 3, tasksOverdue: 2 });
  assert.deepEqual(project.getTaskStats(), { total: 10, onTrack: 5, overdue: 2 });
});

test('getTaskStats: on track is never negative', () => {
  const project = makeProject({ tasksTotal: 2, tasksDone: 2, tasksOverdue: 1 });
  assert.equal(project.getTaskStats().onTrack, 0);
});

test('canBeDeleted: true when there are no tasks', () => {
  assert.equal(makeProject({}).canBeDeleted(), true);
});

test('canBeDeleted: true when all tasks are finished', () => {
  const project = makeProject({
    tasksTotal: 4,
    tasksDone: 4,
    members: [
      { name: 'A', email: 'a@test.com' },
      { name: 'B', email: 'b@test.com' },
    ],
  });
  assert.equal(project.canBeDeleted(), true);
});

test('canBeDeleted: true when unfinished tasks but only one member', () => {
  assert.equal(makeProject({ tasksTotal: 4, tasksDone: 1 }).canBeDeleted(), true);
});

test('canBeDeleted: false when unfinished tasks and other members', () => {
  const project = makeProject({
    tasksTotal: 4,
    tasksDone: 1,
    members: [
      { name: 'A', email: 'a@test.com' },
      { name: 'B', email: 'b@test.com' },
    ],
  });
  assert.equal(project.canBeDeleted(), false);
});

test('validation: a one-letter name is rejected', async () => {
  // validate() needs "await". It rejects with an error that lists what was wrong.
  await assert.rejects(makeProject({ name: 'A' }).validate(), (error) => Boolean(error.errors.name));
});

test('getTaskStats and canBeDeleted: can use real counts passed in', () => {
  const project = makeProject({
    members: [
      { name: 'A', email: 'a@test.com' },
      { name: 'B', email: 'b@test.com' },
    ],
  });
  const counts = { total: 6, done: 2, overdue: 1 };
  assert.deepEqual(project.getTaskStats(counts), { total: 6, onTrack: 3, overdue: 1 });
  assert.equal(project.canBeDeleted(counts), false);
});

// Roles acceptance test — added by Gustas Jarusevicius, 2026-11-19
// ("test(projects): check saved member roles and rewrite member tests with supertest").
test('validation: roles the team already saved are accepted, unknown roles are rejected', async () => {
  // These roles are in the shared database, so saving such a project must not fail.
  for (const role of ['owner', 'admin', 'developer', 'observer', 'designer', 'tester', 'member']) {
    await makeProject({ members: [{ name: 'A', email: 'a@test.com', role }] }).validate();
  }
  await assert.rejects(
    makeProject({ members: [{ name: 'A', email: 'a@test.com', role: 'banana' }] }).validate(),
    (error) => Boolean(error.errors['members.0.role'])
  );
});

// lastVisitedAt / archive / restore tests — added by Gustas Jarusevicius, 2026-11-20
// ("feat(projects): save last visited time and let projects be archived and restored").
test('lastVisitedAt: a new project has never been visited', () => {
  assert.equal(makeProject({}).lastVisitedAt, null);
});

test('lastVisitedAt: a date can be saved on the project', async () => {
  const project = makeProject({ lastVisitedAt: new Date('2026-11-19T10:00:00Z') });
  await project.validate();
  assert.equal(project.lastVisitedAt.toISOString(), '2026-11-19T10:00:00.000Z');
});

test('archive: marks the project archived and saves the date', () => {
  const project = makeProject({});
  assert.equal(project.archived, false);
  assert.equal(project.archivedAt, null);
  project.archive();
  assert.equal(project.archived, true);
  assert.ok(project.archivedAt instanceof Date);
});

test('archive: archiving again keeps the first date', () => {
  const project = makeProject({ archived: true, archivedAt: new Date('2026-11-01T10:00:00Z') });
  project.archive();
  assert.equal(project.archivedAt.toISOString(), '2026-11-01T10:00:00.000Z');
});

test('restore: brings the project back to the given place in the list', () => {
  const project = makeProject({ archived: true, archivedAt: new Date(), order: 0 });
  project.restore(4);
  assert.equal(project.archived, false);
  assert.equal(project.archivedAt, null);
  assert.equal(project.order, 4);
});

test('restore: does nothing to a project that is not archived', () => {
  const project = makeProject({ order: 2 });
  project.restore(9);
  assert.equal(project.archived, false);
  assert.equal(project.order, 2); // it was not moved to the bottom
});