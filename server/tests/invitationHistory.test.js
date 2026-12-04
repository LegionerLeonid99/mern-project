/**
 * server/tests/invitationHistory.test.js
 * Purpose: tests for the invitation History feature:
 *   GET /api/invitations/history   (direction + date-range filters, de-duplication, ordering)
 *   recordInvitationHistory()      (writes one row when an invitation is resolved, never throws)
 *
 * Project and InvitationHistory are replaced with node:test mocks, so no database is needed.
 * Run from server/: node --test tests/invitationHistory.test.js
 */

const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Project = require('../models/Project');
const InvitationHistory = require('../models/InvitationHistory');
const invitationRouter = require('../routes/invitationRoutes');
const { recordInvitationHistory } = require('../utils/invitationHistory');

const ME = { _id: 'u1', email: 'Me@Example.com', name: 'Me' };

afterEach(() => mock.restoreAll());

const row = (over) => ({
  _id: 'h1',
  projectId: 'p1',
  projectName: 'Kardex',
  email: 'me@example.com',
  role: 'developer',
  invitedAt: new Date('2026-11-01T00:00:00Z'),
  invitedByName: 'Ana',
  invitedByEmail: 'ana@example.com',
  resolvedAt: new Date('2026-11-02T00:00:00Z'),
  status: 'accepted',
  ...over,
});

// Stubs the two models. `historyRows` is what InvitationHistory returns for every query; the
// queries it was asked are recorded so tests can check the filters.
function stubModels({ projects = [], historyRows = [] } = {}) {
  const queries = [];
  mock.method(Project, 'find', () => ({ lean: async () => projects }));
  mock.method(InvitationHistory, 'find', (query) => {
    queries.push(query);
    return { lean: async () => historyRows };
  });
  return queries;
}

async function getHistory(query = '') {
  const app = express();
  app.use((req, _res, next) => {
    req.user = ME;
    next();
  });
  app.use('/api/invitations', invitationRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/invitations/history${query}`);
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

const managedProject = (id, role = 'owner') => ({ _id: id, members: [{ userId: 'u1', role }] });

// ---------- GET /history ----------

test('history: "received" asks for rows sent to my (lower-cased) email', async () => {
  const queries = stubModels({ historyRows: [row()] });
  const { body } = await getHistory('?direction=received');
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0], { email: 'me@example.com' });
  assert.equal(body.data[0].direction, 'received');
});

test('history: "sent" asks for rows on projects I can invite to', async () => {
  const queries = stubModels({
    projects: [managedProject('p1', 'owner'), managedProject('p2', 'observer'), managedProject('p3', 'project manager')],
    historyRows: [row({ email: 'someone@x.com' })],
  });
  const { body } = await getHistory('?direction=sent');
  assert.deepEqual(queries[0], { projectId: { $in: ['p1', 'p3'] } });
  assert.equal(body.data[0].direction, 'sent');
});

test('history: "sent" with no managed projects asks for nothing', async () => {
  const queries = stubModels({ projects: [managedProject('p2', 'observer')] });
  const { body } = await getHistory('?direction=sent');
  assert.equal(queries.length, 0);
  assert.deepEqual(body.data, []);
});

test('history: the default (and any unknown direction) covers both', async () => {
  for (const qs of ['', '?direction=sideways', '?direction=all']) {
    mock.restoreAll();
    const queries = stubModels({ projects: [managedProject('p1')] });
    await getHistory(qs);
    assert.equal(queries.length, 2, qs);
  }
});

test('history: from/to become an inclusive invitedAt range, to the end of the "to" day', async () => {
  const queries = stubModels();
  await getHistory('?direction=received&from=2026-11-01&to=2026-11-30');
  const range = queries[0].invitedAt;
  assert.equal(range.$gte.toISOString().slice(0, 10), '2026-11-01');
  assert.equal(range.$lte.getHours(), 23);
  assert.equal(range.$lte.getMinutes(), 59);
  assert.equal(range.$lte.getFullYear(), 2026);
});

test('history: only a "from" or only a "to" is a one-sided range', async () => {
  let queries = stubModels();
  await getHistory('?direction=received&from=2026-11-01');
  assert.deepEqual(Object.keys(queries[0].invitedAt), ['$gte']);
  mock.restoreAll();
  queries = stubModels();
  await getHistory('?direction=received&to=2026-11-30');
  assert.deepEqual(Object.keys(queries[0].invitedAt), ['$lte']);
});

test('history: invalid dates are ignored rather than breaking the query', async () => {
  const queries = stubModels();
  await getHistory('?direction=received&from=banana&to=also-bad');
  assert.deepEqual(queries[0], { email: 'me@example.com' });
});

test('history: the same row reached by both directions is returned once', async () => {
  stubModels({ projects: [managedProject('p1')], historyRows: [row()] });
  const { body } = await getHistory();
  assert.equal(body.data.length, 1);
});

test('history: newest invitation first', async () => {
  stubModels({
    historyRows: [
      row({ _id: 'old', invitedAt: new Date('2026-01-01') }),
      row({ _id: 'new', invitedAt: new Date('2026-06-01') }),
      row({ _id: 'mid', invitedAt: new Date('2026-03-01') }),
    ],
  });
  const { body } = await getHistory('?direction=received');
  assert.deepEqual(body.data.map((d) => d.id), ['new', 'mid', 'old']);
});

test('history: maps a row to the fields the client shows', async () => {
  stubModels({ historyRows: [row()] });
  const { body } = await getHistory('?direction=received');
  assert.deepEqual(body.data[0], {
    id: 'h1',
    projectId: 'p1',
    projectName: 'Kardex',
    email: 'me@example.com',
    role: 'developer',
    invitedAt: '2026-11-01T00:00:00.000Z',
    invitedBy: 'Ana',
    resolvedAt: '2026-11-02T00:00:00.000Z',
    status: 'accepted',
    direction: 'received',
  });
});

test('history: "invited by" falls back to the email, then to "Project team"', async () => {
  stubModels({
    historyRows: [
      row({ _id: 'a', invitedByName: '' }),
      row({ _id: 'b', invitedByName: '', invitedByEmail: '', invitedAt: new Date('2026-01-01') }),
    ],
  });
  const { body } = await getHistory('?direction=received');
  assert.equal(body.data.find((d) => d.id === 'a').invitedBy, 'ana@example.com');
  assert.equal(body.data.find((d) => d.id === 'b').invitedBy, 'Project team');
});

test('history: asks the browser not to cache the response', async () => {
  stubModels();
  const app = express();
  app.use((req, _res, next) => {
    req.user = ME;
    next();
  });
  app.use('/api/invitations', invitationRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/invitations/history`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  } finally {
    server.close();
  }
});

