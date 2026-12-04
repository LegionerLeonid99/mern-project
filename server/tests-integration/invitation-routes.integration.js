/**
 * server/tests-integration/invitation-routes.integration.js
 * Integration tests for /api/invitations (sent, received, preview) and for accepting or
 * declining with a private link token, against a real (in-memory) MongoDB. The real
 * aggregation pipelines run, so this checks what each person is allowed to see, that expired
 * or already-used invitations are hidden, and that token hashes never leave the server.
 * Run from server/: npm run test:integration
 */

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  startDatabase,
  resetDatabase,
  stopDatabase,
  buildApp,
  createUser,
  addMember,
  signIn,
  startClient,
  models,
} = require('./helpers');

let client;
let ana; // project owner
let ben; // invited person
let carol; // someone else
let anaAuth;
let benAuth;
let carolAuth;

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
  carol = await createUser({ name: 'Carol Other', email: 'carol@example.com' });
  anaAuth = await signIn(ana);
  benAuth = await signIn(ben);
  carolAuth = await signIn(carol);
});

/** Creates a project that already invites Ben, and returns its id and his private token. */
async function projectInvitingBen(name = 'Kardex', role = 'observer') {
  const res = await client.request('POST', '/api/projects', {
    headers: anaAuth,
    body: { name, description: 'A project', invites: [{ email: 'ben@example.com', role }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const generated = res.body.data.generatedInvitations[0];
  return { id: res.body.data.id, token: generated.token };
}

const get = (path, auth) => client.request('GET', path, { headers: auth });
const post = (path, auth, body) => client.request('POST', path, { headers: auth, body });
const expire = (projectId) =>
  models.Project.updateOne(
    { _id: projectId },
    { $set: { 'inviteDetails.$[].expiresAt': new Date(Date.now() - 60000) } },
  );

// ---------- sign-in is required ----------

test('every invitation endpoint needs a sign-in', async () => {
  const id = new mongoose.Types.ObjectId();
  for (const [method, path] of [
    ['GET', '/api/invitations/sent'],
    ['GET', '/api/invitations/received'],
    ['GET', '/api/invitations/history'],
    ['POST', `/api/invitations/${id}/preview`],
    ['POST', `/api/invitations/${id}/decline`],
  ]) {
    const res = await client.request(method, path, method === 'GET' ? {} : { body: {} });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

// ---------- GET /sent ----------

test('the owner sees the invitations they can manage, with pending status and no token data', async () => {
  const { id } = await projectInvitingBen();
  const res = await get('/api/invitations/sent', anaAuth);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
  assert.deepEqual(
    { id: res.body.data[0].id, email: res.body.data[0].email, role: res.body.data[0].role, status: res.body.data[0].status },
    { id: `${id}:ben@example.com`, email: 'ben@example.com', role: 'observer', status: 'pending' },
  );
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes('tokenHash'));
});

test('an expired invitation is listed as expired', async () => {
  const { id } = await projectInvitingBen();
  await expire(id);
  const res = await get('/api/invitations/sent', anaAuth);
  assert.equal(res.body.data[0].status, 'expired');
});

test('members who cannot invite (contributors, observers) see no sent invitations', async () => {
  const { id } = await projectInvitingBen();
  await addMember(id, carol, 'senior developer');
  const res = await get('/api/invitations/sent', carolAuth);
  assert.deepEqual(res.body.data, []);
});

test('a project manager sees the invitations of that project', async () => {
  const { id } = await projectInvitingBen();
  await addMember(id, carol, 'project manager');
  const res = await get('/api/invitations/sent', carolAuth);
  assert.equal(res.body.data.length, 1);
});

test('sent invitations are newest first and archived projects are left out', async () => {
  const older = await projectInvitingBen('Older project');
  await new Promise((resolve) => setTimeout(resolve, 15));
  await projectInvitingBen('Newer project');
  let res = await get('/api/invitations/sent', anaAuth);
  assert.deepEqual(res.body.data.map((i) => i.projectName), ['Newer project', 'Older project']);

  await models.Project.updateOne({ _id: older.id }, { archived: true });
  res = await get('/api/invitations/sent', anaAuth);
  assert.deepEqual(res.body.data.map((i) => i.projectName), ['Newer project']);
});

test('an unrelated person sees nothing in sent', async () => {
  await projectInvitingBen();
  const res = await get('/api/invitations/sent', carolAuth);
  assert.deepEqual(res.body.data, []);
});

// ---------- GET /received ----------

test('the invitee sees the invitation with the inviter, role and team size', async () => {
  const { id } = await projectInvitingBen('Kardex', 'designer');
  const res = await get('/api/invitations/received', benAuth);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
  const item = res.body.data[0];
  assert.equal(item.projectId, id);
  assert.equal(item.projectName, 'Kardex');
  assert.equal(item.role, 'designer');
  assert.equal(item.inviterName, 'Ana Owner');
  assert.equal(item.inviterRole, 'owner');
  assert.equal(item.memberCount, 1);
  assert.equal(item.status, 'pending');
  assert.ok(!JSON.stringify(res.body).includes('tokenHash'));
});

test('other people do not see someone else\'s invitation', async () => {
  await projectInvitingBen();
  assert.deepEqual((await get('/api/invitations/received', carolAuth)).body.data, []);
  assert.deepEqual((await get('/api/invitations/received', anaAuth)).body.data, []);
});

test('expired, archived and already-joined invitations are not shown as received', async () => {
  const expired = await projectInvitingBen('Expired one');
  await expire(expired.id);
  const archived = await projectInvitingBen('Archived one');
  await models.Project.updateOne({ _id: archived.id }, { archived: true });
  const joined = await projectInvitingBen('Joined one');
  await addMember(joined.id, ben, 'observer');

  assert.deepEqual((await get('/api/invitations/received', benAuth)).body.data, []);
});

test('an invitation with no token (an old record) is not offered', async () => {
  const { id } = await projectInvitingBen();
  await models.Project.updateOne({ _id: id }, { $unset: { 'inviteDetails.$[].tokenHash': '' } });
  assert.deepEqual((await get('/api/invitations/received', benAuth)).body.data, []);
});

test('several invitations are listed newest first', async () => {
  await projectInvitingBen('First project');
  await new Promise((resolve) => setTimeout(resolve, 15));
  await projectInvitingBen('Second project');
  const res = await get('/api/invitations/received', benAuth);
  assert.deepEqual(res.body.data.map((i) => i.projectName), ['Second project', 'First project']);
});

// ---------- POST /:projectId/preview ----------

test('a valid private-link token previews the invitation', async () => {
  const { id, token } = await projectInvitingBen('Kardex', 'tester');
  const res = await post(`/api/invitations/${id}/preview`, benAuth, { token });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.projectName, 'Kardex');
  assert.equal(res.body.data.role, 'tester');
  assert.equal(res.body.data.inviterName, 'Ana Owner');
  assert.ok(!JSON.stringify(res.body).includes('tokenHash'));
});

test('a preview is refused for a wrong, malformed or somebody else\'s token', async () => {
  const { id, token } = await projectInvitingBen();
  const wrong = await post(`/api/invitations/${id}/preview`, benAuth, { token: 'a'.repeat(64) });
  assert.equal(wrong.status, 400);
  const malformed = await post(`/api/invitations/${id}/preview`, benAuth, { token: 'short' });
  assert.equal(malformed.status, 400);
  const missing = await post(`/api/invitations/${id}/preview`, benAuth, {});
  assert.equal(missing.status, 400);
  const notYours = await post(`/api/invitations/${id}/preview`, carolAuth, { token });
  assert.equal(notYours.status, 400); // the token belongs to Ben's email
});

test('a preview is refused for an invalid project id, an expired link or an existing member', async () => {
  const bad = await post('/api/invitations/not-an-id/preview', benAuth, { token: 'a'.repeat(64) });
  assert.equal(bad.status, 400);

  const { id, token } = await projectInvitingBen();
  await addMember(id, ben, 'observer');
  const member = await post(`/api/invitations/${id}/preview`, benAuth, { token });
  assert.equal(member.status, 409);

  const second = await projectInvitingBen('Second project');
  await expire(second.id);
  const expired = await post(`/api/invitations/${second.id}/preview`, benAuth, { token: second.token });
  assert.equal(expired.status, 400);
});

// ---------- accept and decline with the private link ----------

test('accepting with the private-link token joins the project with the invited role', async () => {
  const { id, token } = await projectInvitingBen('Kardex', 'tester');
  const res = await post(`/api/projects/${id}/accept-invitation`, benAuth, { token });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.role, 'tester');
  const stored = await models.Project.findById(id).lean();
  assert.equal(stored.members.find((m) => m.email === 'ben@example.com').role, 'tester');
});

test('accepting with a wrong or malformed token fails and changes nothing', async () => {
  const { id } = await projectInvitingBen();
  const wrong = await post(`/api/projects/${id}/accept-invitation`, benAuth, { token: 'b'.repeat(64) });
  assert.equal(wrong.status, 400);
  const malformed = await post(`/api/projects/${id}/accept-invitation`, benAuth, { token: 'nope' });
  assert.equal(malformed.status, 400);
  assert.equal((await models.Project.findById(id).lean()).members.length, 1);
});

test('declining with the private-link token removes the invitation', async () => {
  const { id, token } = await projectInvitingBen();
  const res = await post(`/api/invitations/${id}/decline`, benAuth, { token });
  assert.equal(res.status, 200);
  const stored = await models.Project.findById(id).lean();
  assert.deepEqual(stored.inviteDetails, []);
  assert.deepEqual(stored.invites, []);
});

test('declining with a wrong token, or someone else\'s, fails', async () => {
  const { id, token } = await projectInvitingBen();
  const wrong = await post(`/api/invitations/${id}/decline`, benAuth, { token: 'c'.repeat(64) });
  assert.equal(wrong.status, 400);
  const notYours = await post(`/api/invitations/${id}/decline`, carolAuth, { token });
  assert.equal(notYours.status, 400);
  assert.equal((await models.Project.findById(id).lean()).inviteDetails.length, 1);
});

test('declining a project id that is not valid is refused', async () => {
  const res = await post('/api/invitations/not-an-id/decline', benAuth, { source: 'inbox' });
  assert.equal(res.status, 400);
});
