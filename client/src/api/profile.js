// SPRINT 4 - Personal profile API.
// Connects the My Profile page to the MongoDB backend.
//
// SPRINT 5 - Account security improvements.
// Allows authenticated users to securely change their password
// after confirming their current password.
//
// SPRINT 6 - Use the shared API base address from auth.js and keep
// every personal profile request in this one module.

import { API_BASE, authHeaders } from './auth'

// Send an authenticated profile request.
// SPRINT 5 - Support additional profile security endpoints
// while preserving existing profile requests.
async function profileRequest(options = {}, path = '') {
  const response = await fetch(`${API_BASE}/api/profile${path}`, {
    ...options,
    cache: 'no-store',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
  })

  const result = await response.json().catch(() => null)

  if (!response.ok || !result?.ok) {
    throw new Error(
      result?.error || 'Unable to access your profile.'
    )
  }

  return result.data
}

// Retrieve the signed-in user's saved profile.
export function getProfile() {
  return profileRequest({
    method: 'GET',
  })
}

// Save personal profile changes to MongoDB.
export function saveProfile(updates) {
  return profileRequest({
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

// SPRINT 4 - Change the signed-in user's email address.
// The server checks the current password before changing the email.
export function changeEmail({ newEmail, currentPassword }) {
  return profileRequest(
    {
      method: 'PATCH',
      body: JSON.stringify({ newEmail, currentPassword }),
    },
    '/email'
  )
}

// Re-import the latest GitHub username and profile photo from OAuth.
export function importGithubProfile() {
  return profileRequest({
    method: 'POST',
  }, '/import-github')
}

// Retrieve server-persisted email notification preferences and verification status.
export function getEmailPreferences(signal) {
  return profileRequest({
    method: 'GET',
    ...(signal && { signal }),
  }, '/email-preferences')
}

// Persist email notification preferences in MongoDB.
export function saveEmailPreferences(updates) {
  return profileRequest({
    method: 'PATCH',
    body: JSON.stringify(updates),
  }, '/email-preferences')
}

// Send a test notification email to the signed-in user's address.
export function sendTestEmail() {
  return profileRequest({
    method: 'POST',
  }, '/email-preferences/test')
}

// SPRINT 5 - Change the authenticated user's password.
// The current password must be verified by the server
// before the new password is securely hashed and saved.
//
// No email verification is required because the user
// is already authenticated and must confirm their password.
export function changePassword(
  currentPassword,
  newPassword,
  confirmPassword
) {
  return profileRequest(
    {
      method: 'PATCH',
      body: JSON.stringify({
        currentPassword,
        newPassword,
        confirmPassword,
      }),
    },
    '/password'
  )
}