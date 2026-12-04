// Tests for utils/preferences.js: the saved settings (themes, layout, shortcuts, the secret Vice
// theme), applying them to the page, the signed-in identity and per-account profile, and the
// usePreferences / useUserProfile hooks. Browser storage is real (jsdom); nothing is mocked
// except the system dark-mode query.
import { act, renderHook } from '@testing-library/react';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  PREFERENCES_KEY,
  PROFILE_KEY,
  applyPreferencesToDom,
  getPreferences,
  getSessionIdentity,
  getUserProfile,
  isDarkLikeTheme,
  resetPreferences,
  resolveEffectiveTheme,
  savePreferences,
  saveUserProfile,
  usePreferences,
  useUserProfile,
} from './preferences.js';

const ana = { id: 'u1', name: 'Ana Smith', email: 'Ana@Example.com', handle: '@ana' };
const signIn = (user = ana) => localStorage.setItem('g10.session', JSON.stringify({ token: 't', user }));

// jsdom has no matchMedia, so provide a controllable one.
function mockDarkMode(matches) {
  const listeners = new Set();
  const media = {
    matches,
    addEventListener: (_event, fn) => listeners.add(fn),
    removeEventListener: (_event, fn) => listeners.delete(fn),
  };
  window.matchMedia = vi.fn(() => media);
  return {
    change(next) {
      media.matches = next;
      listeners.forEach((fn) => fn());
    },
    listenerCount: () => listeners.size,
  };
}

afterEach(() => {
  delete window.matchMedia;
  document.documentElement.removeAttribute('data-theme');
});

describe('themes', () => {
  test('dark and vice count as dark-like', () => {
    expect(isDarkLikeTheme('dark')).toBe(true);
    expect(isDarkLikeTheme('vice')).toBe(true);
    expect(isDarkLikeTheme('light')).toBe(false);
  });

  test('an explicit theme is used as it is', () => {
    expect(resolveEffectiveTheme('light')).toBe('light');
    expect(resolveEffectiveTheme('dark')).toBe('dark');
    expect(resolveEffectiveTheme('vice')).toBe('vice');
  });

  test('"system" follows the device, and falls back to light when it cannot tell', () => {
    expect(resolveEffectiveTheme('system')).toBe('light'); // no matchMedia
    mockDarkMode(true);
    expect(resolveEffectiveTheme('system')).toBe('dark');
    mockDarkMode(false);
    expect(resolveEffectiveTheme('system')).toBe('light');
  });
});

describe('getPreferences', () => {
  test('returns the defaults when nothing is saved', () => {
    expect(getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  test('keeps valid saved values and ignores invalid ones', () => {
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ theme: 'dark', layoutWidth: 'fluid', cardDensity: 'huge', allowShortcuts: 'yes', defaultLandingPage: 'kanban' }),
    );
    const prefs = getPreferences();
    expect(prefs.theme).toBe('dark');
    expect(prefs.layoutWidth).toBe('fluid');
    expect(prefs.defaultLandingPage).toBe('kanban');
    expect(prefs.cardDensity).toBe('comfortable'); // invalid, so default
    expect(prefs.allowShortcuts).toBe(true); // not a boolean, so default
  });

  test('uses the old plain "theme" setting when there are no saved preferences', () => {
    localStorage.setItem('theme', 'dark');
    expect(getPreferences().theme).toBe('dark');
    localStorage.setItem('theme', 'banana');
    expect(getPreferences().theme).toBe('system');
  });

  test('corrupt saved data falls back to the defaults', () => {
    localStorage.setItem(PREFERENCES_KEY, '{broken');
    expect(getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  test('the secret Vice theme only counts once it has been unlocked', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'vice' }));
    expect(getPreferences().theme).toBe('system');
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ theme: 'vice', viceUnlocked: true, viceReward: { rewardTitle: 'VIP Pass', perks: ['a', 3, 'b'] } }),
    );
    const prefs = getPreferences();
    expect(prefs.theme).toBe('vice');
    expect(prefs.viceReward).toMatchObject({ code: 'GTA', rewardTitle: 'VIP Pass', themeUnlock: 'vice-mode', perks: ['a', 'b'] });
  });

  test('a reward without a title is dropped, and a locked theme carries no reward', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ viceUnlocked: true, viceReward: { code: 'GTA' } }));
    expect(getPreferences().viceReward).toBeNull();
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ viceUnlocked: false, viceReward: { rewardTitle: 'x' } }));
    expect(getPreferences().viceReward).toBeNull();
  });
});

