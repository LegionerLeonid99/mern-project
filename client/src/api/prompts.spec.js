// Tests for api/prompts.js: loading the prompt library across all projects. fetch is faked.
import { loadAllPrompts } from './prompts.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

describe('loadAllPrompts', () => {
  test('returns the prompts from /api/prompts', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { prompts: [{ id: 1 }] } } });
    const controller = new AbortController();
    expect(await loadAllPrompts(controller.signal)).toEqual({ prompts: [{ id: 1 }] });
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/prompts`);
    expect(callOf(fetchFn).options.signal).toBe(controller.signal);
  });

  test('uses the server message, or a default, when the request fails', async () => {
    mockFetch({ status: 500, body: { ok: false, error: 'Database down' } });
    await expect(loadAllPrompts()).rejects.toThrow('Database down');
    mockFetch({ status: 500, body: { ok: false } });
    await expect(loadAllPrompts()).rejects.toThrow('The request failed.');
  });

  test('network failures and bad JSON give clear messages; aborts pass through', async () => {
    mockFetch({ throws: new TypeError('offline') });
    await expect(loadAllPrompts()).rejects.toThrow('Could not reach the server. Is it running?');
    mockFetch({ badJson: true });
    await expect(loadAllPrompts()).rejects.toThrow('The server returned an unexpected response.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(loadAllPrompts()).rejects.toBe(abort);
  });
});
