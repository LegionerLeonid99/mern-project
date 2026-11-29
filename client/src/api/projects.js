// client/src/api/projects.js
// Talks to the projects part of the server. Both the Projects page and the Archived page use it.

import { API_BASE, authHeaders } from './auth';

// Small helper for talking to the server. Returns the "data" part of our { ok, data } response.
export async function api(path = '', options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}/api/projects${path}`, {
      ...options,
      headers: authHeaders({ 'Content-Type': 'application/json', ...options.headers }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the server. Is it running?', { cause: error });
  }
  let json;
  try {
    json = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response.');
  }
  if (!response.ok || !json.ok) throw new Error(json.error || 'The request failed.');
  return json.data;
}

// GET /api/projects/onboarding -> { needsSetup, ownProjectCount } for the signed-in user.
export async function fetchOnboardingStatus({ signal } = {}) {
  return api('/onboarding', { signal });
}

// GET /api/projects/github/repos -> { githubConnected, handle, repos }
export async function fetchGithubRepos({ signal } = {}) {
  return api('/github/repos', { signal });
}

// POST /api/projects/import-github -> { project, importedCount, repoFullName }
export async function importGithubRepo(payload) {
  return api('/import-github', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}