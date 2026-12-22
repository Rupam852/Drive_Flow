import api from '@/lib/api';

export interface UserPreferences {
  floatingDockEnabled: boolean;
  keepLoggedIn: boolean;
  glassThemeEnabled: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  floatingDockEnabled: false,
  keepLoggedIn: false,
  glassThemeEnabled: false,
};

const getStorageKey = (role: 'user' | 'admin') => `driveflow_prefs_${role}`;

export function getStoredPreferences(role: 'user' | 'admin'): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(getStorageKey(role));
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return {
      floatingDockEnabled: typeof parsed.floatingDockEnabled === 'boolean' ? parsed.floatingDockEnabled : false,
      keepLoggedIn: typeof parsed.keepLoggedIn === 'boolean' ? parsed.keepLoggedIn : false,
      glassThemeEnabled: typeof parsed.glassThemeEnabled === 'boolean' ? parsed.glassThemeEnabled : false,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function applyPreferencesToDom(prefs: UserPreferences) {
  if (typeof document === 'undefined') return;
  if (prefs.glassThemeEnabled) {
    document.documentElement.classList.remove('no-glass');
  } else {
    document.documentElement.classList.add('no-glass');
  }
}

export function saveLocalPreferences(role: 'user' | 'admin', prefs: UserPreferences) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(role), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
  applyPreferencesToDom(prefs);
  window.dispatchEvent(new CustomEvent('driveflow:prefs-updated', { detail: { role, prefs } }));
}

export async function syncPreferencesFromServer(role: 'user' | 'admin'): Promise<UserPreferences> {
  try {
    const res = await api.get('/users/preferences', { timeout: 10000 });
    const normalized: UserPreferences = {
      floatingDockEnabled: !!res.data?.floatingDockEnabled,
      keepLoggedIn: !!res.data?.keepLoggedIn,
      glassThemeEnabled: res.data?.glassThemeEnabled !== false,
    };
    saveLocalPreferences(role, normalized);
    return normalized;
  } catch {
    const fallback = getStoredPreferences(role);
    applyPreferencesToDom(fallback);
    return fallback;
  }
}

export async function updatePreferenceOnServer(
  role: 'user' | 'admin',
  partial: Partial<UserPreferences>
): Promise<UserPreferences> {
  const current = getStoredPreferences(role);
  const optimistic: UserPreferences = { ...current, ...partial };
  saveLocalPreferences(role, optimistic);

  try {
    const res = await api.put('/users/preferences', partial, { timeout: 10000 });
    const serverPrefs: UserPreferences = {
      floatingDockEnabled: !!res.data?.floatingDockEnabled,
      keepLoggedIn: !!res.data?.keepLoggedIn,
      glassThemeEnabled: res.data?.glassThemeEnabled !== false,
    };
    saveLocalPreferences(role, serverPrefs);
    return serverPrefs;
  } catch (err) {
    // Revert optimistic update on failure so UI stays consistent with MongoDB
    saveLocalPreferences(role, current);
    throw err;
  }
}
