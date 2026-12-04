// client/src/api/membersApi.js
// SPRINT 3 - Authenticated project membership requests.
//
// SPRINT 6 - Centralise membership API requests, preserve permission
// metadata and support cancellation of outdated requests.

import { API_BASE, authHeaders } from './auth';

// Return the complete API response because Members also needs
// permission metadata and assigned-task warnings.
async function request(projectId, path = '', {
  method = 'GET',
  body,
  signal,
} = {}) {
  if (!projectId) {
    throw new Error('A project ID is required.');
  }

  let response;

  try {
    response = await fetch(
      `${API_BASE.replace(/\/$/, '')}/api/projects/${encodeURIComponent(projectId)}/members${path}`,
      {
        method,
        signal,
        cache: 'no-store',
        headers: authHeaders(
          body !== undefined ? { 'Content-Type': 'application/json' } : {}
        ),
        ...(body !== undefined && {
          body: JSON.stringify(body),
        }),
      }
    );
  } catch (error) {
    // Cancelled requests should not display connection errors.
    if (error.name === 'AbortError') throw error;

    throw new Error(
      'Cannot reach the server. Check that the backend is running.',
      { cause: error }
    );
  }

  if (response.status === 204) return null;

  let result;

  try {
    result = await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw error;

    throw new Error(
      'The server returned an unexpected response.',
      { cause: error }
    );
  }

  if (!response.ok || !result?.ok) {
    throw new Error(result?.error || 'The membership request failed.');
  }

  return result;
}

// Retrieve project members and the signed-in user's permissions.
export function loadMembers(projectId, signal) {
  return request(projectId, '', { signal });
}

// Create a secure project invitation.
export function inviteMember(projectId, invitation) {
  return request(projectId, '/invite', {
    method: 'POST',
    body: invitation,
  });
}

// Update an existing member's project role.
export function changeMemberRole(projectId, memberId, role) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    body: { role },
  });
}

// Remove a member from the selected project.
export function removeMember(projectId, memberId) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
  });
}

// Retrieve an individual member's profile.
export function loadMemberProfile(projectId, memberId, signal) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    signal,
  });
}

// Retrieve assigned tasks and any associated warning metadata.
export function loadMemberTasks(projectId, memberId, signal) {
  return request(projectId, `/${encodeURIComponent(memberId)}/tasks`, {
    signal,
  });
}