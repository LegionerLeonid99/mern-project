// Tests for api/tasks.js: the Kanban API client (board, tasks, deliverables, milestones,
// calendar, comments and prompt records): URLs, methods, bodies, data checks and errors.
// fetch is faked.
import {
  createTask,
  deleteMilestone,
  deleteTask,
  deleteTaskComment,
  deleteTaskPromptRecord,
  loadBoard,
  loadMilestones,
  loadPersonalCalendar,
  loadTaskAssignees,
  loadTaskComments,
  loadTaskPromptRecords,
  saveCurrentBriefing,
  saveDeliverable,
  saveMilestone,
  saveTaskComment,
  saveTaskPromptRecord,
  setMilestoneTaskLink,
  updateTask,
} from './tasks.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const task = (over = {}) => ({ _id: 't1', title: 'Write report', status: 'todo', ...over });
const groups = ['presentation', 'demo', 'report', 'documentation'].map((type) => ({
  type,
  links: [{ _id: `${type}-1`, url: `https://example.com/${type}` }],
}));
const ok = (body) => ({ body });
const base = `${API_BASE}/api/projects`;

describe('loadBoard', () => {
  test('loads tasks and deliverables together and adds ids and labels', async () => {
    const fetchFn = mockFetch(ok([task()]), ok(groups));
    const board = await loadBoard('p1');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(board.tasks[0]).toMatchObject({ id: 't1', title: 'Write report' });
    expect(board.anchors.map((a) => a.id)).toEqual(['presentation', 'demo', 'report', 'documentation']);
    expect(board.anchors[0].label).toBeTruthy();
    expect(board.anchors[0].links[0].id).toBe('presentation-1');
  });

  test('a project id is required', async () => {
    await expect(loadBoard('')).rejects.toThrow('A project ID is required.');
  });

  test('rejects data that is not in the expected shape', async () => {
    mockFetch(ok({ not: 'a list' }), ok(groups));
    await expect(loadBoard('p1')).rejects.toThrow('The server returned invalid board data.');
    mockFetch(ok([task()]), ok(groups.slice(1)));
    await expect(loadBoard('p1')).rejects.toThrow('The server returned incomplete deliverables.');
    mockFetch(ok([{ title: 'No id' }]), ok(groups));
    await expect(loadBoard('p1')).rejects.toThrow('The server returned invalid task data.');
    mockFetch(ok([task()]), ok(groups.map((g, i) => (i === 0 ? { ...g, links: 'bad' } : g))));
    await expect(loadBoard('p1')).rejects.toThrow('The server returned invalid deliverables.');
  });
});

