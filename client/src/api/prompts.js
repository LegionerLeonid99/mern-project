// client/src/api/prompts.js
// Loads the Prompt Library of ALL the user's projects (GET /api/prompts).
// The Prompt Library of one project uses the shared api() helper in projects.js instead.

import { authHeaders } from './auth';

// Where the Express server runs. Same rule as the other api files.
const API_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Returns the "data" part of our { ok, data } response: { prompts, stats, projects }.
export async function loadAllPrompts(signal) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/prompts`, { headers: authHeaders(), signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the server. Is it running?', { cause: error });
  }
  const json = await response.json();
  if (!json.ok) throw new Error(json.error);
  return json.data;
}