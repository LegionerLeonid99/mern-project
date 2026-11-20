import { authHeaders } from './auth'

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '')

// Use the same API structure as the existing task code.
async function request(projectId, path, { method = 'GET', body, signal } = {}) {
  if (!projectId) {
    throw new Error('A project ID is required.')
  }

  let response

  try {
    response = await fetch(
      `${API_BASE}/api/projects/${encodeURIComponent(projectId)}/members${path}`,
      {
        method,
        signal,
        headers: authHeaders(
          body !== undefined ? { 'Content-Type': 'application/json' } : {}
        ),
        ...(body !== undefined && {
          body: JSON.stringify(body),
        }),
      }
    )
  } catch (error) {
    if (error.name === 'AbortError') throw error

    throw new Error(
      'Cannot reach the server. Check that the backend is running.',
      { cause: error }
    )
  }

  if (response.status === 204) return null

  let data

  try {
    data = await response.json()
  } catch {
    throw new Error('The server returned an unexpected response.')
  }

  if (!response.ok) {
    throw new Error(data.error || 'The request failed.')
  }

  return data
}

// Get all members for a project
export function loadMembers(projectId, signal) {
  return request(projectId, '', { signal })
}

// Invite a new member
export function inviteMember(projectId, invitation) {
  return request(projectId, '', {
    method: 'POST',
    body: invitation,
  })
}

// Change a member's role
export function changeMemberRole(projectId, memberId, role) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    body: { role },
  })
}

// Remove a member from the project
export function removeMember(projectId, memberId) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
  })
}

// Get a member's profile
export function loadMemberProfile(projectId, memberId, signal) {
  return request(projectId, `/${encodeURIComponent(memberId)}`, {
    signal,
  })
}

// Get tasks assigned to a member
export function loadMemberTasks(projectId, memberId, signal) {
  return request(
    projectId,
    `/${encodeURIComponent(memberId)}/tasks`,
    { signal }
  )
}
