import { useEffect } from 'react';
import { getStoredPreferences } from '@/lib/userPreferences';
import api from '@/lib/api';

export function isNativeMobileApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  if (typeof cap.getPlatform === 'function') {
    const platform = cap.getPlatform();
    return platform === 'android' || platform === 'ios';
  }
  return true;
}

export function useInactivityTimeout(
  role: 'user' | 'admin',
  handleLogout: (isExpired?: boolean) => void
) {
  useEffect(() => {
    // Android App Safety Guard: NEVER auto-logout on mobile app
    if (isNativeMobileApp()) return;

    // User: 30 minutes, Admin: 1 hour (60 minutes)
    const timeoutLimit = role === 'admin' ? 60 * 60 * 1000 : 30 * 60 * 1000;
    const tokenKey = role === 'admin' ? 'token_admin' : 'token_user';
    const lastActiveKey = `lastActiveTime_${role}`;

    const checkTimeout = () => {
      // Respect user/admin "Stay Logged In" preference
      if (getStoredPreferences(role).keepLoggedIn) return false;

      const token = localStorage.getItem(tokenKey);
      if (!token) return false;

      const lastActive = localStorage.getItem(lastActiveKey);
      if (lastActive) {
        const diff = Date.now() - parseInt(lastActive, 10);
        if (diff > timeoutLimit) {
          localStorage.removeItem(lastActiveKey);
          handleLogout(true);
          return true;
        }
      } else {
        localStorage.setItem(lastActiveKey, Date.now().toString());
      }
      return false;
    };

    // Run check immediately on mount/load
    checkTimeout();

    const updateActivity = () => {
      const token = localStorage.getItem(tokenKey);
      if (!token) return;

      const lastActive = localStorage.getItem(lastActiveKey);
      if (lastActive) {
        const diff = Date.now() - parseInt(lastActive, 10);
        if (diff > timeoutLimit) {
          checkTimeout();
          return;
        }
      }
      localStorage.setItem(lastActiveKey, Date.now().toString());
    };

    const handleVisibilityOrFocus = () => {
      checkTimeout();
    };

    // Listen to user interactions with passive event listeners
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach(event => {
      window.addEventListener(event, updateActivity, { passive: true });
    });

    window.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    // Periodically check inactivity (every 10 seconds)
    const interval = setInterval(checkTimeout, 10000);

    return () => {
      events.forEach(event => {
        window.removeEventListener(event, updateActivity);
      });
      window.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      clearInterval(interval);
    };
  }, [role, handleLogout]);
}

export function isSessionExpired(role: 'user' | 'admin'): boolean {
  if (typeof window === 'undefined') return false;
  // Android App Safety Guard: NEVER expire session on mobile app
  if (isNativeMobileApp()) return false;
  // Respect user/admin "Stay Logged In" preference
  if (getStoredPreferences(role).keepLoggedIn) return false;

  const timeoutLimit = role === 'admin' ? 60 * 60 * 1000 : 30 * 60 * 1000;
  const lastActiveKey = `lastActiveTime_${role}`;
  const lastActive = localStorage.getItem(lastActiveKey);
  if (!lastActive) return false;

  const diff = Date.now() - parseInt(lastActive, 10);
  return diff > timeoutLimit;
}

export function clearExpiredSession(role: 'user' | 'admin') {
  if (typeof window === 'undefined') return;
  const tokenKey = role === 'admin' ? 'token_admin' : 'token_user';
  const lastActiveKey = `lastActiveTime_${role}`;
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(lastActiveKey);
  if (localStorage.getItem('role') === role) {
    localStorage.removeItem('role');
    localStorage.removeItem('token');
  }
}

/**
 * Lightweight session heartbeat for both Website and Android App.
 * Detects remote device logout within seconds (or immediately on tab/app focus).
 */
export function useSessionHeartbeat(role: 'user' | 'admin') {
  useEffect(() => {
    const tokenKey = role === 'admin' ? 'token_admin' : 'token_user';

    const verifySession = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const token = localStorage.getItem(tokenKey) || localStorage.getItem('token');
      if (!token) return;
      api
        .get('/auth/session')
        .then((res) => {
          if (res.data?.status) {
            try {
              const raw = localStorage.getItem('user');
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed.status !== res.data.status) {
                  parsed.status = res.data.status;
                  localStorage.setItem('user', JSON.stringify(parsed));
                }
              }
            } catch {}
            window.dispatchEvent(
              new CustomEvent('driveflow:account-status', { detail: { status: res.data.status } })
            );
          }
        })
        .catch(() => {});
    };

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        verifySession();
      }
    };

    window.addEventListener('focus', verifySession);
    document.addEventListener('visibilitychange', handleVisible);
    const interval = setInterval(verifySession, 12000);

    return () => {
      window.removeEventListener('focus', verifySession);
      document.removeEventListener('visibilitychange', handleVisible);
      clearInterval(interval);
    };
  }, [role]);
}
