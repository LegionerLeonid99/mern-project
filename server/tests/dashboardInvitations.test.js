/**
 * server/tests/dashboardInvitations.test.js
 * Purpose: HTTP contract tests for the invitation routes on /api/dashboard:
 *   GET  /my-invitations              invitations addressed to me
 *   GET  /my-sent-invitations         pending invites on projects I can invite to
 *   POST /my-invitations/:id/accept   join a project (and log the join)
 *   POST /my-invitations/:id/decline  drop the invitation
 * Also tests utils/activityLog.js (logActivity).
 *
 * Project and ActivityLog are replaced with node:test mocks, so no database is needed.
 * Run from server/: node --test tests/dashboardInvitations.test.js
 */

const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const ActivityLog = require('../models/ActivityLog');
const createDashboardRouter = require('../routes/dashboardRoutes');
const { logActivity } = require('../utils/activityLog');

const ME = { _id: 'u1', email: 'me@example.com', name: 'Me' };
const PROJECT_ID = 'a'.repeat(24);
const daysFromNow = (n) => new Date(Date.now() + n * 86400000);

afterEach(() => mock.restoreAll());

async function request(method, path, { findInvitedProjects = async () => [] } = {}) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = ME;
    next();
  });
  // Passing any injected function switches off requireAuth, as in the other dashboard tests.
  app.use('/api/dashboard', createDashboardRouter({ findInvitedProjects }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard${path}`, { method });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

// Make mongoose report "connected" so logActivity actually writes (to the mocked model).
function fakeConnected() {
  Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1, configurable: true });
}
function restoreConnection() {
  delete mongoose.connection.readyState;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

// ---------- GET /my-invitations ----------

const invited = (over) => ({
  _id: PROJECT_ID,
  name: 'Kardex',
  description: 'Team board',
  createdAt: '2026-11-01T00:00:00Z',
  members: [
    { name: 'Ana Owner', email: 'ana@example.com', role: 'owner' },
    { name: 'Ben', email: 'ben@example.com', role: 'developer' },
  ],
  inviteDetails: [{ email: ME.email, role: 'observer', invitedAt: '2026-11-02T00:00:00Z', expiresAt: daysFromNow(3) }],
  ...over,
});

test('my-invitations: lists an invitation with its role, inviter and team', async () => {
  const { body } = await request('GET', '/my-invitations', { findInvitedProjects: async () => [invited()] });
  assert.equal(body.data.length, 1);
  assert.deepEqual(body.data[0], {
    id: PROJECT_ID,
    projectId: PROJECT_ID,
    projectName: 'Kardex',
    description: 'Team board',
    role: 'observer',
    invitedAt: '2026-11-02T00:00:00Z',
    expiresAt: body.data[0].expiresAt,
    invitedByName: 'Ana Owner',
    memberCount: 2,
    memberNames: ['Ana Owner', 'Ben'],
  });
});

test('my-invitations: hides expired invitations', async () => {
  const expired = invited({ inviteDetails: [{ email: ME.email, role: 'observer', expiresAt: daysFromNow(-1) }] });
  const { body } = await request('GET', '/my-invitations', { findInvitedProjects: async () => [expired] });
  assert.deepEqual(body.data, []);
});

test('my-invitations: falls back to the "member" role and project dates when details are missing', async () => {
  const bare = invited({ inviteDetails: [] });
  const { body } = await request('GET', '/my-invitations', { findInvitedProjects: async () => [bare] });
  assert.equal(body.data[0].role, 'member');
  assert.equal(body.data[0].invitedAt, '2026-11-01T00:00:00Z');
  assert.equal(body.data[0].expiresAt, null);
});

test('my-invitations: shows at most four member names', async () => {
  const members = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, email: `${name}@x.com`, role: 'developer' }));
  const { body } = await request('GET', '/my-invitations', { findInvitedProjects: async () => [invited({ members })] });
  assert.equal(body.data[0].memberCount, 5);
  assert.deepEqual(body.data[0].memberNames, ['A', 'B', 'C', 'D']);
  assert.equal(body.data[0].invitedByName, null);
});

// ---------- GET /my-sent-invitations ----------

const managed = (id, role, details) => ({
  _id: id,
  name: `Project ${id}`,
  members: [{ userId: 'u1', email: ME.email, role }],
  inviteDetails: details,
});

function stubProjectFind(projects) {
  mock.method(Project, 'find', () => ({ lean: async () => projects }));
}

test('my-sent-invitations: lists pending invites newest first, flagging expired ones', async () => {
  stubProjectFind([
    managed('p1', 'owner', [
      { email: 'old@x.com', role: 'observer', invitedAt: '2026-10-01T00:00:00Z', expiresAt: daysFromNow(2) },
      { email: 'late@x.com', role: 'developer', invitedAt: '2026-10-01T00:00:00Z', expiresAt: daysFromNow(-2) },
      { email: 'new@x.com', role: 'designer', invitedAt: '2026-12-01T00:00:00Z' },
    ]),
  ]);
  const { body } = await request('GET', '/my-sent-invitations');
  assert.equal(body.data[0].email, 'new@x.com');
  assert.equal(body.data[0].status, 'pending');
  assert.equal(body.data[0].expiresAt, null);
  const byEmail = Object.fromEntries(body.data.map((d) => [d.email, d.status]));
  assert.equal(byEmail['old@x.com'], 'pending');
  assert.equal(byEmail['late@x.com'], 'expired');
  assert.equal(body.data[0].projectName, 'Project p1');
});

test('my-sent-invitations: only includes projects where I can invite members', async () => {
  const detail = [{ email: 'x@x.com', role: 'observer', invitedAt: '2026-12-01T00:00:00Z' }];
  stubProjectFind([managed('p1', 'owner', detail), managed('p2', 'observer', detail), managed('p3', 'developer', detail)]);
  const { body } = await request('GET', '/my-sent-invitations');
  assert.deepEqual(body.data.map((d) => d.projectId), ['p1']);
});

test('my-sent-invitations: merges invites from several projects', async () => {
  stubProjectFind([
    managed('p1', 'owner', [{ email: 'a@x.com', role: 'observer', invitedAt: '2026-11-01T00:00:00Z' }]),
    managed('p2', 'project manager', [{ email: 'b@x.com', role: 'observer', invitedAt: '2026-12-01T00:00:00Z' }]),
  ]);
  const { body } = await request('GET', '/my-sent-invitations');
  assert.deepEqual(body.data.map((d) => d.email), ['b@x.com', 'a@x.com']);
});

test('my-sent-invitations: no projects gives an empty list', async () => {
  stubProjectFind([]);
  const { body } = await request('GET', '/my-sent-invitations');
  assert.deepEqual(body, { ok: true, data: [] });
});

// ---------- POST accept / decline ----------

function pendingProject(over) {
  const project = {
    _id: PROJECT_ID,
    name: 'Kardex',
    members: [{ userId: 'o1', name: 'Ana Owner', email: 'ana@example.com', role: 'owner' }],
    invites: [ME.email, 'other@x.com'],
    inviteDetails: [
      { email: ME.email, role: 'observer', expiresAt: daysFromNow(3) },
      { email: 'other@x.com', role: 'developer', expiresAt: daysFromNow(3) },
    ],
    saved: 0,
    async save() {
      this.saved += 1;
    },
    ...over,
  };
  return project;
}
const stubFindById = (project) => mock.method(Project, 'findById', async () => project);

test('accept: adds me as a member with the invited role and removes the invitation', async () => {
  const project = pendingProject();
  stubFindById(project);
  const { status, body } = await request('POST', `/my-invitations/${PROJECT_ID}/accept`);
  assert.equal(status, 200);
  assert.deepEqual(body.data, { id: PROJECT_ID, projectName: 'Kardex', role: 'observer' });
  const me = project.members.find((m) => m.email === ME.email);
  assert.equal(me.role, 'observer');
  assert.equal(me.userId, 'u1');
  assert.deepEqual(project.invites, ['other@x.com']);
  assert.deepEqual(project.inviteDetails.map((d) => d.email), ['other@x.com']);
  assert.equal(project.saved, 1);
});

test('accept: records a joined_project activity entry naming the owner as inviter', async () => {
  fakeConnected();
  const create = mock.method(ActivityLog, 'create', async () => ({}));
  stubFindById(pendingProject());
  await request('POST', `/my-invitations/${PROJECT_ID}/accept`);
  await tick();
  restoreConnection();
  assert.equal(create.mock.calls.length, 1);
  assert.deepEqual(create.mock.calls[0].arguments[0], {
    projectId: PROJECT_ID,
    projectName: 'Kardex',
    verb: 'joined_project',
    targetType: 'project',
    targetId: PROJECT_ID,
    targetTitle: 'Kardex',
    detail: 'observer',
    actorEmail: ME.email,
    actorName: 'Me',
    inviterEmail: 'ana@example.com',
    inviterName: 'Ana Owner',
  });
});

test('accept: an expired invitation is refused and nothing is saved', async () => {
  const project = pendingProject({ inviteDetails: [{ email: ME.email, role: 'observer', expiresAt: daysFromNow(-1) }] });
  stubFindById(project);
  const { status, body } = await request('POST', `/my-invitations/${PROJECT_ID}/accept`);
  assert.equal(status, 400);
  assert.equal(body.error, 'This invitation has expired.');
  assert.equal(project.saved, 0);
});

test('accept and decline: refuse an invalid project id', async () => {
  for (const action of ['accept', 'decline']) {
    const { status, body } = await request('POST', `/my-invitations/not-an-id/${action}`);
    assert.equal(status, 400);
    assert.equal(body.error, 'That project id is not valid.');
  }
});

test('accept and decline: 404 when the project does not exist', async () => {
  mock.method(Project, 'findById', async () => null);
  for (const action of ['accept', 'decline']) {
    const { status, body } = await request('POST', `/my-invitations/${PROJECT_ID}/${action}`);
    assert.equal(status, 404);
    assert.equal(body.error, 'Project not found.');
  }
});

test('accept and decline: 409 when there is no pending invitation for me', async () => {
  stubFindById(pendingProject({ invites: ['someone@else.com'] }));
  for (const action of ['accept', 'decline']) {
    const { status, body } = await request('POST', `/my-invitations/${PROJECT_ID}/${action}`);
    assert.equal(status, 409);
    assert.match(body.error, /pending invitation/);
  }
});

test('decline: removes only my invitation and does not add me', async () => {
  const project = pendingProject();
  stubFindById(project);
  const { status, body } = await request('POST', `/my-invitations/${PROJECT_ID}/decline`);
  assert.equal(status, 200);
  assert.deepEqual(body.data, { id: PROJECT_ID, declined: true });
  assert.deepEqual(project.invites, ['other@x.com']);
  assert.deepEqual(project.inviteDetails.map((d) => d.email), ['other@x.com']);
  assert.equal(project.members.length, 1);
  assert.equal(project.saved, 1);
});

// ---------- logActivity ----------

test('logActivity: writes the entry when the database is connected', async () => {
  fakeConnected();
  const create = mock.method(ActivityLog, 'create', async () => ({}));
  await logActivity({ verb: 'created' });
  restoreConnection();
  assert.deepEqual(create.mock.calls[0].arguments[0], { verb: 'created' });
});

test('logActivity: does nothing (and never buffers a write) when disconnected', async () => {
  const create = mock.method(ActivityLog, 'create', async () => ({}));
  await logActivity({ verb: 'created' });
  assert.equal(create.mock.calls.length, 0);
});

test('logActivity: swallows a failed write instead of throwing', async () => {
  fakeConnected();
  mock.method(ActivityLog, 'create', async () => {
    throw new Error('db down');
  });
  const errors = mock.method(console, 'error', () => {});
  await assert.doesNotReject(() => logActivity({ verb: 'created' }));
  restoreConnection();
  assert.match(errors.mock.calls[0].arguments.join(' '), /Failed to log activity/);
});
