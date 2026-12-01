import { useCallback, useEffect, useState } from 'react';
import { getSession } from '../api/auth';

export const PREFERENCES_KEY = 'cm6311_preferences';
export const PROFILE_KEY = 'cm6311_user_profile';

export const DEFAULT_PREFERENCES = {
  theme: 'system',
  contrastTheme: 'standard',
  reduceMotion: false,
  // Page-to-page transition animations (slide + fade on route change).
  pageTransitions: true,
  allowShortcuts: true,
  confirmBeforeDelete: true,
  defaultLandingPage: 'home',
  layoutWidth: 'fixed',
  cardDensity: 'comfortable',
  sidebarCollapsed: false,
  showDeliverablesBanner: true,
  showWipLimits: true,
  showDeadlineBadges: true,
  // Mobile (< lg) accessibility — keyboard shortcuts are off by default on touch
  // layouts; 1024px+ always follows allowShortcuts only.
  mobileShortcuts: false,
  largeTapTargets: false,
  mobileTextScale: 'default',
  viceUnlocked: false,
  viceReward: null,
};

export const DEFAULT_PROFILE = {
  name: 'Guest',
  handle: 'guest',
  email: '',
  lastLoginAt: null,
  statusEmoji: '',
  statusText: '',

  // SPRINT 4 - Additional personal profile information.
  bio: '',
  picture: '',
};

const VALID_THEMES = new Set(['light', 'dark', 'system', 'vice']);
const VALID_CONTRAST = new Set(['standard', 'high-contrast', 'colorblind-safe']);
const VALID_LANDING = new Set(['home', 'kanban', 'projects', 'tasksitems']);
const VALID_WIDTH = new Set(['fixed', 'fluid']);
const VALID_DENSITY = new Set(['comfortable', 'compact']);
const VALID_MOBILE_TEXT = new Set(['default', 'large']);

export function isDarkLikeTheme(effectiveTheme) {
  return effectiveTheme === 'dark' || effectiveTheme === 'vice';
}

export function resolveEffectiveTheme(themePref) {
  if (themePref === 'vice') return 'vice';
  if (themePref === 'light' || themePref === 'dark') return themePref;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function sanitizeViceReward(rawReward) {
  if (!rawReward || typeof rawReward !== 'object' || typeof rawReward.rewardTitle !== 'string') {
    return null;
  }
  return {
    code: typeof rawReward.code === 'string' ? rawReward.code : 'GTA',
    rewardTitle: rawReward.rewardTitle,
    rewardDescription: typeof rawReward.rewardDescription === 'string' ? rawReward.rewardDescription : '',
    themeUnlock: typeof rawReward.themeUnlock === 'string' ? rawReward.themeUnlock : 'vice-mode',
    perks: Array.isArray(rawReward.perks)
      ? rawReward.perks.filter((item) => typeof item === 'string')
      : [],
    redeemedAt: rawReward.redeemedAt || null,
  };
}

function sanitizePreferences(raw) {
  const base = { ...DEFAULT_PREFERENCES };
  if (!raw || typeof raw !== 'object') return base;

  if (VALID_THEMES.has(raw.theme)) base.theme = raw.theme;
  if (VALID_CONTRAST.has(raw.contrastTheme)) base.contrastTheme = raw.contrastTheme;
  if (typeof raw.reduceMotion === 'boolean') base.reduceMotion = raw.reduceMotion;
  if (typeof raw.pageTransitions === 'boolean') base.pageTransitions = raw.pageTransitions;
  if (typeof raw.allowShortcuts === 'boolean') base.allowShortcuts = raw.allowShortcuts;
  if (typeof raw.confirmBeforeDelete === 'boolean') base.confirmBeforeDelete = raw.confirmBeforeDelete;
  if (VALID_LANDING.has(raw.defaultLandingPage)) base.defaultLandingPage = raw.defaultLandingPage;
  if (VALID_WIDTH.has(raw.layoutWidth)) base.layoutWidth = raw.layoutWidth;
  if (VALID_DENSITY.has(raw.cardDensity)) base.cardDensity = raw.cardDensity;
  if (typeof raw.sidebarCollapsed === 'boolean') base.sidebarCollapsed = raw.sidebarCollapsed;
  if (typeof raw.showDeliverablesBanner === 'boolean') base.showDeliverablesBanner = raw.showDeliverablesBanner;
  if (typeof raw.showWipLimits === 'boolean') base.showWipLimits = raw.showWipLimits;
  if (typeof raw.showDeadlineBadges === 'boolean') base.showDeadlineBadges = raw.showDeadlineBadges;
  if (typeof raw.mobileShortcuts === 'boolean') base.mobileShortcuts = raw.mobileShortcuts;
  if (typeof raw.largeTapTargets === 'boolean') base.largeTapTargets = raw.largeTapTargets;
  if (VALID_MOBILE_TEXT.has(raw.mobileTextScale)) base.mobileTextScale = raw.mobileTextScale;

  base.viceUnlocked = Boolean(raw.viceUnlocked);
  base.viceReward = base.viceUnlocked ? sanitizeViceReward(raw.viceReward) : null;
  if (base.theme === 'vice' && !base.viceUnlocked) {
    base.theme = DEFAULT_PREFERENCES.theme;
  }

  return base;
}

export function getPreferences() {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFERENCES };
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (raw) {
      return sanitizePreferences(JSON.parse(raw));
    }
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      return { ...DEFAULT_PREFERENCES, theme: savedTheme };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_PREFERENCES };
}

