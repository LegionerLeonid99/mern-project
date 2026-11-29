// server/tests/projectRoutes.test.js
// HTTP tests for the /api/projects routes. They need no database:
// the Project model's database calls (find, findById, create...) are replaced with fake ones
// that work on a small list in memory. The projects themselves are real Project documents,
// so archive(), restore(), canBeDeleted() and the rest of the model rules still run for real.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const ProjectOrder = require('../models/ProjectOrder');
const projectRoutes = require('../routes/projectRoutes');

const ME = 'me@test.com';
const OTHER = 'other@test.com';

let docs = []; // the "database": the projects that exist right now
let updates = []; // what Project.updateOne was asked to do
let savedOrders = {}; // the project order each person saved: userKey -> list of project ids
let currentUser; // the signed-in user for the next request (undefined means the demo user)

// Adds a project to the fake database. It gets fake save() and deleteOne() so nothing is sent anywhere.
function addProject(fields) {
  const doc = new Project({
    name: 'Test project',
    members: [{ name: 'Owner', email: ME, role: 'owner' }],
    ...fields,
  });
  doc.save = async () => doc;
  doc.deleteOne = async () => {
    docs = docs.filter((item) => item !== doc);
  };
  docs.push(doc);
  return doc;
}

// The fake database calls that the routes use.
const original = {};
const originalOrder = {};
function installFakes() {
  for (const name of ['find', 'findOne', 'findById', 'create', 'updateOne']) original[name] = Project[name];
  for (const name of ['findOne', 'updateOne']) originalOrder[name] = ProjectOrder[name];

  // Understands only the two things the routes ask for: archived true / $ne true, and members.email.
  const matches = (doc, query) =>
    (query.archived === true ? doc.archived === true : !doc.archived) &&
    (query['members.email'] === undefined || doc.members.some((member) => member.email === query['members.email']));

  Project.find = (query) => ({ sort: async () => docs.filter((doc) => matches(doc, query)) });
  Project.findById = async (id) => docs.find((doc) => String(doc._id) === String(id)) || null;
  // nextOrder() asks for the active project with the highest order number.
  Project.findOne = () => ({
    sort: async () => docs.filter((doc) => !doc.archived).sort((a, b) => b.order - a.order)[0] || null,
  });
  Project.create = async (data) => addProject(data);
  Project.updateOne = async (filter, change) => {
    updates.push({ filter, change });
  };
  // The personal project order (ProjectOrder) is kept in the savedOrders object instead of the database.
  ProjectOrder.findOne = (query) => ({
    lean: async () => (savedOrders[query.userKey] ? { projectIds: savedOrders[query.userKey] } : null),
  });
  ProjectOrder.updateOne = async (filter, change) => {
    savedOrders[filter.userKey] = change.$set.projectIds;
  };
}
function removeFakes() {
  Object.assign(Project, original);
  Object.assign(ProjectOrder, originalOrder);
}

