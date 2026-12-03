/**
 * server/tests/activityRoutes.test.js
 * Purpose: HTTP contract tests for GET /api/dashboard/activity (the feed behind the dashboard's
 * "Recent activity" card and the #activity page) and for getActivityVisibility() in
 * middleware/projectPermissions.js, which decides what each role may see.
 *
 * Uses injected model doubles (same pattern as dashboard.test.js), so no database is needed.
 * Run from server/: node --test tests/activityRoutes.test.js
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createDashboardRouter = require('../routes/dashboardRoutes');
const { getActivityVisibility } = require('../middleware/projectPermissions');

const ME = { _id: 'u1', email: 'me@example.com', name: 'Me' };

// A project the signed-in user belongs to, with the given role.
const project = (id, role, name = `Project ${id}`) => ({
  _id: id,
  name,
  members: [{ userId: 'u1', email: ME.email, role }],
});

// ActivityLog double: find(query).sort().limit().lean() over an in-memory list. It records the
// query and limit so tests can check what the route asked for.
function makeActivityModel(entries) {
  const calls = [];
  return {
    calls,
    find(query) {
      const call = { query, limit: null };
      calls.push(call);
      return {
        sort: () => ({
          limit: (n) => {
            call.limit = n;
            return {
              lean: async () =>
                entries.filter((e) => query.projectId.$in.includes(String(e.projectId))).slice(0, n),
            };
          },
        }),
      };
    },
  };
}

const entry = (over) => ({
  _id: 'e1',
  verb: 'created',
  targetType: 'task',
  targetId: 'task-1',
  targetTitle: 'Fix bug',
  projectId: 'p1',
  projectName: 'Project p1',
  actorEmail: 'other@example.com',
  actorName: 'Other',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  ...over,
});

async function get(projects, entries, query = '') {
  const model = makeActivityModel(entries);
  const app = express();
  app.use((req, _res, next) => {
    req.user = ME;
    next();
  });
  app.use(
    '/api/dashboard',
    createDashboardRouter({
      findMemberProjects: async () => projects,
      getActivityModel: () => model,
    }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/activity${query}`);
    return { status: res.status, body: await res.json(), model };
  } finally {
    server.close();
  }
}

test('activity: returns entries with the fields the client needs', async () => {
  const { status, body } = await get([project('p1', 'owner')], [entry()]);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 1);
  assert.deepEqual(body.data[0], {
    id: 'e1',
    verb: 'created',
    kind: 'task',
    targetType: 'task',
    targetId: 'task-1',
    targetTitle: 'Fix bug',
    projectId: 'p1',
    projectName: 'Project p1',
    detail: '',
    actorEmail: 'other@example.com',
    actorName: 'Other',
    inviterEmail: null,
    inviterName: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    mine: false,
  });
});

test('activity: flags entries done by the signed-in user as mine', async () => {
  const { body } = await get([project('p1', 'owner')], [entry({ actorEmail: ME.email })]);
  assert.equal(body.data[0].mine, true);
});

test('activity: joined_project entries are membership kind and carry the inviter', async () => {
  const { body } = await get(
    [project('p1', 'owner')],
    [entry({ verb: 'joined_project', targetType: 'project', targetId: null, inviterEmail: 'boss@example.com', inviterName: 'Boss' })],
  );
  assert.equal(body.data[0].kind, 'membership');
  assert.equal(body.data[0].targetId, null);
  assert.equal(body.data[0].inviterName, 'Boss');
});

test('activity: only reads projects the user is a member of', async () => {
  const { body } = await get(
    [project('p1', 'owner')],
    [entry({ _id: 'a', projectId: 'p1' }), entry({ _id: 'b', projectId: 'other-project' })],
  );
  assert.deepEqual(body.data.map((e) => e.id), ['a']);
});

test('activity: a user with no projects gets an empty list', async () => {
  const { body, model } = await get([], [entry()]);
  assert.deepEqual(body, { ok: true, data: [] });
  assert.equal(model.calls.length, 0);
});

test('activity: ?projectId= narrows the feed to that project', async () => {
  const projects = [project('p1', 'owner'), project('p2', 'owner')];
  const entries = [entry({ _id: 'a', projectId: 'p1' }), entry({ _id: 'b', projectId: 'p2' })];
  const { body } = await get(projects, entries, '?projectId=p2');
  assert.deepEqual(body.data.map((e) => e.id), ['b']);
});

test('activity: a projectId the user is not a member of leaks nothing', async () => {
  const { body } = await get(
    [project('p1', 'owner')],
    [entry({ _id: 'a', projectId: 'p1' }), entry({ _id: 'secret', projectId: 'p9' })],
    '?projectId=p9',
  );
  assert.deepEqual(body, { ok: true, data: [] });
});

test('activity: limit defaults to 30, is clamped to 1..100 and ignores junk', async () => {
  const limitFor = async (query) => (await get([project('p1', 'owner')], [], query)).model.calls[0].limit;
  assert.equal(await limitFor(''), 30);
  assert.equal(await limitFor('?limit=5'), 5);
  assert.equal(await limitFor('?limit=1000'), 100);
  assert.equal(await limitFor('?limit=0'), 30);
  assert.equal(await limitFor('?limit=-4'), 1);
  assert.equal(await limitFor('?limit=abc'), 30);
});

// ---- role-based visibility ----

const mixed = [
  entry({ _id: 'task', verb: 'moved' }),
  entry({ _id: 'join', verb: 'joined_project', targetType: 'project' }),
];

test('activity: owners and contributors see task and membership events', async () => {
  for (const role of ['owner', 'project manager', 'developer', 'senior developer', 'designer', 'tester']) {
    const { body } = await get([project('p1', role)], mixed);
    assert.deepEqual(body.data.map((e) => e.id).sort(), ['join', 'task'], role);
  }
});

test('activity: observers only see membership events', async () => {
  const { body } = await get([project('p1', 'observer')], mixed);
  assert.deepEqual(body.data.map((e) => e.id), ['join']);
});

test('activity: the role filter is applied per project', async () => {
  const projects = [project('p1', 'observer'), project('p2', 'owner')];
  const entries = [
    entry({ _id: 'p1-task', projectId: 'p1', verb: 'moved' }),
    entry({ _id: 'p2-task', projectId: 'p2', verb: 'moved' }),
  ];
  const { body } = await get(projects, entries);
  assert.deepEqual(body.data.map((e) => e.id), ['p2-task']);
});

test('activity: reports viewerRole and viewerActivityKinds when one project is chosen', async () => {
  const { body } = await get([project('p1', 'observer')], mixed, '?projectId=p1');
  assert.equal(body.viewerRole, 'observer');
  assert.deepEqual(body.viewerActivityKinds, ['membership']);
});

test('activity: a contributor is told they can see both kinds', async () => {
  const { body } = await get([project('p1', 'developer')], mixed, '?projectId=p1');
  assert.equal(body.viewerRole, 'developer');
  assert.deepEqual(body.viewerActivityKinds, ['task', 'membership']);
});

test('activity: viewerRole is null for "All projects" because roles can differ', async () => {
  const { body } = await get([project('p1', 'observer')], mixed);
  assert.equal(body.viewerRole, null);
  assert.equal(body.viewerActivityKinds, null);
});

test('activity: a project the user cannot see reveals no role', async () => {
  const { body } = await get([project('p1', 'owner')], mixed, '?projectId=p9');
  assert.deepEqual(body.data, []);
  assert.ok(!body.viewerRole);
});

// ---- getActivityVisibility ----

test('getActivityVisibility: every contributor role sees task and membership events', () => {
  for (const role of ['owner', 'project manager', 'member', 'senior developer', 'junior developer', 'designer', 'ui designer', 'tester', 'developer']) {
    assert.deepEqual(getActivityVisibility(role), ['task', 'membership'], role);
  }
});

test('getActivityVisibility: observers see membership events only', () => {
  assert.deepEqual(getActivityVisibility('observer'), ['membership']);
});

test('getActivityVisibility: is case-insensitive about the role name', () => {
  assert.deepEqual(getActivityVisibility('Observer'), ['membership']);
  assert.deepEqual(getActivityVisibility('OWNER'), ['task', 'membership']);
});

test('getActivityVisibility: unknown or missing roles get the most restrictive view', () => {
  assert.deepEqual(getActivityVisibility('janitor'), ['membership']);
  assert.deepEqual(getActivityVisibility(undefined), ['membership']);
  assert.deepEqual(getActivityVisibility('__proto__'), ['membership']);
});
