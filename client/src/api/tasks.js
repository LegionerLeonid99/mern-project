// Connects Kanban views to task, deliverable, milestone, comment, and briefing endpoints.
import { DELIVERABLES } from '../utils/kanban.js';
import { API_BASE, authHeaders } from './auth.js';

async function request(projectId, path, { signal, method = 'GET', body } = {}) {
  if (!projectId) throw new Error('A project ID is required.');

  let response;

  try {
    const baseHeaders = body === undefined ? {} : { 'Content-Type': 'application/json' };
    response = await fetch(`${API_BASE}/api/projects/${encodeURIComponent(projectId)}${path}`, {
      method,
      signal,
      headers: authHeaders(baseHeaders),
      ...(body !== undefined && {
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;

    throw new Error('Cannot reach the server. Check that the backend is running.', {
      cause: error,
    });
  }

  if (response.status === 204) return null;

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response.');
  }

  if (!response.ok) {
    const error = new Error(data.error || 'The request failed. Please try again.');
    error.status = response.status;
    throw error;
  }

  return data;
}

function taskFromApi(task) {
  if (!task || typeof task._id !== 'string' || typeof task.title !== 'string') {
    throw new Error('The server returned invalid task data.');
  }

  return { ...task, id: task._id };
}

function deliverableFromApi(group) {
  const category = DELIVERABLES.find((item) => item.id === group.type);

  if (!category || !Array.isArray(group.links)) {
    throw new Error('The server returned invalid deliverables.');
  }

  return {
    ...group,
    id: group.type,
    label: category.label,
    links: group.links.map((link) => ({
      ...link,
      id: link._id || link.id,
    })),
  };
}

export async function loadBoard(projectId, signal) {
  const [tasks, deliverables] = await Promise.all([
    request(projectId, '/tasks', { signal }),
    request(projectId, '/deliverables', { signal }),
  ]);

  if (!Array.isArray(tasks) || !Array.isArray(deliverables)) {
    throw new Error('The server returned invalid board data.');
  }

  const anchors = DELIVERABLES.map(({ id }) => {
    const group = deliverables.find((item) => item.type === id);

    if (!group) {
      throw new Error('The server returned incomplete deliverables.');
    }

    return deliverableFromApi(group);
  });

  return {
    tasks: tasks.map(taskFromApi),
    anchors,
  };
}

export async function loadTaskAssignees(projectId, signal) {
  const members = await request(projectId, '/task-assignees', { signal });
  if (
    !Array.isArray(members) ||
    members.some((member) => typeof member?.email !== 'string' || typeof member.name !== 'string')
  ) {
    throw new Error('The server returned invalid task assignees.');
  }
  return members;
}

export async function createTask(projectId, fields, initialBriefing) {
  return taskFromApi(
    await request(projectId, '/tasks', {
      method: 'POST',
      body: initialBriefing ? { ...fields, initialBriefing } : fields,
    }),
  );
}

export async function updateTask(projectId, id, fields) {
  return taskFromApi(
    await request(projectId, `/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: fields,
    }),
  );
}

export function deleteTask(projectId, id) {
  return request(projectId, `/tasks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveDeliverable(projectId, type, links) {
  return deliverableFromApi(
    await request(projectId, `/deliverables/${encodeURIComponent(type)}`, {
      method: 'PUT',
      body: {
        links: links.map(({ url }) => ({
          title: '',
          url,
        })),
      },
    }),
  );
}

export async function loadMilestones(projectId, signal) {
  const milestones = await request(projectId, '/milestones', { signal });
  if (!Array.isArray(milestones?.items) || !Array.isArray(milestones?.reviewers))
    throw new Error('The server returned invalid milestones.');
  return milestones;
}

export function saveMilestone(projectId, id, fields) {
  const path = id ? `/milestones/${encodeURIComponent(id)}` : '/milestones';
  return request(projectId, path, { method: id ? 'PUT' : 'POST', body: fields });
}

export function deleteMilestone(projectId, id) {
  return request(projectId, `/milestones/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function setMilestoneTaskLink(projectId, milestoneId, taskId, linked) {
  const path = `/milestones/${encodeURIComponent(milestoneId)}/tasks/${encodeURIComponent(taskId)}`;
  return request(projectId, path, { method: 'PATCH', body: { linked } });
}

export async function loadPersonalCalendar(signal) {
  const data = await request('personal-calendar', '/assigned-tasks', { signal });
  if (!Array.isArray(data?.projects) || !Array.isArray(data.tasks)) {
    throw new Error('The server returned invalid calendar data.');
  }
  return { ...data, tasks: data.tasks.map(taskFromApi) };
}

export function loadTaskComments(projectId, taskId, signal) {
  return request(projectId, `/tasks/${encodeURIComponent(taskId)}/comments`, { signal });
}

export function saveTaskComment(projectId, taskId, commentId, fields) {
  const path = `/tasks/${encodeURIComponent(taskId)}/comments`;
  return request(projectId, commentId ? `${path}/${encodeURIComponent(commentId)}` : path, {
    method: commentId ? 'PATCH' : 'POST',
    body: fields,
  });
}

export function deleteTaskComment(projectId, taskId, commentId) {
  return request(
    projectId,
    `/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function loadTaskPromptRecords(projectId, taskId, signal) {
  return request(projectId, `/tasks/${encodeURIComponent(taskId)}/prompt-records`, { signal });
}

export function saveCurrentBriefing(projectId, taskId, fields, initialBriefingGrant) {
  return request(projectId, `/tasks/${encodeURIComponent(taskId)}/current-briefing`, {
    method: 'PUT',
    body: fields ? { ...fields, initialBriefingGrant } : { briefing: null },
  });
}

export function saveTaskPromptRecord(projectId, taskId, recordId, fields) {
  const path = `/tasks/${encodeURIComponent(taskId)}/prompt-records`;
  return request(projectId, recordId ? `${path}/${encodeURIComponent(recordId)}` : path, {
    method: recordId ? 'PATCH' : 'POST',
    body: fields,
  });
}

export function deleteTaskPromptRecord(projectId, taskId, recordId) {
  return request(
    projectId,
    `/tasks/${encodeURIComponent(taskId)}/prompt-records/${encodeURIComponent(recordId)}`,
    { method: 'DELETE' },
  );
}