describe('request errors', () => {
  test('use the server message and keep the status', async () => {
    mockFetch({ status: 403, body: { error: 'You do not have permission to create tasks.' } });
    await expect(createTask('p1', { title: 'x' })).rejects.toMatchObject({
      message: 'You do not have permission to create tasks.',
      status: 403,
    });
  });

  test('fall back to a default message', async () => {
    mockFetch({ status: 500, body: {} });
    await expect(deleteTask('p1', 't1')).rejects.toThrow('The request failed. Please try again.');
  });

  test('network failures and bad JSON give clear messages; aborts pass through', async () => {
    mockFetch({ throws: new TypeError('offline') });
    await expect(loadTaskAssignees('p1')).rejects.toThrow('Cannot reach the server. Check that the backend is running.');
    mockFetch({ badJson: true });
    await expect(loadTaskAssignees('p1')).rejects.toThrow('The server returned an unexpected response.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(loadTaskAssignees('p1')).rejects.toBe(abort);
  });

  test('a 204 answer is null (deleting a task)', async () => {
    const fetchFn = mockFetch({ status: 204 });
    expect(await deleteTask('p 1', 't/1')).toBeNull();
    expect(callOf(fetchFn).url).toBe(`${base}/p%201/tasks/t%2F1`);
    expect(callOf(fetchFn).options.method).toBe('DELETE');
  });
});

describe('tasks', () => {
  test('loadTaskAssignees checks every member has a name and email', async () => {
    mockFetch(ok([{ email: 'a@x.com', name: 'Ana' }]));
    expect(await loadTaskAssignees('p1')).toEqual([{ email: 'a@x.com', name: 'Ana' }]);
    mockFetch(ok([{ email: 'a@x.com' }]));
    await expect(loadTaskAssignees('p1')).rejects.toThrow('The server returned invalid task assignees.');
    mockFetch(ok('nope'));
    await expect(loadTaskAssignees('p1')).rejects.toThrow('The server returned invalid task assignees.');
  });

  test('createTask posts the fields, with the initial briefing only when given', async () => {
    const fetchFn = mockFetch(ok(task()));
    const created = await createTask('p1', { title: 'Write report' });
    expect(created.id).toBe('t1');
    expect(callOf(fetchFn, 0).url).toBe(`${base}/p1/tasks`);
    expect(callOf(fetchFn, 0).body).toEqual({ title: 'Write report' });
    await createTask('p1', { title: 'Write report' }, { briefing: 'x' });
    expect(callOf(fetchFn, 1).body).toEqual({ title: 'Write report', initialBriefing: { briefing: 'x' } });
  });

  test('updateTask patches the task and returns it with an id', async () => {
    const fetchFn = mockFetch(ok(task({ status: 'done' })));
    const updated = await updateTask('p1', 't1', { status: 'done' });
    expect(updated).toMatchObject({ id: 't1', status: 'done' });
    expect(callOf(fetchFn).options.method).toBe('PATCH');
    expect(callOf(fetchFn).body).toEqual({ status: 'done' });
  });
});

describe('deliverables', () => {
  test('saveDeliverable sends only the urls, with an empty title', async () => {
    const fetchFn = mockFetch(ok(groups[0]));
    const saved = await saveDeliverable('p1', 'presentation', [{ id: 'x', url: 'https://example.com/a' }]);
    expect(callOf(fetchFn).url).toBe(`${base}/p1/deliverables/presentation`);
    expect(callOf(fetchFn).options.method).toBe('PUT');
    expect(callOf(fetchFn).body).toEqual({ links: [{ title: '', url: 'https://example.com/a' }] });
    expect(saved.id).toBe('presentation');
  });
});

describe('milestones', () => {
  test('loadMilestones needs items and reviewers', async () => {
    mockFetch(ok({ items: [], reviewers: [] }));
    expect(await loadMilestones('p1')).toEqual({ items: [], reviewers: [] });
    mockFetch(ok({ items: [] }));
    await expect(loadMilestones('p1')).rejects.toThrow('The server returned invalid milestones.');
  });

  test('saveMilestone creates (POST) without an id and updates (PUT) with one', async () => {
    const fetchFn = mockFetch(ok({}));
    await saveMilestone('p1', null, { title: 'Demo' });
    await saveMilestone('p1', 'm 1', { title: 'Demo' });
    expect(callOf(fetchFn, 0).url).toBe(`${base}/p1/milestones`);
    expect(callOf(fetchFn, 0).options.method).toBe('POST');
    expect(callOf(fetchFn, 1).url).toBe(`${base}/p1/milestones/m%201`);
    expect(callOf(fetchFn, 1).options.method).toBe('PUT');
  });

  test('deleteMilestone and the task link use the right routes', async () => {
    const fetchFn = mockFetch(ok({}));
    await deleteMilestone('p1', 'm1');
    await setMilestoneTaskLink('p1', 'm1', 't1', true);
    expect(callOf(fetchFn, 0).options.method).toBe('DELETE');
    expect(callOf(fetchFn, 1).url).toBe(`${base}/p1/milestones/m1/tasks/t1`);
    expect(callOf(fetchFn, 1).options.method).toBe('PATCH');
    expect(callOf(fetchFn, 1).body).toEqual({ linked: true });
  });
});

describe('personal calendar', () => {
  test('loads assigned tasks across projects and adds ids', async () => {
    const fetchFn = mockFetch(ok({ projects: [{ id: 'p1' }], tasks: [task()] }));
    const data = await loadPersonalCalendar();
    expect(callOf(fetchFn).url).toBe(`${base}/personal-calendar/assigned-tasks`);
    expect(data.tasks[0].id).toBe('t1');
    expect(data.projects).toEqual([{ id: 'p1' }]);
  });

  test('rejects data in the wrong shape', async () => {
    mockFetch(ok({ projects: [] }));
    await expect(loadPersonalCalendar()).rejects.toThrow('The server returned invalid calendar data.');
  });
});

describe('comments', () => {
  test('load, create, edit and delete use the comment routes', async () => {
    const fetchFn = mockFetch(ok({}));
    await loadTaskComments('p1', 't1');
    await saveTaskComment('p1', 't1', null, { text: 'Hi' });
    await saveTaskComment('p1', 't1', 'c1', { text: 'Edited' });
    await deleteTaskComment('p1', 't1', 'c1');
    expect(callOf(fetchFn, 0).url).toBe(`${base}/p1/tasks/t1/comments`);
    expect(callOf(fetchFn, 1).options.method).toBe('POST');
    expect(callOf(fetchFn, 2).url).toBe(`${base}/p1/tasks/t1/comments/c1`);
    expect(callOf(fetchFn, 2).options.method).toBe('PATCH');
    expect(callOf(fetchFn, 3).options.method).toBe('DELETE');
  });
});

describe('prompt records and briefing', () => {
  test('load, create, edit and delete use the prompt-record routes', async () => {
    const fetchFn = mockFetch(ok({}));
    await loadTaskPromptRecords('p1', 't1');
    await saveTaskPromptRecord('p1', 't1', null, { tool: 'Claude' });
    await saveTaskPromptRecord('p1', 't1', 'r1', { tool: 'Claude' });
    await deleteTaskPromptRecord('p1', 't1', 'r1');
    expect(callOf(fetchFn, 0).url).toBe(`${base}/p1/tasks/t1/prompt-records`);
    expect(callOf(fetchFn, 1).options.method).toBe('POST');
    expect(callOf(fetchFn, 2).url).toBe(`${base}/p1/tasks/t1/prompt-records/r1`);
    expect(callOf(fetchFn, 2).options.method).toBe('PATCH');
    expect(callOf(fetchFn, 3).options.method).toBe('DELETE');
  });

  test('saveCurrentBriefing sends the fields with the grant, or clears the briefing', async () => {
    const fetchFn = mockFetch(ok({}));
    await saveCurrentBriefing('p1', 't1', { briefing: 'Do it' }, 'grant-1');
    await saveCurrentBriefing('p1', 't1', null, undefined);
    expect(callOf(fetchFn, 0).url).toBe(`${base}/p1/tasks/t1/current-briefing`);
    expect(callOf(fetchFn, 0).options.method).toBe('PUT');
    expect(callOf(fetchFn, 0).body).toEqual({ briefing: 'Do it', initialBriefingGrant: 'grant-1' });
    expect(callOf(fetchFn, 1).body).toEqual({ briefing: null });
  });
});