// ---------- recordInvitationHistory ----------

const resolvedProject = {
  _id: 'p1',
  name: 'Kardex',
  members: [{ userId: 'o1', name: 'Ana Owner', email: 'ana@example.com' }],
};
const invitation = { email: 'ben@x.com', role: 'observer', invitedAt: new Date('2026-11-01'), invitedBy: 'o1' };

test('recordInvitationHistory: saves one row with the inviter resolved from the members', async () => {
  const create = mock.method(InvitationHistory, 'create', async () => ({}));
  await recordInvitationHistory({ project: resolvedProject, invitation, status: 'accepted' });
  assert.equal(create.mock.calls.length, 1);
  const saved = create.mock.calls[0].arguments[0];
  assert.equal(saved.projectId, 'p1');
  assert.equal(saved.projectName, 'Kardex');
  assert.equal(saved.email, 'ben@x.com');
  assert.equal(saved.role, 'observer');
  assert.equal(saved.invitedByName, 'Ana Owner');
  assert.equal(saved.invitedByEmail, 'ana@example.com');
  assert.equal(saved.status, 'accepted');
  assert.ok(saved.resolvedAt instanceof Date);
});

test('recordInvitationHistory: an unknown inviter leaves the name and email blank', async () => {
  const create = mock.method(InvitationHistory, 'create', async () => ({}));
  await recordInvitationHistory({
    project: resolvedProject,
    invitation: { ...invitation, invitedBy: 'nobody' },
    status: 'declined',
  });
  const saved = create.mock.calls[0].arguments[0];
  assert.equal(saved.invitedByName, '');
  assert.equal(saved.invitedByEmail, '');
  assert.equal(saved.status, 'declined');
});

test('recordInvitationHistory: does nothing without a project or invitation', async () => {
  const create = mock.method(InvitationHistory, 'create', async () => ({}));
  await recordInvitationHistory({ project: null, invitation, status: 'accepted' });
  await recordInvitationHistory({ project: resolvedProject, invitation: null, status: 'accepted' });
  assert.equal(create.mock.calls.length, 0);
});

test('recordInvitationHistory: a failed write is logged, never thrown', async () => {
  mock.method(InvitationHistory, 'create', async () => {
    throw new Error('db down');
  });
  const errors = mock.method(console, 'error', () => {});
  await assert.doesNotReject(() => recordInvitationHistory({ project: resolvedProject, invitation, status: 'cancelled' }));
  assert.match(errors.mock.calls[0].arguments.join(' '), /Could not record invitation history/);
});
