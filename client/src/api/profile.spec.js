// SPRINT 6 - Test personal profile API requests and error handling.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  getProfile,
  saveProfile,
  changeEmail,
  importGithubProfile,
  getEmailPreferences,
  saveEmailPreferences,
  sendTestEmail,
  changePassword,
} from './profile';

import { authHeaders } from './auth';

vi.mock('./auth', () => ({
  API_BASE: 'http://localhost:5001',
  authHeaders: vi.fn(() => ({
    Authorization: 'Bearer test-token',
  })),
}));

const baseUrl = 'http://localhost:5001/api/profile';
const fetchMock = vi.fn();

const headers = {
  Authorization: 'Bearer test-token',
  'Content-Type': 'application/json',
};

function mockResponse(result, status = 200) {
  fetchMock.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(result),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Profile API', () => {
  // Personal profile requests.

  test('retrieves the signed-in user profile', async () => {
    const profile = {
      id: 'user1',
      name: 'Sarah Ahmed',
      email: 'sarah@example.com',
    };

    mockResponse({ ok: true, data: profile });

    expect(await getProfile()).toEqual(profile);

    expect(fetchMock).toHaveBeenCalledWith(baseUrl, {
      method: 'GET',
      cache: 'no-store',
      headers,
    });
  });

  test('saves personal profile changes', async () => {
    const updates = {
      name: 'Sarah Smith',
      handle: 'sarahdev',
      bio: 'Software developer',
    };

    mockResponse({ ok: true, data: updates });

    expect(await saveProfile(updates)).toEqual(updates);

    expect(fetchMock).toHaveBeenCalledWith(baseUrl, {
      method: 'PATCH',
      cache: 'no-store',
      headers,
      body: JSON.stringify(updates),
    });
  });

  test('saves a profile picture', async () => {
    const updates = {
      profilePicture: 'data:image/png;base64,dGVzdA==',
    };

    mockResponse({ ok: true, data: updates });

    expect(await saveProfile(updates)).toEqual(updates);

    expect(fetchMock).toHaveBeenCalledWith(
      baseUrl,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify(updates),
      })
    );
  });

  test('removes a profile picture', async () => {
    const updates = { profilePicture: '' };

    mockResponse({ ok: true, data: updates });

    expect(await saveProfile(updates)).toEqual(updates);

    expect(fetchMock).toHaveBeenCalledWith(
      baseUrl,
      expect.objectContaining({
        body: JSON.stringify(updates),
      })
    );
  });

  // Email and GitHub requests.

  test('changes the email address using the current password', async () => {
    const updates = {
      newEmail: 'new@example.com',
      currentPassword: 'TestPassword123!',
    };

    const result = {
      email: 'new@example.com',
    };

    mockResponse({ ok: true, data: result });

    expect(await changeEmail(updates)).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/email`, {
      method: 'PATCH',
      cache: 'no-store',
      headers,
      body: JSON.stringify(updates),
    });
  });

  test('only sends the required email change fields', async () => {
    mockResponse({ ok: true, data: {} });

    await changeEmail({
      newEmail: 'new@example.com',
      currentPassword: 'TestPassword123!',
      role: 'owner',
    });

    const options = fetchMock.mock.calls[0][1];

    expect(JSON.parse(options.body)).toEqual({
      newEmail: 'new@example.com',
      currentPassword: 'TestPassword123!',
    });
  });

  test('imports the latest GitHub profile', async () => {
    const profile = {
      handle: 'github-user',
      profilePicture: 'https://example.com/avatar.png',
    };

    mockResponse({ ok: true, data: profile });

    expect(await importGithubProfile()).toEqual(profile);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/import-github`,
      {
        method: 'POST',
        cache: 'no-store',
        headers,
      }
    );
  });

  // Email notification preferences.

  test('retrieves email notification preferences', async () => {
    const preferences = {
      emailVerified: true,
      notificationsEnabled: true,
    };

    mockResponse({ ok: true, data: preferences });

    expect(await getEmailPreferences()).toEqual(preferences);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/email-preferences`,
      {
        method: 'GET',
        cache: 'no-store',
        headers,
      }
    );
  });

  test('passes a cancellation signal when retrieving preferences', async () => {
    const controller = new AbortController();

    mockResponse({ ok: true, data: {} });

    await getEmailPreferences(controller.signal);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/email-preferences`,
      {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
        headers,
      }
    );
  });

  test('saves email notification preferences', async () => {
    const updates = {
      notificationsEnabled: false,
    };

    mockResponse({ ok: true, data: updates });

    expect(await saveEmailPreferences(updates)).toEqual(updates);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/email-preferences`,
      {
        method: 'PATCH',
        cache: 'no-store',
        headers,
        body: JSON.stringify(updates),
      }
    );
  });

  test('sends a test notification email', async () => {
    const result = { message: 'Test email sent.' };

    mockResponse({ ok: true, data: result });

    expect(await sendTestEmail()).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/email-preferences/test`,
      {
        method: 'POST',
        cache: 'no-store',
        headers,
      }
    );
  });

  // Account security.

  test('changes the password using the required fields', async () => {
    const result = {
      message: 'Password changed successfully.',
    };

    mockResponse({ ok: true, data: result });

    expect(
      await changePassword(
        'OldPassword123!',
        'NewPassword456!',
        'NewPassword456!'
      )
    ).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/password`,
      {
        method: 'PATCH',
        cache: 'no-store',
        headers,
        body: JSON.stringify({
          currentPassword: 'OldPassword123!',
          newPassword: 'NewPassword456!',
          confirmPassword: 'NewPassword456!',
        }),
      }
    );
  });

  test('displays an incorrect current password error', async () => {
    mockResponse({
      ok: false,
      error: 'Current password is incorrect.',
    }, 400);

    await expect(
      changePassword(
        'WrongPassword',
        'NewPassword456!',
        'NewPassword456!'
      )
    ).rejects.toThrow('Current password is incorrect.');
  });

  test('displays a password confirmation error', async () => {
    mockResponse({
      ok: false,
      error: 'Passwords do not match.',
    }, 400);

    await expect(
      changePassword(
        'OldPassword123!',
        'NewPassword456!',
        'DifferentPassword789!'
      )
    ).rejects.toThrow('Passwords do not match.');
  });

  test('displays a duplicate email error', async () => {
    mockResponse({
      ok: false,
      error: 'Email address is already in use.',
    }, 409);

    await expect(
      changeEmail({
        newEmail: 'existing@example.com',
        currentPassword: 'TestPassword123!',
      })
    ).rejects.toThrow('Email address is already in use.');
  });

  // Authentication and response errors.

  test('uses the shared authentication headers', async () => {
    mockResponse({ ok: true, data: {} });

    await getProfile();

    expect(authHeaders).toHaveBeenCalledTimes(1);

    expect(fetchMock).toHaveBeenCalledWith(
      baseUrl,
      expect.objectContaining({
        headers,
        cache: 'no-store',
      })
    );
  });

  test('returns only the response data', async () => {
    const data = { name: 'Sarah' };

    mockResponse({
      ok: true,
      data,
      meta: { requestId: 'request1' },
    });

    expect(await getProfile()).toEqual(data);
  });

  test('displays an authentication error from the server', async () => {
    mockResponse({
      ok: false,
      error: 'Authentication required.',
    }, 401);

    await expect(getProfile()).rejects.toThrow(
      'Authentication required.'
    );
  });

  test('rejects an unsuccessful result with a successful HTTP status', async () => {
    mockResponse({
      ok: false,
      error: 'Profile request rejected.',
    });

    await expect(getProfile()).rejects.toThrow(
      'Profile request rejected.'
    );
  });

  test('rejects an unsuccessful HTTP status even when result is ok', async () => {
    mockResponse({ ok: true, data: {} }, 500);

    await expect(getProfile()).rejects.toThrow(
      'Unable to access your profile.'
    );
  });

  test('uses a fallback error when the server provides no message', async () => {
    mockResponse({ ok: false }, 500);

    await expect(getProfile()).rejects.toThrow(
      'Unable to access your profile.'
    );
  });

  test('handles an invalid JSON response', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(
        new SyntaxError('Invalid JSON')
      ),
    });

    await expect(getProfile()).rejects.toThrow(
      'Unable to access your profile.'
    );
  });

  test('handles a null response body', async () => {
    mockResponse(null);

    await expect(getProfile()).rejects.toThrow(
      'Unable to access your profile.'
    );
  });

  test('rejects a response without a success indicator', async () => {
    mockResponse({ data: {} });

    await expect(getProfile()).rejects.toThrow(
      'Unable to access your profile.'
    );
  });

  test('preserves network connection errors', async () => {
    const error = new TypeError('Failed to fetch');

    fetchMock.mockRejectedValue(error);

    await expect(getProfile()).rejects.toBe(error);
  });

  test('preserves cancelled network request errors', async () => {
    const controller = new AbortController();
    const error = new DOMException('Request cancelled', 'AbortError');

    fetchMock.mockRejectedValue(error);

    controller.abort();

    await expect(
      getEmailPreferences(controller.signal)
    ).rejects.toBe(error);
  });
});