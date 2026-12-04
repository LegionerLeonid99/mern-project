// client/src/api/dashboard.js
// Talks to the /api/dashboard part of the server (currently just the
// invitations inbox — "projects someone has invited me to that I
// haven't accepted or declined yet").

import { API_BASE, authHeaders } from './auth';

// `raw: true` returns the whole { ok, data, ...extra } envelope instead of
// just `data` — for the one caller (fetchRecentActivity) that needs an
// extra top-level field alongside the array. Every other caller here wants
// just the data, so that stays the default rather than updating every
// call site to unwrap `.data` itself.
async function api(path = '', options = {}, { raw = false } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}/api/dashboard${path}`, {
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
  return raw ? json : json.data;
}

// GET /api/dashboard/my-tasks
export function fetchMyTaskStats() {
  return api('/my-tasks');
}

// GET /api/dashboard/activity — backs the dashboard's "Recent activity"
// card and the #activity page (RecentActivity.jsx / Activity.jsx).
// projectId is optional; omit it (or pass '') for activity across every
// project the signed-in user belongs to — Activity.jsx's "Project" filter
// is the only caller that passes one.
//
// Returns the entries array as before (RecentActivity.jsx's Array.isArray
// check and .map are unaffected), but with `viewerRole` and
// `viewerActivityKinds` attached as extra properties on that same array —
// the signed-in user's role on the filtered project, and which activity
// kinds that role can see there (see ACTIVITY_VISIBILITY in
// server/middleware/projectPermissions.js). Both are null when no single
// project is filtered, or when the viewer has no role restriction to
// report. Only Activity.jsx reads them; everything else keeps treating
// the return value as a plain array.
export async function fetchRecentActivity(limit = 30, projectId = '') {
  const query = new URLSearchParams({ limit: String(limit) });
  if (projectId) query.set('projectId', projectId);
  const json = await api(`/activity?${query.toString()}`, {}, { raw: true });
  const data = Array.isArray(json.data) ? json.data : [];
  data.viewerRole = json.viewerRole ?? null;
  data.viewerActivityKinds = json.viewerActivityKinds ?? null;
  return data;
}

// GET /api/dashboard/mentions — backs ForYouSection.jsx's "Mentions" tab:
// every task comment, across the signed-in user's own projects, whose
// @-mention names them.
export function fetchMentions(limit = 30) {
  return api(`/mentions?limit=${limit}`);
}

// GET /api/dashboard/my-invitations
export function fetchMyInvitations() {
  return api('/my-invitations');
}

// POST /api/dashboard/my-invitations/:projectId/accept
export function acceptInvitation(projectId) {
  return api(`/my-invitations/${encodeURIComponent(projectId)}/accept`, { method: 'POST' });
}

// POST /api/dashboard/my-invitations/:projectId/decline
export function declineInvitation(projectId) {
  return api(`/my-invitations/${encodeURIComponent(projectId)}/decline`, { method: 'POST' });
}

// GET /api/dashboard/my-sent-invitations
export function fetchMySentInvitations() {
  return api('/my-sent-invitations');
}

// DELETE /api/projects/:projectId/members/invites/:email — cancels a
// pending invite. Lives under /api/projects, not /api/dashboard (it's the
// same endpoint the Members page's "Cancel invite" button uses), so this
// one call bypasses the api() helper above and builds its own URL.
export async function cancelSentInvitation(projectId, email) {
  let response;
  try {
    response = await fetch(
      `${API_BASE}/api/projects/${encodeURIComponent(projectId)}/members/invites/${encodeURIComponent(email)}`,
      { method: 'DELETE', headers: authHeaders() }
    );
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

// GET /api/dashboard/notifications — the header bell's aggregated feed
// ({ items, unseenCount }); see server GET /notifications.
export function fetchNotifications() {
  return api('/notifications');
}

// POST /api/dashboard/notifications/seen — mark everything read.
export function markNotificationsSeen() {
  return api('/notifications/seen', { method: 'POST' });
}