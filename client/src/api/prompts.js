// client/src/api/prompts.js
// Loads the Prompt Library of ALL the user's projects (GET /api/prompts).
// The Prompt Library of one project uses the shared api() helper in projects.js instead.

import { API_BASE, authHeaders } from './auth';

// Returns the "data" part of our { ok, data } response: { prompts, stats, projects }.
export async function loadAllPrompts(signal) {
  let response;
  try {
    response = await fetch(`${API_BASE}/api/prompts`, { headers: authHeaders(), signal });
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