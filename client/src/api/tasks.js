// Override VITE_API_BASE_URL when the API is not running on localhost:5000.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001').replace(/\/$/, '');

async function request(projectId, path, { signal, method = 'GET', body } = {}) {
  if (!projectId) throw new Error('A project ID is required.');
  let response;
  try {
    response = await fetch(`${API_BASE}/api/projects/${encodeURIComponent(projectId)}${path}`, {
      method,
      signal,
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (error.name === 'AbortError')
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
  if (!response.ok) throw new Error(data.error || 'The request failed. Please try again.');
  return data;
}

function taskFromApi(task) {
  return { ...task, id: task._id };
}

export async function loadBoard(projectId, signal) {
  const [tasks, deliverables] = await Promise.all([
    request(projectId, '/tasks', { signal }),
    request(projectId, '/deliverables', { signal }),
  ]);
  return { tasks: tasks.map(taskFromApi), deliverables };
}

export async function createTask(projectId, fields) {
  return taskFromApi(await request(projectId, '/tasks', { method: 'POST', body: fields }));
}

export async function updateTask(projectId, id, fields) {
  return taskFromApi(
    await request(projectId, `/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: fields }),
  );
}

export function deleteTask(projectId, id) {
  return request(projectId, `/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function saveDeliverable(projectId, type, links) {
  return request(projectId, `/deliverables/${encodeURIComponent(type)}`, {
    method: 'PUT',
    body: { links },
  });
}