describe('savePreferences and the page', () => {
  test('saves, returns the new settings and tells the app', () => {
    const handler = vi.fn();
    window.addEventListener('preferenceschange', handler);
    const next = savePreferences({ theme: 'dark', cardDensity: 'compact' });
    window.removeEventListener('preferenceschange', handler);
    expect(next).toMatchObject({ theme: 'dark', cardDensity: 'compact', layoutWidth: 'fixed' });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)).theme).toBe('dark');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test('applies the settings to the page as data attributes', () => {
    savePreferences({ theme: 'dark', contrastTheme: 'high-contrast', layoutWidth: 'fluid', reduceMotion: true, mobileTextScale: 'large' });
    const data = document.documentElement.dataset;
    expect(data.theme).toBe('dark');
    expect(data.contrast).toBe('high-contrast');
    expect(data.layoutWidth).toBe('fluid');
    expect(data.reduceMotion).toBe('true');
    expect(data.mobileTextScale).toBe('large');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  test('applyPreferencesToDom fills in defaults for missing values', () => {
    applyPreferencesToDom({ theme: 'light' });
    const data = document.documentElement.dataset;
    expect(data.contrast).toBe('standard');
    expect(data.cardDensity).toBe('comfortable');
    expect(data.reduceMotion).toBe('false');
  });

  test('cannot switch to Vice while it is locked', () => {
    expect(savePreferences({ theme: 'vice' }).theme).toBe('system');
    expect(savePreferences({ viceUnlocked: true, theme: 'vice', viceReward: { rewardTitle: 'x' } }).theme).toBe('vice');
  });

  test('resetPreferences restores the defaults but keeps an earned unlock', () => {
    savePreferences({ theme: 'dark', layoutWidth: 'fluid', viceUnlocked: true, viceReward: { rewardTitle: 'VIP Pass' } });
    const next = resetPreferences();
    expect(next.theme).toBe('system');
    expect(next.layoutWidth).toBe('fixed');
    expect(next.viceUnlocked).toBe(true);
    expect(next.viceReward.rewardTitle).toBe('VIP Pass');
  });

  test('resetPreferences on a locked account clears the reward', () => {
    expect(resetPreferences().viceReward).toBeNull();
  });
});

describe('getSessionIdentity', () => {
  test('is null when signed out or the user has no name', () => {
    expect(getSessionIdentity()).toBeNull();
    signIn({ email: 'a@x.com' });
    expect(getSessionIdentity()).toBeNull();
    signIn({ name: '   ', email: 'a@x.com' });
    expect(getSessionIdentity()).toBeNull();
  });

  test('cleans up the name, email and handle', () => {
    signIn();
    expect(getSessionIdentity()).toEqual({ id: 'u1', name: 'Ana Smith', email: 'ana@example.com', handle: 'ana', lastLoginAt: null });
  });

  test('the handle falls back to the start of the email, then to "user"', () => {
    signIn({ name: 'Ben', email: 'ben.jones@example.com' });
    expect(getSessionIdentity().handle).toBe('ben.jones');
    signIn({ name: 'Ben' });
    expect(getSessionIdentity().handle).toBe('user');
  });

  test('is null when the saved session is corrupt', () => {
    localStorage.setItem('g10.session', '{broken');
    expect(getSessionIdentity()).toBeNull();
  });
});

describe('profile', () => {
  test('is the guest profile when signed out', () => {
    expect(getUserProfile()).toEqual(DEFAULT_PROFILE);
  });

  test('starts from the signed-in account', () => {
    signIn();
    expect(getUserProfile()).toMatchObject({ name: 'Ana Smith', handle: 'ana', email: 'ana@example.com' });
  });

  test('saving keeps the changes per account and tells the app', () => {
    signIn();
    const handler = vi.fn();
    window.addEventListener('profilechange', handler);
    const saved = saveUserProfile({ name: '  Ana S  ', handle: '@anas', bio: ' Hello ', statusEmoji: 'x', statusText: ' busy ' });
    window.removeEventListener('profilechange', handler);
    expect(saved).toMatchObject({ name: 'Ana S', handle: 'anas', bio: 'Hello', statusText: 'busy', email: 'ana@example.com' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(`${PROFILE_KEY}:ana@example.com`)).toContain('Ana S');
    expect(getUserProfile()).toMatchObject({ name: 'Ana S', handle: 'anas', statusEmoji: 'x' });

    signIn({ name: 'Ben Jones', email: 'ben@example.com' });
    expect(getUserProfile().name).toBe('Ben Jones'); // Ana's edits do not leak to Ben
  });

  test("blank names and handles fall back to the account's own", () => {
    signIn();
    const saved = saveUserProfile({ name: '   ', handle: '' });
    expect(saved.name).toBe('Ana Smith');
    expect(saved.handle).toBe('ana');
  });

  test('a corrupt saved profile is ignored', () => {
    signIn();
    localStorage.setItem(`${PROFILE_KEY}:ana@example.com`, '{broken');
    expect(getUserProfile().name).toBe('Ana Smith');
  });

  test('saving while signed out still works but is not stored', () => {
    const saved = saveUserProfile({ name: 'Visitor' });
    expect(saved.name).toBe('Visitor');
    expect(Object.keys(localStorage).some((key) => key.startsWith(PROFILE_KEY))).toBe(false);
  });
});

describe('usePreferences', () => {
  test('returns the saved settings and updates them', () => {
    savePreferences({ cardDensity: 'compact' });
    const { result } = renderHook(() => usePreferences());
    expect(result.current[0].cardDensity).toBe('compact');
    act(() => {
      result.current[1]({ layoutWidth: 'fluid' });
    });
    expect(result.current[0]).toMatchObject({ cardDensity: 'compact', layoutWidth: 'fluid' });
    expect(document.documentElement.dataset.layoutWidth).toBe('fluid');
  });

  test('reset puts the defaults back', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current[1]({ theme: 'dark' }));
    act(() => {
      result.current[2]();
    });
    expect(result.current[0].theme).toBe('system');
  });

  test('stays in step when settings change elsewhere (another component or another tab)', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => {
      savePreferences({ theme: 'dark' }); // fires "preferenceschange"
    });
    expect(result.current[0].theme).toBe('dark');

    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'light' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY }));
    });
    expect(result.current[0].theme).toBe('light');

    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'dark' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    });
    expect(result.current[0].theme).toBe('light'); // unrelated keys are ignored
  });

  test('with the "system" theme it follows the device switching to dark mode', () => {
    // "system" has to be a saved choice: with nothing saved, the first page load writes the
    // resolved theme to the old "theme" key, which is then read back as an explicit choice.
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'system' }));
    const media = mockDarkMode(false);
    const { result, unmount } = renderHook(() => usePreferences());
    expect(document.documentElement.dataset.theme).toBe('light');
    act(() => media.change(true));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(result.current[0].theme).toBe('system');
    unmount();
    expect(media.listenerCount()).toBe(0);
  });

  test('a fixed theme ignores the device changing', () => {
    savePreferences({ theme: 'light' });
    const media = mockDarkMode(false);
    renderHook(() => usePreferences());
    act(() => media.change(true));
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});

describe('useUserProfile', () => {
  test('returns and updates the profile', () => {
    signIn();
    const { result } = renderHook(() => useUserProfile());
    expect(result.current[0].name).toBe('Ana Smith');
    act(() => {
      result.current[1]({ bio: 'New bio' });
    });
    expect(result.current[0].bio).toBe('New bio');
  });

  test('switches to another account when the session changes', () => {
    signIn();
    const { result } = renderHook(() => useUserProfile());
    signIn({ name: 'Ben Jones', email: 'ben@example.com' });
    act(() => {
      window.dispatchEvent(new CustomEvent('sessionchange'));
    });
    expect(result.current[0].name).toBe('Ben Jones');
  });

  test('reacts to storage changes for the session or a profile only', () => {
    signIn();
    const { result } = renderHook(() => useUserProfile());
    signIn({ name: 'Cara Lee', email: 'cara@example.com' });
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }));
    });
    expect(result.current[0].name).toBe('Ana Smith');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'g10.session' }));
    });
    expect(result.current[0].name).toBe('Cara Lee');
  });
});
