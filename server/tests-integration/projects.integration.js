/**
 * server/tests-integration/projects.integration.js
 * Integration test of the Projects API against a real (in-memory) MongoDB: create, list scoped
 * to membership, per-person order and favourites, rename, archive and restore, delete rules,
 * task counts and role checks. The real queries, indexes and the ProjectPreference collection
 * are used, which the fake-model tests cannot check.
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
  signIn,
  startClient,
  models,
} = require('./helpers');

let client;
let ana; // creates the projects
let ben; // another account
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
  ben = await createUser({ name: 'Ben Other', email: 'ben@example.com' });
  anaAuth = await signIn(ana);
  benAuth = await signIn(ben);
});

const create = (name, auth = anaAuth, extra = {}) =>
  client.request('POST', '/api/projects', { headers: auth, body: { name, description: '', ...extra } });
const list = (auth = anaAuth) => client.request('GET', '/api/projects', { headers: auth });
const names = (res) => res.body.data.map((p) => p.name);

async function createProject(name, auth = anaAuth) {
  const res = await create(name, auth);
  assert.equal(res.status, 201);
  return res.body.data.id;
}

// Puts someone straight into a project with a role (the invitation flow has its own test file).
async function addMember(projectId, user, role) {
  await models.Project.updateOne(
    { _id: projectId },
    { $push: { members: { userId: user._id, name: user.name, email: user.email, role, joinedAt: new Date() } } },
  );
}

async function addTask(projectId, number, status = 'todo') {
  return models.Task.create({
    projectId,
    taskNumber: number,
    title: `Task ${number}`,
    status,
    createdDate: '2026-12-01',
  });
}

// ---------- create ----------

test('creating a project needs a sign-in', async () => {
  const res = await client.request('POST', '/api/projects', { body: { name: 'Kardex' } });
  assert.equal(res.status, 401);
});

test('creating a project saves it with the creator as owner and a full permission list', async () => {
  const res = await create('Kardex');
  assert.equal(res.status, 201);
  assert.equal(res.body.data.currentUserRole, 'owner');
  assert.ok(res.body.data.permissions.includes('delete_project'));

  const stored = await models.Project.findById(res.body.data.id).lean();
  assert.equal(stored.name, 'Kardex');
  assert.equal(stored.archived, false);
  assert.equal(stored.members[0].email, 'ana@example.com');
});

test('project names and descriptions are validated', async () => {
  assert.equal((await create('K')).status, 400); // too short
  assert.equal((await create('x'.repeat(61))).status, 400); // too long
  assert.equal((await create('Kardex', anaAuth, { description: 'd'.repeat(281) })).status, 400);
  assert.equal(await models.Project.countDocuments(), 0);
});

test('onboarding says setup is needed until the first project exists', async () => {
  const before = await client.request('GET', '/api/projects/onboarding', { headers: anaAuth });
  assert.equal(before.body.data.needsSetup, true);
  await create('Kardex');
  const after = await client.request('GET', '/api/projects/onboarding', { headers: anaAuth });
  assert.equal(after.body.data.needsSetup, false);
  assert.equal(after.body.data.ownProjectCount, 1);
});

// ---------- list scoped to membership ----------

test('a new account sees no projects, and nobody sees projects they are not a member of', async () => {
  await create('Ana only');
  assert.deepEqual((await list(benAuth)).body.data, []);
  assert.deepEqual(names(await list(anaAuth)), ['Ana only']);
});

test('being added to a project makes it appear in that person\'s list', async () => {
  const id = await createProject('Shared');
  await addMember(id, ben, 'developer');
  assert.deepEqual(names(await list(benAuth)), ['Shared']);
  const forBen = (await list(benAuth)).body.data[0];
  assert.equal(forBen.currentUserRole, 'developer');
});

test('projects default to creation order', async () => {
  await createProject('First');
  await createProject('Second');
  await createProject('Third');
  assert.deepEqual(names(await list()), ['First', 'Second', 'Third']);
});

// ---------- per-person order ----------

test('reordering changes only my own list', async () => {
  const a = await createProject('Alpha');
  const b = await createProject('Bravo');
  const c = await createProject('Charlie');
  for (const id of [a, b, c]) await addMember(id, ben, 'developer');

  const res = await client.request('PATCH', '/api/projects/reorder', { headers: anaAuth, body: { ids: [c, a, b] } });
  assert.equal(res.status, 200);

  assert.deepEqual(names(await list(anaAuth)), ['Charlie', 'Alpha', 'Bravo']);
  assert.deepEqual(names(await list(benAuth)), ['Alpha', 'Bravo', 'Charlie']); // unchanged for Ben
  assert.equal(await models.ProjectPreference.countDocuments({ position: { $ne: null } }), 3);
});

test('a plain member can reorder their own list too', async () => {
  const a = await createProject('Alpha');
  const b = await createProject('Bravo');
  await addMember(a, ben, 'observer');
  await addMember(b, ben, 'observer');
  const res = await client.request('PATCH', '/api/projects/reorder', { headers: benAuth, body: { ids: [b, a] } });
  assert.equal(res.status, 200);
  assert.deepEqual(names(await list(benAuth)), ['Bravo', 'Alpha']);
});

test('reorder refuses duplicates, bad ids and projects the person cannot see', async () => {
  const mine = await createProject('Mine');
  const secret = await createProject('Secret', anaAuth);
  const dup = await client.request('PATCH', '/api/projects/reorder', { headers: anaAuth, body: { ids: [mine, mine] } });
  assert.equal(dup.status, 400);
  const bad = await client.request('PATCH', '/api/projects/reorder', { headers: anaAuth, body: { ids: ['nope'] } });
  assert.equal(bad.status, 400);
  const notMember = await client.request('PATCH', '/api/projects/reorder', { headers: benAuth, body: { ids: [secret] } });
  assert.equal(notMember.status, 403);
});

// ---------- favourites ----------

test('favourites belong to one person, with one preference row per person and project', async () => {
  const id = await createProject('Shared');
  await addMember(id, ben, 'developer');

  const fav = await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: anaAuth, body: { favourite: true } });
  assert.equal(fav.status, 200);
  assert.equal((await list(anaAuth)).body.data[0].favourite, true);
  assert.equal((await list(benAuth)).body.data[0].favourite, false); // Ben's own choice

  // Toggling again updates the same row instead of making a second one (unique index).
  await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: anaAuth, body: { favourite: false } });
  await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: anaAuth, body: { favourite: true } });
  assert.equal(await models.ProjectPreference.countDocuments({ projectId: id }), 1);
});

test('favourite needs a true/false value, and a non-member gets "not found"', async () => {
  const id = await createProject('Mine');
  const bad = await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: anaAuth, body: { favourite: 'yes' } });
  assert.equal(bad.status, 400);
  const outsider = await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: benAuth, body: { favourite: true } });
  assert.equal(outsider.status, 404); // does not reveal that the project exists
});

// ---------- rename and roles ----------

test('the owner can rename and describe a project', async () => {
  const id = await createProject('Old name');
  const res = await client.request('PATCH', `/api/projects/${id}`, {
    headers: anaAuth,
    body: { name: 'New name', description: 'Now described' },
  });
  assert.equal(res.status, 200);
  const stored = await models.Project.findById(id).lean();
  assert.equal(stored.name, 'New name');
  assert.equal(stored.description, 'Now described');
});

test('an invalid new name is refused and nothing changes', async () => {
  const id = await createProject('Keep me');
  const res = await client.request('PATCH', `/api/projects/${id}`, { headers: anaAuth, body: { name: 'x' } });
  assert.equal(res.status, 400);
  assert.equal((await models.Project.findById(id).lean()).name, 'Keep me');
});

test('observers and contributors cannot rename or archive the project', async () => {
  const id = await createProject('Locked');
  await addMember(id, ben, 'observer');
  const rename = await client.request('PATCH', `/api/projects/${id}`, { headers: benAuth, body: { name: 'Hacked' } });
  assert.equal(rename.status, 403);
  const archive = await client.request('PATCH', `/api/projects/${id}`, { headers: benAuth, body: { archived: true } });
  assert.equal(archive.status, 403);
  const stored = await models.Project.findById(id).lean();
  assert.equal(stored.name, 'Locked');
  assert.equal(stored.archived, false);
});

test('someone who is not a member gets "not found" for update, delete and visit', async () => {
  const id = await createProject('Private');
  for (const [method, path, body] of [
    ['PATCH', `/api/projects/${id}`, { name: 'Nope!' }],
    ['DELETE', `/api/projects/${id}`, undefined],
    ['POST', `/api/projects/${id}/visit`, {}],
  ]) {
    const res = await client.request(method, path, { headers: benAuth, body });
    assert.equal(res.status, 404, `${method} ${path}`);
  }
  assert.equal(await models.Project.countDocuments(), 1);
});

// ---------- archive and restore ----------

test('archiving moves a project to the archived list; restoring puts it back at the bottom', async () => {
  const first = await createProject('First');
  await createProject('Second');

  const archived = await client.request('PATCH', `/api/projects/${first}`, { headers: anaAuth, body: { archived: true } });
  assert.equal(archived.status, 200);
  assert.ok(archived.body.data.archivedAt);
  assert.deepEqual(names(await list()), ['Second']);
  const archivedList = await client.request('GET', '/api/projects/archived', { headers: anaAuth });
  assert.deepEqual(names(archivedList), ['First']);

  const restored = await client.request('PATCH', `/api/projects/${first}`, { headers: anaAuth, body: { archived: false } });
  assert.equal(restored.status, 200);
  assert.deepEqual(names(await list()), ['Second', 'First']); // back at the bottom
  const stored = await models.Project.findById(first).lean();
  assert.equal(stored.archived, false);
  assert.equal(stored.archivedAt, null);
});

test('archived projects are only listed for their own members', async () => {
  const id = await createProject('Old');
  await client.request('PATCH', `/api/projects/${id}`, { headers: anaAuth, body: { archived: true } });
  const forBen = await client.request('GET', '/api/projects/archived', { headers: benAuth });
  assert.deepEqual(forBen.body.data, []);
});

test('archived must be true or false', async () => {
  const id = await createProject('Mine');
  const res = await client.request('PATCH', `/api/projects/${id}`, { headers: anaAuth, body: { archived: 'yes' } });
  assert.equal(res.status, 400);
});

test('an archived project cannot receive invitations until it is restored', async () => {
  const id = await createProject('Paused');
  await client.request('PATCH', `/api/projects/${id}`, { headers: anaAuth, body: { archived: true } });
  const res = await client.request('POST', `/api/projects/${id}/invite`, {
    headers: anaAuth,
    body: { email: 'ben@example.com', role: 'observer' },
  });
  assert.equal(res.status, 409);
});

// ---------- delete rules ----------

test('a project with only one member can be deleted, and its preferences go with it', async () => {
  const id = await createProject('Solo');
  await client.request('PATCH', `/api/projects/${id}/favourite`, { headers: anaAuth, body: { favourite: true } });
  assert.equal(await models.ProjectPreference.countDocuments({ projectId: id }), 1);

  const res = await client.request('DELETE', `/api/projects/${id}`, { headers: anaAuth });
  assert.equal(res.status, 200);
  assert.equal(await models.Project.countDocuments(), 0);
  assert.equal(await models.ProjectPreference.countDocuments({ projectId: id }), 0);
});

test('a team project with unfinished tasks cannot be deleted until the tasks are done', async () => {
  const id = await createProject('Team');
  await addMember(id, ben, 'developer');
  const task = await addTask(id, 1, 'todo');

  const blocked = await client.request('DELETE', `/api/projects/${id}`, { headers: anaAuth });
  assert.equal(blocked.status, 409);
  assert.equal(await models.Project.countDocuments(), 1);

  await models.Task.updateOne({ _id: task._id }, { status: 'done' });
  const allowed = await client.request('DELETE', `/api/projects/${id}`, { headers: anaAuth });
  assert.equal(allowed.status, 200);
});

test('only the owner may delete (a contributor is refused)', async () => {
  const id = await createProject('Team');
  await addMember(id, ben, 'developer');
  const res = await client.request('DELETE', `/api/projects/${id}`, { headers: benAuth });
  assert.equal(res.status, 403);
  assert.equal(await models.Project.countDocuments(), 1);
});

// ---------- task counts ----------

test('the project list reports task counts from the real tasks (archived ones are not counted)', async () => {
  const id = await createProject('Counted');
  await addTask(id, 1, 'todo');
  await addTask(id, 2, 'done');
  await addTask(id, 3, 'in-progress');
  const hidden = await addTask(id, 4, 'todo');
  await models.Task.updateOne({ _id: hidden._id }, { archived: true });

  const project = (await list()).body.data[0];
  assert.equal(project.stats.total, 3);
});

test('a project with only finished tasks can be deleted even with several members', async () => {
  const id = await createProject('Finished');
  await addMember(id, ben, 'developer');
  await addTask(id, 1, 'done');
  const project = (await list()).body.data[0];
  assert.equal(project.canDelete, true);
});

// ---------- visit ----------

test('visiting a project saves the time', async () => {
  const id = await createProject('Visited');
  assert.equal((await models.Project.findById(id).lean()).lastVisitedAt ?? null, null);
  const res = await client.request('POST', `/api/projects/${id}/visit`, { headers: anaAuth, body: {} });
  assert.equal(res.status, 200);
  const stored = await models.Project.findById(id).lean();
  assert.ok(stored.lastVisitedAt instanceof Date);
});

test('a malformed project id is a 400, and a well-formed id that does not exist is a 404', async () => {
  for (const method of ['PATCH', 'DELETE']) {
    const bad = await client.request(method, '/api/projects/not-an-id', { headers: anaAuth, body: { name: 'Valid name' } });
    assert.equal(bad.status, 400, method);
    assert.equal(bad.body.error, 'That project id is not valid.');
  }
  const missing = await client.request('PATCH', `/api/projects/${new mongoose.Types.ObjectId()}`, {
    headers: anaAuth,
    body: { name: 'Valid name' },
  });
  assert.equal(missing.status, 404);
});
