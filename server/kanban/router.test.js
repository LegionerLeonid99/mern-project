const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createKanbanRouter = require('./router');
const { taskFields, deliverableLinks } = require('./validation');

test('task validation rejects invalid data and excludes client-controlled fields', () => {
  for (const value of [
    {},
    { title: ' ' },
    { title: 'Task', status: 'other' },
    { title: 'Task', dueDate: '2026-02-30' },
  ]) {
    assert.throws(() => taskFields(value), { status: 400 });
  }
  assert.throws(() => taskFields({ projectId: 'other' }, true), { status: 400 });
  const fields = taskFields({
    title: ' Task ',
    projectId: 'other',
    createdDate: '1900-01-01',
    contextUpdatedAt: 'fake',
    $set: {},
  });
  assert.equal(fields.title, 'Task');
  assert.equal(fields.projectId, undefined);
  assert.equal(fields.createdDate, undefined);
  assert.equal(fields.contextUpdatedAt, undefined);
  assert.equal(taskFields({ title: 'Leap', dueDate: '2028-02-29' }).dueDate, '2028-02-29');
  assert.deepEqual(taskFields({ status: 'done' }, true), { status: 'done' });
});

test('deliverable URL validation permits web links and rejects executable URLs', () => {
  for (const url of [
    'javascript:alert(1)',
    'file:///tmp/a',
    'example.com',
    'https://user:password@example.com',
  ]) {
    assert.throws(() => deliverableLinks({ links: [{ url }] }), { status: 400 });
  }
  assert.deepEqual(deliverableLinks({ links: [{ url: 'https://example.com/demo', title: '' }] }), [
    { title: 'example.com', url: 'https://example.com/demo' },
  ]);
});

// HTTP contract tests with in-memory model doubles: no real team data is read or changed.
function models() {
  let sequence = 0;
  const records = [];
  const groups = [];
  const matches = (record, query) =>
    Object.entries(query).every(([key, value]) => record[key] === value);
  const lean = (value) => ({ lean: async () => value });
  return {
    Task: {
      find: (query) => ({ sort: () => lean(records.filter((item) => matches(item, query))) }),
      create: async (fields) => {
        const task = { ...fields, _id: (++sequence).toString(16).padStart(24, '0') };
        records.push(task);
        return task;
      },
      findOne: (query) => lean(records.find((item) => matches(item, query))),
      findOneAndUpdate: async (query, update) => {
        const task = records.find((item) => matches(item, query));
        if (task) Object.assign(task, update.$set);
        return task;
      },
      findOneAndDelete: async (query) => {
        const index = records.findIndex((item) => matches(item, query));
        return index < 0 ? null : records.splice(index, 1)[0];
      },
    },
    Deliverable: {
      find: (query) => lean(groups.filter((item) => matches(item, query))),
      findOneAndUpdate: async (query, update) => {
        let group = groups.find((item) => matches(item, query));
        if (!group) {
          group = { ...query };
          groups.push(group);
        }
        Object.assign(group, update.$set);
        return group;
      },
    },
  };
}

test('HTTP CRUD, project scoping, context timestamps, deliverables and database errors', async (t) => {
  const app = express();
  app.use(express.json());
  let ready = true;
  app.use('/api/projects/:projectId', createKanbanRouter({ ...models(), isReady: () => ready }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;
  async function request(project, path, method = 'GET', body) {
    const response = await fetch(`${base}/${project}${path}`, {
      method,
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    return {
      status: response.status,
      data: response.status === 204 ? null : await response.json(),
    };
  }
  assert.equal((await request('a', '/tasks', 'POST', { title: ' ' })).status, 400);
  const created = await request('a', '/tasks', 'POST', {
    title: 'Write tests',
    context: 'Prompt and results',
    contextTool: 'ChatGPT',
    projectId: 'b',
  });
  assert.equal(created.status, 201);
  const task = created.data;
  assert.equal(task.projectId, 'a');
  assert.ok(task.contextUpdatedAt);
  assert.equal((await request('a', '/tasks')).data.length, 1);
  assert.deepEqual((await request('b', '/tasks')).data, []);
  assert.equal(
    (await request('b', `/tasks/${task._id}`, 'PATCH', { title: 'Wrong project' })).status,
    404,
  );
  assert.equal((await request('b', `/tasks/${task._id}`, 'DELETE')).status, 404);
  for (const status of ['in-progress', 'review', 'done']) {
    const moved = await request('a', `/tasks/${task._id}`, 'PATCH', { status });
    assert.equal(moved.data.status, status);
    assert.equal(moved.data.context, 'Prompt and results');
    assert.equal(moved.data.contextUpdatedAt, task.contextUpdatedAt);
  }
  const updated = await request('a', `/tasks/${task._id}`, 'PATCH', {
    title: 'Updated',
    context: 'Next prompt',
  });
  assert.equal(updated.data.title, 'Updated');
  assert.equal(updated.data.context, 'Next prompt');
  assert.ok(new Date(updated.data.contextUpdatedAt) >= new Date(task.contextUpdatedAt));
  assert.equal((await request('a', '/tasks/not-an-id', 'DELETE')).status, 400);
  assert.equal((await request('a', '/deliverables')).data.length, 4);
  const links = [{ title: 'Demo build', url: 'https://example.com' }];
  assert.equal((await request('a', '/deliverables/demo', 'PUT', { links })).status, 200);
  assert.deepEqual(
    (await request('a', '/deliverables')).data.find((item) => item.type === 'demo').links,
    links,
  );
  assert.deepEqual(
    (await request('b', '/deliverables')).data.find((item) => item.type === 'demo').links,
    [],
  );
  assert.equal((await request('a', '/deliverables/unknown', 'PUT', { links })).status, 400);
  assert.equal(
    (await request('a', '/deliverables/demo', 'PUT', { links: [{ url: 'javascript:alert(1)' }] }))
      .status,
    400,
  );
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 204);
  assert.deepEqual((await request('a', '/tasks')).data, []);
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 404);
  ready = false;
  assert.equal((await request('a', '/tasks')).status, 503);
});