export function applyPreferencesToDom(prefs) {
  if (typeof document === 'undefined') return;
  const resolvedTheme = resolveEffectiveTheme(prefs.theme);
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme;
  root.dataset.contrast = prefs.contrastTheme || 'standard';
  root.dataset.layoutWidth = prefs.layoutWidth || 'fixed';
  root.dataset.cardDensity = prefs.cardDensity || 'comfortable';
  root.dataset.reduceMotion = String(Boolean(prefs.reduceMotion));
  // Page transition classes in index.css are disabled when this is "false".
  root.dataset.pageTransitions = String(Boolean(prefs.pageTransitions));
  // Mobile-only accessibility hooks; the CSS rules are wrapped in a < 1024px media query
  // so these attributes never affect desktop layouts.
  root.dataset.largeTapTargets = String(Boolean(prefs.largeTapTargets));
  root.dataset.mobileTextScale = prefs.mobileTextScale || 'default';

  try {
    localStorage.setItem('theme', resolvedTheme);
  } catch {
    // ignore storage errors
  }
}

export function savePreferences(partial) {
  const next = sanitizePreferences({ ...getPreferences(), ...partial });
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  applyPreferencesToDom(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('preferenceschange', { detail: next }));
  }
  return next;
}

export function resetPreferences() {
  const current = getPreferences();
  const next = {
    ...DEFAULT_PREFERENCES,
    viceUnlocked: Boolean(current.viceUnlocked),
    viceReward: current.viceUnlocked ? current.viceReward : null,
  };
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  applyPreferencesToDom(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('preferenceschange', { detail: next }));
  }
  return next;
}

export function getSessionIdentity() {
  // Identity of the signed-in account from the JWT session store (g10.session).
  // Returns null when nobody is signed in.
  try {
    const user = getSession()?.user;
    if (!user || typeof user.name !== 'string' || !user.name.trim()) return null;
    const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
    const sessionHandle =
      typeof user.handle === 'string' ? user.handle.trim().replace(/^@+/, '') : '';
    const handle = sessionHandle || (email ? email.split('@')[0].trim() : '');
    return {
      id: user.id || user._id || '',
      name: user.name.trim(),
      email,
      handle: handle || 'user',
      lastLoginAt: user.lastLoginAt || null,
    };
  } catch {
    return null;
  }
}

// Scope personal profile overrides per signed-in account so switching users
// never leaks one account's edited display name/handle/status onto another.
function profileStorageKey(identity) {
  if (!identity) return null;
  if (identity.email) return `${PROFILE_KEY}:${identity.email}`;
  if (identity.id) return `${PROFILE_KEY}:${identity.id}`;
  return null;
}

