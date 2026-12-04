// Test helper: a fake fetch that returns queued responses and records every call.
// Usage: const calls = mockFetch({ body: { ok: true, data: 1 } }, { status: 401, body: { ok: false } });
// A response can also be { throws: error } (network failure) or { badJson: true } (not JSON).
export function mockFetch(...responses) {
  const queue = [...responses];
  const fetchFn = vi.fn(async () => {
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (!next) throw new Error('mockFetch: no response queued');
    if (next.throws) throw next.throws;
    const status = next.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (next.badJson) throw new SyntaxError('Unexpected token');
        return next.body;
      },
    };
  });
  globalThis.fetch = fetchFn;
  return fetchFn;
}

/** The URL and options of the n-th fetch call. */
export function callOf(fetchFn, n = 0) {
  const [url, options = {}] = fetchFn.mock.calls[n];
  return { url, options, body: options.body ? JSON.parse(options.body) : undefined };
}
