import { DELIVERABLES } from '../utils/kanban.js';

// SPRINT 3 - Include authentication in Kanban API requests.
import { authHeaders } from './auth';

// Override VITE_API_BASE_URL when the API is not running on localhost:5001.
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

async function request(projectId, path, { signal, method = 'GET', body } = {}) {
  if (!projectId) throw new Error('A project ID is required.');

  let response;

  try {
    response = await fetch(
      `${API_BASE}/api/projects/${encodeURIComponent(projectId)}${path}`,
      {
        method,
        signal,

        // SPRINT 3 - Send authentication headers with every request
        // so the backend can enforce project membership and RBAC.
        headers: authHeaders(
          body !== undefined
            ? { 'Content-Type': 'application/json' }
            : {}
        ),

        ...(body !== undefined && {
          body: JSON.stringify(body),
        }),
      }
    );
  } catch (error) {
    if (error.name === 'AbortError') throw error;

    throw new Error(
      'Cannot reach the server. Check that the backend is running.',
      {
        cause: error,
      }
    );
  }

  if (response.status === 204) return null;

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response.');
  }

  if (!response.ok) {
    throw new Error(
      data.error || 'The request failed. Please try again.'
    );
  }

  return data;
}

function taskFromApi(task) {
  if (
    !task ||
    typeof task._id !== 'string' ||
    typeof task.title !== 'string'
  ) {
    throw new Error('The server returned invalid task data.');
  }

  return { ...task, id: task._id };
}

function deliverableFromApi(group) {
  const category = DELIVERABLES.find(
    (item) => item.id === group.type
  );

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
    const group = deliverables.find(
      (item) => item.type === id
    );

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

export async function createTask(projectId, fields) {
  return taskFromApi(
    await request(projectId, '/tasks', {
      method: 'POST',
      body: fields,
    })
  );
}

export async function updateTask(projectId, id, fields) {
  return taskFromApi(
    await request(
      projectId,
      `/tasks/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: fields,
      }
    )
  );
}

export function deleteTask(projectId, id) {
  return request(
    projectId,
    `/tasks/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
}

export async function saveDeliverable(projectId, type, links) {
  return deliverableFromApi(
    await request(
      projectId,
      `/deliverables/${encodeURIComponent(type)}`,
      {
        method: 'PUT',
        body: {
          links: links.map(({ url }) => ({
            title: '',
            url,
          })),
        },
      }
    )
  );
}