export function getUserProfile() {
  // Signed-in users take their base identity (name, handle, email, lastLoginAt)
  // from the live auth session (g10.session), with per-account overrides layered on top.
  const identity = getSessionIdentity();
  if (!identity) return { ...DEFAULT_PROFILE };
  const base = { ...DEFAULT_PROFILE, ...identity };
  if (typeof window === 'undefined') return base;
  const storageKey = profileStorageKey(identity);
  if (!storageKey) return base;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...base,
          name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : base.name,
          handle:
            typeof parsed.handle === 'string' && parsed.handle.trim()
              ? parsed.handle.replace(/^@/, '')
              : base.handle,
          statusEmoji: typeof parsed.statusEmoji === 'string' ? parsed.statusEmoji : '',
          statusText: typeof parsed.statusText === 'string' ? parsed.statusText : '',

          // SPRINT 4 - Read saved personal profile information.
          bio: typeof parsed.bio === 'string' ? parsed.bio : '',
          picture: typeof parsed.picture === 'string' ? parsed.picture : '',

          // Always reflect email and lastLoginAt from the active server session.
          email: base.email,
          lastLoginAt: base.lastLoginAt,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return base;
}

export function saveUserProfile(partial) {
  const identity = getSessionIdentity();
  const current = getUserProfile();
  const merged = { ...current, ...partial };
  const fallbackName = identity?.name || DEFAULT_PROFILE.name;
  const fallbackHandle = identity?.handle || DEFAULT_PROFILE.handle;
  const next = {
    ...current,
    name: typeof merged.name === 'string' && merged.name.trim() ? merged.name.trim() : fallbackName,
    handle:
      typeof merged.handle === 'string' && merged.handle.trim()
        ? merged.handle.trim().replace(/^@/, '')
        : fallbackHandle,
    statusEmoji: typeof merged.statusEmoji === 'string' ? merged.statusEmoji : '',
    statusText: typeof merged.statusText === 'string' ? merged.statusText.trim() : '',

    // SPRINT 4 - Include personal profile information.
    bio: typeof merged.bio === 'string' ? merged.bio.trim() : '',
    picture: typeof merged.picture === 'string' ? merged.picture : '',

    email: identity?.email || '',
    lastLoginAt: identity?.lastLoginAt || null,
  };

  const storageKey = profileStorageKey(identity);
  if (storageKey && typeof window !== 'undefined') {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        name: next.name,
        handle: next.handle,
        statusEmoji: next.statusEmoji,
        statusText: next.statusText,

        // SPRINT 4 - Cache personal profile information.
        bio: next.bio,
        picture: next.picture,
      }));
    } catch {
      // ignore storage errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('profilechange', { detail: next }));
  }
  return next;
}

export function usePreferences() {
  const [prefs, setPrefs] = useState(() => getPreferences());

  useEffect(() => {
    applyPreferencesToDom(prefs);
  }, [prefs]);

  useEffect(() => {
    const sync = () => setPrefs(getPreferences());
    const onStorage = (event) => {
      if (!event.key || event.key === PREFERENCES_KEY || event.key === 'theme') {
        sync();
      }
    };
    window.addEventListener('preferenceschange', sync);
    window.addEventListener('storage', onStorage);

    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const onMediaChange = () => {
      const current = getPreferences();
      if (current.theme === 'system') {
        applyPreferencesToDom(current);
        setPrefs(current);
      }
    };
    media?.addEventListener?.('change', onMediaChange);

    return () => {
      window.removeEventListener('preferenceschange', sync);
      window.removeEventListener('storage', onStorage);
      media?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const updatePrefs = useCallback((partial) => {
    const next = savePreferences(partial);
    setPrefs(next);
    return next;
  }, []);

  const reset = useCallback(() => {
    const next = resetPreferences();
    setPrefs(next);
    return next;
  }, []);

  return [prefs, updatePrefs, reset];
}

export function useUserProfile() {
  const [profile, setProfile] = useState(() => getUserProfile());

  useEffect(() => {
    const sync = () => setProfile(getUserProfile());
    const onStorage = (event) => {
      if (!event.key || event.key === 'g10.session' || event.key.startsWith(PROFILE_KEY)) {
        sync();
      }
    };
    window.addEventListener('profilechange', sync);
    window.addEventListener('sessionchange', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('profilechange', sync);
      window.removeEventListener('sessionchange', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateProfile = useCallback((partial) => {
    const next = saveUserProfile(partial);
    setProfile(next);
    return next;
  }, []);

  return [profile, updateProfile];
}