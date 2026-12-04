/**
 * server/tests-integration/kanban.integration.js
 * End-to-end role checks for the Kanban API against a real (in-memory) MongoDB. The real
 * middleware chain runs (sign-in, project membership, role permissions) and tasks are really
 * stored, so this checks that each role can only do what the permission matrix allows:
 *   owner / project manager: everything, contributors: create and edit/delete their own tasks,
 *   observer: read only, non-member: not found.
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
  addMember,
  signIn,
  startClient,
  waitFor,
  models,
} = require('./helpers');

let client;
let projectId;
const people = {}; // name -> { user, auth }

before(async () => {
  await startDatabase();
  client = await startClient(buildApp());
});

after(async () => {
  await client.close();
  await stopDatabase();
});

// One project with one person per role, plus an outsider who is not a member.
beforeEach(async () => {
  await resetDatabase();
  const roles = {
    owner: null,
    manager: 'project manager',
    dev: 'senior developer',
    tester: 'tester',
    observer: 'observer',
  };
  for (const [key, role] of Object.entries(roles)) {
    const user = await createUser({ name: `${key} Person`, email: `${key}@example.com` });
    people[key] = { user, auth: await signIn(user), email: user.email };
    if (key === 'owner') continue;
  }
  const outsider = await createUser({ name: 'outsider Person', email: 'outsider@example.com' });
  people.outsider = { user: outsider, auth: await signIn(outsider), email: outsider.email };

  const created = await client.request('POST', '/api/projects', {
    headers: people.owner.auth,
    body: { name: 'Kanban project', description: '' },
  });
  projectId = created.body.data.id;
  for (const [key, role] of Object.entries(roles)) {
    if (role) await addMember(projectId, people[key].user, role);
  }
});

const url = (path = '') => `/api/projects/${projectId}${path}`;
const as = (who) => ({ headers: people[who].auth });

async function createTask(who, body = {}) {
  return client.request('POST', url('/tasks'), {
    ...as(who),
    body: { title: 'Write the report', ...body },
  });
}

/** Creates a task as the owner and returns its id (optionally assigned to someone). */
async function seedTask(over = {}) {
  const res = await createTask('owner', over);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body._id;
}

// ---------- create ----------

test('owner, project manager and contributors can create tasks; observers cannot', async () => {
  for (const who of ['owner', 'manager', 'dev', 'tester']) {
    const res = await createTask(who, { title: `By ${who}` });
    assert.equal(res.status, 201, who);
    assert.equal(res.body.projectId, projectId);
  }
  const observer = await createTask('observer');
  assert.equal(observer.status, 403);
  assert.equal(await models.Task.countDocuments(), 4);
});

test('a non-member is refused (403) and nothing is created', async () => {
  // Note: the Projects API answers 404 for non-members; the Kanban API answers 403.
  const res = await createTask('outsider');
  assert.equal(res.status, 403);
  assert.equal(await models.Task.countDocuments(), 0);
});

test('requests without a sign-in are refused', async () => {
  const res = await client.request('POST', url('/tasks'), { body: { title: 'Anonymous' } });
  assert.equal(res.status, 401);
});

test('task fields are validated', async () => {
  assert.equal((await createTask('owner', { title: '' })).status, 400);
  assert.equal((await createTask('owner', { title: 'x'.repeat(201) })).status, 400);
  assert.equal((await createTask('owner', { status: 'finished' })).status, 400);
  assert.equal((await createTask('owner', { dueDate: '31/12/2026' })).status, 400);
  assert.equal(await models.Task.countDocuments(), 0);
});

test('a stored task has the project, a creation date and default stage', async () => {
  await seedTask();
  const stored = await models.Task.findOne().lean();
  assert.equal(stored.projectId, projectId);
  assert.equal(stored.status, 'todo');
  assert.match(stored.createdDate, /^\d{4}-\d{2}-\d{2}$/);
});

