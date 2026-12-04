// SPRINT 6 - Test membership API requests and error handling.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  loadMembers,
  inviteMember,
  changeMemberRole,
  removeMember,
  loadMemberProfile,
  loadMemberTasks,
} from './membersApi';

import { authHeaders } from './auth';

vi.mock('./auth', () => ({
  API_BASE: 'http://localhost:5001/',
  authHeaders: vi.fn(headers => ({
    Authorization: 'Bearer test-token',
    ...headers,
  })),
}));

const projectId = 'project123';
const memberId = 'member456';
const baseUrl = 'http://localhost:5001/api/projects/project123/members';

const fetchMock = vi.fn();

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

describe('Members API', () => {
  // Successful membership requests.

  test('loads members and preserves permission metadata', async () => {
    const result = {
      ok: true,
      data: [{ id: memberId, name: 'Sarah' }],
      meta: {
        permissions: ['view_members'],
      },
    };

    mockResponse(result);

    expect(await loadMembers(projectId)).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(baseUrl, {
      method: 'GET',
      signal: undefined,
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer test-token',
      },
    });
  });

  test('passes the cancellation signal when loading members', async () => {
    const controller = new AbortController();

    mockResponse({ ok: true, data: [] });

    await loadMembers(projectId, controller.signal);

    expect(fetchMock).toHaveBeenCalledWith(
      baseUrl,
      expect.objectContaining({
        signal: controller.signal,
      })
    );
  });

  test('creates a project invitation', async () => {
    const invitation = {
      email: 'sarah@example.com',
      role: 'developer',
    };

    const result = {
      ok: true,
      data: { token: 'invitation-token' },
    };

    mockResponse(result, 201);

    expect(await inviteMember(projectId, invitation)).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/invite`, {
      method: 'POST',
      signal: undefined,
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(invitation),
    });
  });

  test('updates a member role', async () => {
    const result = {
      ok: true,
      data: { id: memberId, role: 'senior developer' },
    };

    mockResponse(result);

    expect(
      await changeMemberRole(projectId, memberId, 'senior developer')
    ).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/${memberId}`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ role: 'senior developer' }),
      })
    );
  });

  test('removes a project member', async () => {
    mockResponse({ ok: true });

    expect(await removeMember(projectId, memberId)).toEqual({
      ok: true,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/${memberId}`,
      {
        method: 'DELETE',
        signal: undefined,
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer test-token',
        },
      }
    );
  });

  test('handles a successful response with no content', async () => {
    const json = vi.fn();

    fetchMock.mockResolvedValue({
      ok: true,
      status: 204,
      json,
    });

    expect(await removeMember(projectId, memberId)).toBeNull();
    expect(json).not.toHaveBeenCalled();
  });

  test('loads an individual member profile', async () => {
    const controller = new AbortController();

    const result = {
      ok: true,
      data: { id: memberId, name: 'Sarah' },
    };

    mockResponse(result);

    expect(
      await loadMemberProfile(projectId, memberId, controller.signal)
    ).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/${memberId}`,
      expect.objectContaining({
        method: 'GET',
        signal: controller.signal,
      })
    );
  });

  test('loads assigned tasks and preserves warning metadata', async () => {
    const controller = new AbortController();

    const result = {
      ok: true,
      data: [{ id: 'task1', title: 'Build login' }],
      meta: { warning: 'Some tasks are unavailable.' },
    };

    mockResponse(result);

    expect(
      await loadMemberTasks(projectId, memberId, controller.signal)
    ).toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/${memberId}/tasks`,
      expect.objectContaining({
        method: 'GET',
        signal: controller.signal,
      })
    );
  });

  // Request formatting and validation.

  test('encodes project and member IDs in the request URL', async () => {
    mockResponse({ ok: true });

    await loadMemberProfile('project/123', 'member 456');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:5001/api/projects/project%2F123/members/member%20456',
      expect.any(Object)
    );
  });

  test('adds authentication headers to requests', async () => {
    mockResponse({ ok: true });

    await loadMembers(projectId);

    expect(authHeaders).toHaveBeenCalledWith({});
  });

  test('adds JSON headers when sending a request body', async () => {
    mockResponse({ ok: true });

    await inviteMember(projectId, {
      email: 'new@example.com',
      role: 'developer',
    });

    expect(authHeaders).toHaveBeenCalledWith({
      'Content-Type': 'application/json',
    });
  });

  test.each([undefined, null, ''])(
    'rejects a missing project ID: %s',
    async invalidId => {
      await expect(loadMembers(invalidId)).rejects.toThrow(
        'A project ID is required.'
      );

      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  // Connection and response errors.

  test('handles a network connection failure', async () => {
    const error = new TypeError('Failed to fetch');

    fetchMock.mockRejectedValue(error);

    await expect(loadMembers(projectId)).rejects.toMatchObject({
      message: 'Cannot reach the server. Check that the backend is running.',
      cause: error,
    });
  });

  test('preserves cancelled request errors', async () => {
    const error = new DOMException('Request cancelled', 'AbortError');

    fetchMock.mockRejectedValue(error);

    await expect(loadMembers(projectId)).rejects.toBe(error);
  });

  test('handles an invalid JSON response', async () => {
    const error = new SyntaxError('Invalid JSON');

    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(error),
    });

    await expect(loadMembers(projectId)).rejects.toMatchObject({
      message: 'The server returned an unexpected response.',
      cause: error,
    });
  });

  test('preserves cancellation errors while reading the response', async () => {
    const error = new DOMException('Request cancelled', 'AbortError');

    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(error),
    });

    await expect(loadMembers(projectId)).rejects.toBe(error);
  });

  test('displays the server permission error', async () => {
    mockResponse(
      { ok: false, error: 'Permission denied.' },
      403
    );

    await expect(loadMembers(projectId)).rejects.toThrow(
      'Permission denied.'
    );
  });

  test('rejects an unsuccessful result with a successful HTTP status', async () => {
    mockResponse({
      ok: false,
      error: 'Membership request rejected.',
    });

    await expect(loadMembers(projectId)).rejects.toThrow(
      'Membership request rejected.'
    );
  });

  test('rejects an unsuccessful HTTP status even when result is ok', async () => {
    mockResponse({ ok: true }, 500);

    await expect(loadMembers(projectId)).rejects.toThrow(
      'The membership request failed.'
    );
  });

  test('uses a fallback message when the server provides no error', async () => {
    mockResponse({ ok: false }, 500);

    await expect(loadMembers(projectId)).rejects.toThrow(
      'The membership request failed.'
    );
  });

  test('handles a null response body', async () => {
    mockResponse(null);

    await expect(loadMembers(projectId)).rejects.toThrow(
      'The membership request failed.'
    );
  });

  test('rejects a response without a success indicator', async () => {
    mockResponse({ data: [] });

    await expect(loadMembers(projectId)).rejects.toThrow(
      'The membership request failed.'
    );
  });
});