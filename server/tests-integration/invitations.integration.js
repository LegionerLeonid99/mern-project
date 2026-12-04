/**
 * server/tests-integration/invitations.integration.js
 * Integration test of the invitation flow against a real (in-memory) MongoDB:
 * create a project, invite someone, see the invite on both sides, accept or decline it, and
 * check the membership and the invitation history are really stored in the database.
 * Run from server/: npm run test:integration
 */

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  startDatabase,
  resetDatabase,
  stopDatabase,
  buildApp,
  createUser,
  signIn,
  startClient,
  waitFor,
  models,
} = require('./helpers');

let client;
let ana; // project owner
let ben; // invited person
let anaAuth;
let benAuth;

before(async () => {
  await startDatabase();
  client = await startClient(buildApp());
});

after(async () => {
  await client.close();
  await stopDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  ana = await createUser({ name: 'Ana Owner', email: 'ana@example.com' });
  ben = await createUser({ name: 'Ben Invited', email: 'ben@example.com' });
  anaAuth = await signIn(ana);
  benAuth = await signIn(ben);
});

async function createProject() {
  const res = await client.request('POST', '/api/projects', {
    headers: anaAuth,
    body: { name: 'Kardex', description: 'Integration test project' },
  });
  assert.equal(res.status, 201);
  return res.body.data.id;
}

async function invite(projectId, email, role) {
  return client.request('POST', `/api/projects/${projectId}/invite`, {
    headers: anaAuth,
    body: { email, role },
  });
}

test('creating a project makes the creator its owner in the database', async () => {
  const projectId = await createProject();
  const stored = await models.Project.findById(projectId).lean();
  assert.equal(stored.name, 'Kardex');
  assert.equal(stored.members.length, 1);
  assert.equal(stored.members[0].role, 'owner');
  assert.equal(String(stored.members[0].userId), String(ana._id));
});

test('inviting someone stores a pending invitation with a hashed token', async () => {
  const projectId = await createProject();
  const res = await invite(projectId, 'ben@example.com', 'observer');
  assert.equal(res.status, 201);

  const stored = await models.Project.findById(projectId).select('+inviteDetails.tokenHash').lean();
  assert.deepEqual(stored.invites, ['ben@example.com']);
  assert.equal(stored.inviteDetails.length, 1);
  assert.equal(stored.inviteDetails[0].role, 'observer');
  assert.match(stored.inviteDetails[0].tokenHash, /^[a-f0-9]{64}$/); // only the hash is stored
});

test('the same person cannot be invited twice', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  const again = await invite(projectId, 'ben@example.com', 'observer');
  assert.equal(again.status, 409);
});

test('the invitation shows up for the invitee (received) and the owner (sent)', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');

  const received = await client.request('GET', '/api/invitations/received', { headers: benAuth });
  assert.equal(received.status, 200);
  assert.equal(received.body.data.length, 1);
  assert.equal(received.body.data[0].projectName, 'Kardex');
  assert.equal(received.body.data[0].role, 'observer');

  const sent = await client.request('GET', '/api/invitations/sent', { headers: anaAuth });
  assert.equal(sent.body.data.length, 1);
  assert.equal(sent.body.data[0].email, 'ben@example.com');
  assert.equal(sent.body.data[0].status, 'pending');
});

test('a person with no invitation sees none', async () => {
  await createProject();
  const received = await client.request('GET', '/api/invitations/received', { headers: benAuth });
  assert.deepEqual(received.body.data, []);
});

test('accepting adds the member with the invited role and clears the invitation', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');

  const accepted = await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.data.role, 'observer');

  const stored = await models.Project.findById(projectId).lean();
  const member = stored.members.find((m) => m.email === 'ben@example.com');
  assert.equal(member.role, 'observer');
  assert.equal(String(member.userId), String(ben._id));
  assert.deepEqual(stored.invites, []);
  assert.deepEqual(stored.inviteDetails, []);
});

test('accepting writes a history row and an activity entry', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });

  // Both are written after the response is sent, so wait for them.
  const history = await waitFor(() => models.InvitationHistory.findOne({ email: 'ben@example.com' }).lean());
  assert.equal(history.status, 'accepted');
  assert.equal(history.projectName, 'Kardex');
  assert.equal(history.role, 'observer');

  const activity = await waitFor(() => models.ActivityLog.findOne({ verb: 'joined_project' }).lean());
  assert.equal(activity.actorEmail, 'ben@example.com');
  assert.equal(activity.inviterEmail, 'ana@example.com');
});

test('the history endpoint shows the accepted invitation to both people', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });
  await waitFor(() => models.InvitationHistory.countDocuments());

  const forBen = await client.request('GET', '/api/invitations/history?direction=received', { headers: benAuth });
  assert.equal(forBen.body.data.length, 1);
  assert.equal(forBen.body.data[0].status, 'accepted');
  assert.equal(forBen.body.data[0].direction, 'received');

  const forAna = await client.request('GET', '/api/invitations/history?direction=sent', { headers: anaAuth });
  assert.equal(forAna.body.data.length, 1);
  assert.equal(forAna.body.data[0].direction, 'sent');
});

test('after accepting, the project appears in the new member list and the invite is gone', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');

  const before = await client.request('GET', '/api/projects', { headers: benAuth });
  assert.equal(before.body.data.length, 0); // not a member yet

  await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });

  const afterAccept = await client.request('GET', '/api/projects', { headers: benAuth });
  assert.equal(afterAccept.body.data.length, 1);
  assert.equal(afterAccept.body.data[0].name, 'Kardex');

  const received = await client.request('GET', '/api/invitations/received', { headers: benAuth });
  assert.deepEqual(received.body.data, []);
});

test('an invitation cannot be accepted twice', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  const accept = () =>
    client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
      headers: benAuth,
      body: { source: 'inbox' },
    });
  assert.equal((await accept()).status, 200);
  assert.notEqual((await accept()).status, 200);
  const stored = await models.Project.findById(projectId).lean();
  assert.equal(stored.members.filter((m) => m.email === 'ben@example.com').length, 1);
});

test("someone else cannot accept another person's invitation", async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  const carol = await createUser({ name: 'Carol Other', email: 'carol@example.com' });
  const carolAuth = await signIn(carol);

  const res = await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: carolAuth,
    body: { source: 'inbox' },
  });
  assert.equal(res.status, 400);
  const stored = await models.Project.findById(projectId).lean();
  assert.equal(stored.members.length, 1);
});

test('declining removes the invitation, adds no member and records a declined history row', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');

  const res = await client.request('POST', `/api/invitations/${projectId}/decline`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, 'declined');

  const stored = await models.Project.findById(projectId).lean();
  assert.equal(stored.members.length, 1);
  assert.deepEqual(stored.invites, []);

  const history = await waitFor(() => models.InvitationHistory.findOne({ email: 'ben@example.com' }).lean());
  assert.equal(history.status, 'declined');
});

test('only people who can manage members may invite (an observer is refused)', async () => {
  const projectId = await createProject();
  await invite(projectId, 'ben@example.com', 'observer');
  await client.request('POST', `/api/projects/${projectId}/accept-invitation`, {
    headers: benAuth,
    body: { source: 'inbox' },
  });

  const res = await client.request('POST', `/api/projects/${projectId}/invite`, {
    headers: benAuth,
    body: { email: 'carol@example.com', role: 'observer' },
  });
  assert.equal(res.status, 403);
});

test('requests without a sign-in are refused', async () => {
  const res = await client.request('GET', '/api/invitations/received');
  assert.equal(res.status, 401);
});