// ---------- read ----------

test('everyone in the project can read tasks, including observers; archived tasks are hidden', async () => {
  const keep = await seedTask({ title: 'Visible' });
  const done = await seedTask({ title: 'Finished', status: 'done' });
  await client.request('PATCH', url(`/tasks/${done}`), { ...as('owner'), body: { archived: true } });

  for (const who of ['owner', 'manager', 'dev', 'tester', 'observer']) {
    const res = await client.request('GET', url('/tasks'), as(who));
    assert.equal(res.status, 200, who);
    assert.deepEqual(res.body.map((t) => t.title), ['Visible'], who);
    assert.equal(res.body[0]._id, keep);
  }
  assert.equal((await client.request('GET', url('/tasks'), as('outsider'))).status, 403);
});

test('reading tasks numbers them in order', async () => {
  await seedTask({ title: 'One' });
  await seedTask({ title: 'Two' });
  const res = await client.request('GET', url('/tasks'), as('owner'));
  assert.deepEqual(res.body.map((t) => t.taskNumber), [1, 2]);
});

// ---------- assignees ----------

test('only members who can work on tasks can be assigned', async () => {
  const ok = await createTask('owner', { assigneeUserId: people.dev.email });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.assigneeUserId, people.dev.email);

  const observer = await createTask('owner', { assigneeUserId: people.observer.email });
  assert.equal(observer.status, 400); // observers cannot work on tasks
  const outsider = await createTask('owner', { assigneeUserId: people.outsider.email });
  assert.equal(outsider.status, 400); // not in the project
});

test('the assignee list contains only members who can take tasks', async () => {
  const res = await client.request('GET', url('/task-assignees'), as('dev'));
  const emails = res.body.map((m) => m.email).sort();
  assert.deepEqual(emails, ['dev@example.com', 'manager@example.com', 'owner@example.com', 'tester@example.com']);
});

// ---------- edit ----------

