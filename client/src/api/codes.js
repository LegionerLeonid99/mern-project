import { API_BASE, authHeaders, getBrowserId, getSession } from './auth.js';

export function getCodeSessionId() {
  const userId = getSession()?.user?.id || getSession()?.user?._id;
  if (userId) {
    return `user:${userId}`;
  }
  return getBrowserId();
}

/**
 * Redeem a secret promo/cheat code against the backend and return parsed JSON.
 */
export async function redeemCheatCode(code, sessionId = getCodeSessionId()) {
  const response = await fetch(`${API_BASE}/api/codes/redeem`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ code, sessionId }),
  });

  const json = await response.json().catch(() => ({}));

  return {
    ok: response.ok && Boolean(json.ok),
    status: response.status,
    ...json,
  };
}

/**
 * Check whether the current browser session or signed-in user has unlocked secret modes.
 */
export async function fetchCodeStatus(
  sessionId = getCodeSessionId(),
  { signal } = {},
) {
  if (!sessionId) {
    return { ok: false, viceModeUnlocked: false };
  }

  try {
    const response = await fetch(
      `${API_BASE}/api/codes/status/${encodeURIComponent(sessionId)}`,
      {
        headers: authHeaders(),
        signal,
      },
    );
    if (!response.ok) {
      return { ok: false, viceModeUnlocked: false };
    }
    const json = await response.json();
    return json && typeof json === 'object'
      ? json
      : { ok: false, viceModeUnlocked: false };
  } catch {
    return { ok: false, viceModeUnlocked: false };
  }
}