// Starts the router on a free port, runs the checks, then stops it.
async function withServer(check) {
  docs = [];
  updates = [];
  savedOrders = {};
  currentUser = { email: ME, name: 'Me' };
  installFakes();
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = currentUser;
    next();
  });
  app.use('/api/projects', projectRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  try {
    await check(call);
  } finally {
    removeFakes();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

test('GET /: only returns the projects the user is a member of', () =>
  withServer(async (call) => {
    addProject({ name: 'Mine' });
    addProject({ name: 'Not mine', members: [{ name: 'Other', email: OTHER, role: 'owner' }] });
    const { status, body } = await call('/');
    assert.equal(status, 200);
    assert.deepEqual(body.data.map((project) => project.name), ['Mine']);
  }));

test('GET /: archived projects are not in the main list, but are in /archived', () =>
  withServer(async (call) => {
    addProject({ name: 'Active' });
    addProject({ name: 'Old', archived: true, archivedAt: new Date() });
    addProject({ name: 'Old but not mine', archived: true, members: [{ name: 'Other', email: OTHER }] });
    assert.deepEqual((await call('/')).body.data.map((p) => p.name), ['Active']);
    assert.deepEqual((await call('/archived')).body.data.map((p) => p.name), ['Old']);
  }));

test('POST /: creates a project with the creator as owner and saves the invites with a role', () =>
  withServer(async (call) => {
    const { status, body } = await call('/', 'POST', { name: 'New one', invites: ['  Anna@Test.com '] });
    assert.equal(status, 201);
    assert.equal(body.data.name, 'New one');
    assert.deepEqual(body.data.invites, ['anna@test.com']);
    const saved = docs[0];
    assert.equal(saved.members[0].email, ME);
    assert.equal(saved.members[0].role, 'owner');
    assert.equal(saved.inviteDetails[0].email, 'anna@test.com');
    assert.equal(saved.inviteDetails[0].role, 'member');
  }));

test('POST /: a name that is too short gives 400 and nothing is saved', () =>
  withServer(async (call) => {
    const { status, body } = await call('/', 'POST', { name: 'A' });
    assert.equal(status, 400);
    assert.match(body.error, /2 and 60/);
    assert.equal(docs.length, 0);
  }));

test('PATCH /:id: archive then restore (restore puts it at the bottom of the active list)', () =>
  withServer(async (call) => {
    const project = addProject({ name: 'Cycle' });
    addProject({ name: 'Second', order: 1 });

    const archived = await call(`/${project._id}`, 'PATCH', { archived: true });
    assert.equal(archived.status, 200);
    assert.equal(project.archived, true);
    assert.ok(project.archivedAt);

    const restored = await call(`/${project._id}`, 'PATCH', { archived: false });
    assert.equal(restored.status, 200);
    assert.equal(project.archived, false);
    assert.equal(project.archivedAt, null);
    assert.equal(project.order, 2); // Second has order 1, so it goes below it (a count would have given 1)
  }));

test('PATCH /:id: archived must be true or false', () =>
  withServer(async (call) => {
    const project = addProject({});
    assert.equal((await call(`/${project._id}`, 'PATCH', { archived: 'yes' })).status, 400);
  }));

test("a project the user is not a member of gives 404 (rename, archive, delete, visit and invite)", () =>
  withServer(async (call) => {
    const theirs = addProject({ members: [{ name: 'Other', email: OTHER, role: 'owner' }] });
    const id = theirs._id;
    assert.equal((await call(`/${id}`, 'PATCH', { name: 'Hijacked' })).status, 404);
    assert.equal((await call(`/${id}`, 'DELETE')).status, 404);
    assert.equal((await call(`/${id}/visit`, 'POST')).status, 404);
    assert.equal((await call(`/${id}/invite`, 'POST', { email: 'a@b.co' })).status, 404);
    assert.equal(theirs.name, 'Test project'); // nothing changed
    assert.equal(docs.length, 1);
  }));

test('a bad project id gives 400', () =>
  withServer(async (call) => {
    assert.equal((await call('/not-an-id', 'PATCH', { name: 'Whatever' })).status, 400);
  }));

test('DELETE /:id: blocked while tasks are unfinished and there are other members', () =>
  withServer(async (call) => {
    const project = addProject({
      tasksTotal: 4,
      tasksDone: 1,
      members: [
        { name: 'Me', email: ME, role: 'owner' },
        { name: 'Other', email: OTHER },
      ],
    });
    const { status, body } = await call(`/${project._id}`, 'DELETE');
    assert.equal(status, 409);
    assert.match(body.error, /can only be deleted/);
    assert.equal(docs.length, 1);
  }));

test('DELETE /:id: allowed when the user is the only member', () =>
  withServer(async (call) => {
    const project = addProject({ tasksTotal: 4, tasksDone: 1 });
    const { status } = await call(`/${project._id}`, 'DELETE');
    assert.equal(status, 200);
    assert.equal(docs.length, 0);
  }));

test('POST /:id/visit: saves the time of the visit', () =>
  withServer(async (call) => {
    const project = addProject({});
    const { status, body } = await call(`/${project._id}/visit`, 'POST');
    assert.equal(status, 200);
    assert.ok(body.data.lastVisitedAt);
    assert.equal(updates.length, 1);
    assert.ok(updates[0].change.lastVisitedAt instanceof Date);
  }));

test('POST /:id/invite: saves the invite with a role, and rejects members and repeated invites', () =>
  withServer(async (call) => {
    const project = addProject({});
    const first = await call(`/${project._id}/invite`, 'POST', { email: 'New@Test.com' });
    assert.equal(first.status, 201);
    assert.deepEqual(project.invites, ['new@test.com']);
    assert.equal(project.inviteDetails[0].role, 'member');

    assert.equal((await call(`/${project._id}/invite`, 'POST', { email: 'new@test.com' })).status, 409); // already invited
    assert.equal((await call(`/${project._id}/invite`, 'POST', { email: ME })).status, 409); // already a member
    assert.equal((await call(`/${project._id}/invite`, 'POST', { email: 'nope' })).status, 400); // not an email
  }));

test('POST /: each invite is saved with the role that was chosen, and a role that does not exist gives 400', () =>
  withServer(async (call) => {
    const { status, body } = await call('/', 'POST', {
      name: 'With roles',
      invites: [{ email: 'anna@test.com', role: 'designer' }, { email: 'ben@test.com', role: 'Tester' }, 'cara@test.com'],
    });
    assert.equal(status, 201);
    assert.deepEqual(docs[0].inviteDetails.map((i) => [i.email, i.role]), [
      ['anna@test.com', 'designer'],
      ['ben@test.com', 'tester'],
      ['cara@test.com', 'member'],
    ]);
    assert.deepEqual(body.data.generatedInvitations.map((i) => i.role), ['designer', 'tester', 'member']);

    const bad = await call('/', 'POST', { name: 'Bad role', invites: [{ email: 'a@test.com', role: 'owner' }] });
    assert.equal(bad.status, 400);
    assert.equal(docs.length, 1); // nothing was saved for the bad one
  }));

test('POST /:id/invite: saves the chosen role, and only an owner can invite a project manager', () =>
  withServer(async (call) => {
    const mine = addProject({});
    assert.equal((await call(`/${mine._id}/invite`, 'POST', { email: 'a@test.com', role: 'Tester' })).status, 201);
    assert.equal(mine.inviteDetails[0].role, 'tester');
    assert.equal((await call(`/${mine._id}/invite`, 'POST', { email: 'b@test.com', role: 'owner' })).status, 400);

    const managed = addProject({ members: [{ name: 'Me', email: ME, role: 'project manager' }] });
    assert.equal((await call(`/${managed._id}/invite`, 'POST', { email: 'c@test.com', role: 'project manager' })).status, 403);
    assert.equal((await call(`/${managed._id}/invite`, 'POST', { email: 'c@test.com', role: 'designer' })).status, 201);
  }));

// A signed-in account on a connected database uses one atomic update to save the invite.
// The tests pretend the database is connected and replace findOneAndUpdate, to look at what the route asks for.
async function withConnectedUser(fakeUpdate, check) {
  const originalUpdate = Project.findOneAndUpdate;
  Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1, configurable: true });
  Project.findOneAndUpdate = fakeUpdate;
  try {
    await withServer(async (call) => {
      currentUser = { _id: 'abc123', email: ME, name: 'Me' }; // an account has an id (the demo user has none)
      await check(call);
    });
  } finally {
    Project.findOneAndUpdate = originalUpdate;
    delete mongoose.connection.readyState; // back to the real value
  }
}