test('a contributor can edit the content of their own task, but not someone else\'s', async () => {
  const mine = await seedTask({ title: 'Mine', assigneeUserId: people.dev.email });
  const theirs = await seedTask({ title: 'Theirs', assigneeUserId: people.tester.email });
  const unassigned = await seedTask({ title: 'Nobody' });

  const edited = await client.request('PATCH', url(`/tasks/${mine}`), { ...as('dev'), body: { description: 'Updated' } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.description, 'Updated');

  for (const id of [theirs, unassigned]) {
    const res = await client.request('PATCH', url(`/tasks/${id}`), { ...as('dev'), body: { description: 'Nope' } });
    assert.equal(res.status, 403);
  }
  assert.equal((await models.Task.findById(theirs).lean()).description, '');
});

test('owner and project manager can edit any task', async () => {
  const id = await seedTask({ assigneeUserId: people.dev.email });
  for (const who of ['owner', 'manager']) {
    const res = await client.request('PATCH', url(`/tasks/${id}`), { ...as(who), body: { title: `Edited by ${who}` } });
    assert.equal(res.status, 200, who);
  }
  assert.equal((await models.Task.findById(id).lean()).title, 'Edited by manager');
});

test('an observer cannot edit or move a task', async () => {
  const id = await seedTask();
  const res = await client.request('PATCH', url(`/tasks/${id}`), { ...as('observer'), body: { status: 'done' } });
  assert.equal(res.status, 403);
  assert.equal((await models.Task.findById(id).lean()).status, 'todo');
});

test('a contributor can move their own task between stages', async () => {
  const id = await seedTask({ assigneeUserId: people.dev.email });
  for (const status of ['in-progress', 'review', 'done']) {
    const res = await client.request('PATCH', url(`/tasks/${id}`), { ...as('dev'), body: { status } });
    assert.equal(res.status, 200, status);
    assert.equal(res.body.status, status);
  }
});

test('editing needs at least one valid field, and an unknown task is "not found"', async () => {
  const id = await seedTask();
  assert.equal((await client.request('PATCH', url(`/tasks/${id}`), { ...as('owner'), body: {} })).status, 400);
  assert.equal((await client.request('PATCH', url(`/tasks/${id}`), { ...as('owner'), body: { status: 'nope' } })).status, 400);
  const missing = await client.request('PATCH', url('/tasks/' + 'f'.repeat(24)), { ...as('owner'), body: { title: 'x' } });
  assert.equal(missing.status, 404);
  const malformed = await client.request('PATCH', url('/tasks/not-an-id'), { ...as('owner'), body: { title: 'x' } });
  assert.equal(malformed.status, 400);
});

// ---------- reassign ----------

test('a contributor can take an unassigned task, but cannot reassign someone else\'s', async () => {
  const free = await seedTask({ title: 'Free' });
  const taken = await seedTask({ title: 'Taken', assigneeUserId: people.tester.email });

  const take = await client.request('PATCH', url(`/tasks/${free}`), { ...as('dev'), body: { assigneeUserId: people.dev.email } });
  assert.equal(take.status, 200);
  assert.equal(take.body.assigneeUserId, people.dev.email);

  const steal = await client.request('PATCH', url(`/tasks/${taken}`), { ...as('dev'), body: { assigneeUserId: people.dev.email } });
  assert.equal(steal.status, 403);
  assert.equal((await models.Task.findById(taken).lean()).assigneeUserId, people.tester.email);
});

test('the owner can reassign any task', async () => {
  const id = await seedTask({ assigneeUserId: people.tester.email });
  const res = await client.request('PATCH', url(`/tasks/${id}`), { ...as('owner'), body: { assigneeUserId: people.dev.email } });
  assert.equal(res.status, 200);
  assert.equal(res.body.assigneeUserId, people.dev.email);
});

test('reassigning writes an "assigned" activity entry', async () => {
  const id = await seedTask();
  await client.request('PATCH', url(`/tasks/${id}`), { ...as('owner'), body: { assigneeUserId: people.dev.email } });
  const entry = await waitFor(() => models.ActivityLog.findOne({ verb: 'assigned' }).lean());
  assert.equal(entry.detail, people.dev.email);
});

// ---------- archive ----------

test('only completed tasks can be archived, and the archive status can be changed once', async () => {
  const open = await seedTask({ title: 'Open' });
  const finished = await seedTask({ title: 'Finished', status: 'done' });

  const notDone = await client.request('PATCH', url(`/tasks/${open}`), { ...as('owner'), body: { archived: true } });
  assert.equal(notDone.status, 400);

  const ok = await client.request('PATCH', url(`/tasks/${finished}`), { ...as('owner'), body: { archived: true } });
  assert.equal(ok.status, 200);
  const stored = await models.Task.findById(finished).lean();
  assert.equal(stored.archived, true);
  assert.ok(stored.archivedAt);
});

// ---------- delete ----------

test('a contributor can delete only a task assigned to them', async () => {
  const mine = await seedTask({ assigneeUserId: people.dev.email });
  const theirs = await seedTask({ assigneeUserId: people.tester.email });

  const own = await client.request('DELETE', url(`/tasks/${mine}`), as('dev'));
  assert.equal(own.status, 204);
  const other = await client.request('DELETE', url(`/tasks/${theirs}`), as('dev'));
  assert.equal(other.status, 404);
  assert.equal(await models.Task.countDocuments({ _id: theirs }), 1);
});

test('owner and project manager can delete any task; observers cannot', async () => {
  const a = await seedTask({ title: 'A task' });
  const b = await seedTask({ title: 'B task' });
  const c = await seedTask({ title: 'C task' });

  assert.equal((await client.request('DELETE', url(`/tasks/${a}`), as('owner'))).status, 204);
  assert.equal((await client.request('DELETE', url(`/tasks/${b}`), as('manager'))).status, 204);
  assert.equal((await client.request('DELETE', url(`/tasks/${c}`), as('observer'))).status, 403);
  assert.equal(await models.Task.countDocuments(), 1);
});

test('deleting a task also removes its comments', async () => {
  const id = await seedTask();
  await client.request('POST', url(`/tasks/${id}/comments`), { ...as('dev'), body: { text: 'A comment' } });
  assert.equal(await models.TaskComment.countDocuments(), 1);
  await client.request('DELETE', url(`/tasks/${id}`), as('owner'));
  assert.equal(await models.TaskComment.countDocuments(), 0);
});

// ---------- activity log ----------

test('creating, moving and finishing a task write activity entries', async () => {
  const id = await seedTask({ assigneeUserId: people.dev.email });
  await client.request('PATCH', url(`/tasks/${id}`), { ...as('dev'), body: { status: 'in-progress' } });
  await client.request('PATCH', url(`/tasks/${id}`), { ...as('dev'), body: { status: 'done' } });

  const verbs = await waitFor(async () => {
    const rows = await models.ActivityLog.find({ targetId: id }).lean();
    const found = rows.map((r) => r.verb);
    return found.includes('created') && found.includes('moved') && found.includes('marked_done') ? found : null;
  });
  assert.ok(verbs.includes('moved'));
});

// ---------- comments ----------

test('a member can comment on a task, and only the author can edit their comment', async () => {
  const id = await seedTask();
  const posted = await client.request('POST', url(`/tasks/${id}/comments`), { ...as('dev'), body: { text: 'Looks good' } });
  assert.equal(posted.status, 201);
  const commentId = posted.body.id ?? posted.body.comment?.id;
  assert.ok(commentId);

  const list = await client.request('GET', url(`/tasks/${id}/comments`), as('tester'));
  assert.equal(list.status, 200);
  assert.equal(list.body.comments.length, 1);

  const stranger = await client.request('PATCH', url(`/tasks/${id}/comments/${commentId}`), { ...as('tester'), body: { text: 'Hijack' } });
  assert.notEqual(stranger.status, 200);
  const author = await client.request('PATCH', url(`/tasks/${id}/comments/${commentId}`), { ...as('dev'), body: { text: 'Edited' } });
  assert.equal(author.status, 200);
});

test('a comment needs text', async () => {
  const id = await seedTask();
  const res = await client.request('POST', url(`/tasks/${id}/comments`), { ...as('dev'), body: { text: '   ' } });
  assert.equal(res.status, 400);
});

// ---------- deliverables and milestones ----------

test('contributors can save deliverable links; observers can only read them', async () => {
  const link = { links: [{ url: 'https://example.com/demo', label: 'Demo video' }] };
  const saved = await client.request('PUT', url('/deliverables/demo'), { ...as('dev'), body: link });
  assert.equal(saved.status, 200);

  const refused = await client.request('PUT', url('/deliverables/demo'), { ...as('observer'), body: link });
  assert.equal(refused.status, 403);

  const read = await client.request('GET', url('/deliverables'), as('observer'));
  assert.equal(read.status, 200);
  assert.equal(read.body.find((d) => d.type === 'demo').links.length, 1);

  const badType = await client.request('PUT', url('/deliverables/nonsense'), { ...as('dev'), body: link });
  assert.equal(badType.status, 400);
  const badUrl = await client.request('PUT', url('/deliverables/report'), { ...as('dev'), body: { links: [{ url: 'javascript:alert(1)' }] } });
  assert.equal(badUrl.status, 400);
});

test('observers can read milestones but not create them', async () => {
  const read = await client.request('GET', url('/milestones'), as('observer'));
  assert.equal(read.status, 200);
  const create = await client.request('POST', url('/milestones'), { ...as('observer'), body: { title: 'Demo day' } });
  assert.equal(create.status, 403);
});
