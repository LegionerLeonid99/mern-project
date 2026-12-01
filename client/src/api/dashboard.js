// client/src/api/dashboard.js
// Talks to the /api/dashboard part of the server (currently just the
// invitations inbox — "projects someone has invited me to that I
// haven't accepted or declined yet").

import { API_BASE, authHeaders } from './auth';

async function api(path = '', options = {}) {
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
  return json.data;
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
export function fetchRecentActivity(limit = 30, projectId = '') {
  const query = new URLSearchParams({ limit: String(limit) });
  if (projectId) query.set('projectId', projectId);
  return api(`/activity?${query.toString()}`);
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