test('POST /:id/invite (signed in): the inviter is matched by user id or email, so older projects work too', () => {
  const asked = [];
  return withConnectedUser(
    async (filter, update) => {
      asked.push({ filter, update });
      const project = docs[0];
      project.invites.push(update.$addToSet.invites);
      project.inviteDetails.push(update.$push.inviteDetails);
      return project;
    },
    async (call) => {
      const project = addProject({ members: [{ name: 'Me', email: ME, role: 'owner' }] }); // no userId saved on the member
      const { status, body } = await call(`/${project._id}/invite`, 'POST', { email: 'New@Test.com', role: 'designer' });
      assert.equal(status, 201);
      assert.equal(body.data.generatedInvitation.role, 'designer');

      const [{ filter, update }] = asked;
      assert.equal(filter.members.$elemMatch.role, 'owner');
      assert.deepEqual(filter.members.$elemMatch.$or, [{ userId: 'abc123' }, { email: ME }]);
      assert.deepEqual(filter['inviteDetails.email'], { $ne: 'new@test.com' }); // nobody is invited twice
      assert.equal(update.$push.inviteDetails.role, 'designer');
    },
  );
});

test('POST /:id/invite (signed in): gives 409 when the project changed while the invite was being saved', () =>
  withConnectedUser(
    async () => null, // the database found nothing that still matches
    async (call) => {
      const project = addProject({});
      const { status, body } = await call(`/${project._id}/invite`, 'POST', { email: 'a@test.com', role: 'member' });
      assert.equal(status, 409);
      assert.match(body.error, /changed/);
      assert.equal(project.invites.length, 0); // nothing was saved
    },
  ));

