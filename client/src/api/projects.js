// client/src/api/projects.js
// Talks to the projects part of the server. Both the Projects page and the Archived page use it.

import { authHeaders } from './auth';

// Where the Express server runs. Set VITE_API_URL in client/.env to change it.
const API_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Small helper for talking to the server. Returns the "data" part of our { ok, data } response.
export async function api(path = '', options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/projects${path}`, {
      ...options,
      headers: authHeaders({ 'Content-Type': 'application/json', ...options.headers }),
    });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  const json = await response.json();
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

// GET /api/projects/onboarding -> { needsSetup, ownProjectCount } for the signed-in user.
export async function fetchOnboardingStatus({ signal } = {}) {
  return api('/onboarding', { signal });
}