test('PATCH /reorder: needs a list of valid project ids', () =>
  withServer(async (call) => {
    assert.equal((await call('/reorder', 'PATCH', { ids: ['x'] })).status, 400);
    assert.equal((await call('/reorder', 'PATCH', {})).status, 400);
    const project = addProject({});
    assert.equal((await call('/reorder', 'PATCH', { ids: [String(project._id), String(project._id)] })).status, 400); // twice
    assert.equal((await call('/reorder', 'PATCH', { ids: [String(project._id)] })).status, 200);
    assert.deepEqual(savedOrders[ME], [String(project._id)]);
  }));

test('PATCH /reorder: saves the order for this person only, and GET / shows it', () =>
  withServer(async (call) => {
    const a = addProject({ name: 'A', order: 0 });
    const b = addProject({ name: 'B', order: 1 });
    const c = addProject({ name: 'C', order: 2 });
    const names = async () => (await call('/')).body.data.map((p) => p.name);
    assert.deepEqual(await names(), ['A', 'B', 'C']); // nothing saved yet: the default order

    assert.equal((await call('/reorder', 'PATCH', { ids: [String(c._id), String(a._id), String(b._id)] })).status, 200);
    assert.deepEqual(await names(), ['C', 'A', 'B']);

    // Somebody else still sees the default order, because the order is not shared.
    currentUser = { email: OTHER, name: 'Other' };
    [a, b, c].forEach((project) => project.members.push({ name: 'Other', email: OTHER, role: 'member' }));
    assert.deepEqual(await names(), ['A', 'B', 'C']);
  }));

test('PATCH /reorder: a plain member can reorder, and a project they never moved goes after the others', () =>
  withServer(async (call) => {
    const a = addProject({ name: 'A', order: 0, members: [{ name: 'Me', email: ME, role: 'member' }] });
    const b = addProject({ name: 'B', order: 1, members: [{ name: 'Me', email: ME, role: 'observer' }] });
    assert.equal((await call('/reorder', 'PATCH', { ids: [String(b._id), String(a._id)] })).status, 200);
    addProject({ name: 'New', order: 2, members: [{ name: 'Me', email: ME, role: 'member' }] });
    assert.deepEqual((await call('/')).body.data.map((p) => p.name), ['B', 'A', 'New']);
  }));

test('PATCH /reorder: a project the person is not a member of gives 403 and nothing is saved', () =>
  withServer(async (call) => {
    const mine = addProject({ name: 'Mine' });
    const theirs = addProject({ name: 'Theirs', members: [{ name: 'Other', email: OTHER, role: 'owner' }] });
    assert.equal((await call('/reorder', 'PATCH', { ids: [String(mine._id), String(theirs._id)] })).status, 403);
    assert.deepEqual(savedOrders, {});
  }));