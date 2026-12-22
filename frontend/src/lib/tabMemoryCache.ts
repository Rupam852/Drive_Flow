'use client';

import api from '@/lib/api';
import { syncPreferencesFromServer } from '@/lib/userPreferences';

// Tab-level in-memory cache: persists across Next.js route/tab switches, resets on full page refresh
let activeUserScope = '';
const cacheMap = new Map<string, any>();
let userPrefetchedFor = '';
let adminPrefetchedFor = '';

function getCurrentUserScope(): string {
  if (typeof window === 'undefined') return '';
  try {
    const role = localStorage.getItem('role') || 'user';
    const raw = localStorage.getItem(`user_${role}`) || localStorage.getItem('user');
    if (raw) {
      const parsed = JSON.parse(raw);
      return `${role}:${parsed?._id || parsed?.id || parsed?.email || ''}`;
    }
    return role;
  } catch {
    return '';
  }
}

function ensureScope() {
  const scope = getCurrentUserScope();
  if (scope !== activeUserScope) {
    cacheMap.clear();
    activeUserScope = scope;
    userPrefetchedFor = '';
    adminPrefetchedFor = '';
  }
}

export function getTabCache<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  ensureScope();
  return cacheMap.has(key) ? (cacheMap.get(key) as T) : null;
}

export function setTabCache<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  ensureScope();
  cacheMap.set(key, value);
}

export function clearTabCache(): void {
  cacheMap.clear();
  activeUserScope = '';
  userPrefetchedFor = '';
  adminPrefetchedFor = '';
}

export function prefetchUserScreens(): void {
  if (typeof window === 'undefined') return;
  ensureScope();
  const scope = activeUserScope;
  if (!scope || userPrefetchedFor === scope) return;
  userPrefetchedFor = scope;

  // Background silent prefetch for Profile, Notifications, Settings
  if (!getTabCache('profile:user')) {
    api.get('/auth/profile').then((res) => {
      if (res.data) setTabCache('profile:user', res.data);
    }).catch(() => {});
  }
  if (!getTabCache('user:notifications')) {
    api.get('/notifications').then((res) => {
      if (Array.isArray(res.data?.notifications)) {
        setTabCache('user:notifications', res.data.notifications);
      }
    }).catch(() => {});
  }
  if (!getTabCache('settings:sessions:user')) {
    api.get('/users/sessions').then((res) => {
      if (Array.isArray(res.data?.sessions)) {
        setTabCache('settings:sessions:user', res.data.sessions);
      }
    }).catch(() => {});
  }
  syncPreferencesFromServer('user').catch(() => {});
}

export function prefetchAdminScreens(): void {
  if (typeof window === 'undefined') return;
  ensureScope();
  const scope = activeUserScope;
  if (!scope || adminPrefetchedFor === scope) return;
  adminPrefetchedFor = scope;

  // Background silent prefetch for Profile, Notifications, AI Config, Settings, Users
  if (!getTabCache('profile:admin')) {
    api.get('/auth/profile').then((res) => {
      if (res.data) setTabCache('profile:admin', res.data);
    }).catch(() => {});
  }
  if (!getTabCache('admin:notif-users')) {
    api.get('/users').then((res) => {
      if (Array.isArray(res.data)) {
        setTabCache('admin:notif-users', res.data.filter((u: any) => u.role !== 'admin'));
      }
    }).catch(() => {});
  }
  if (!getTabCache('admin:notifications')) {
    api.get('/notifications/admin').then((res) => {
      if (Array.isArray(res.data?.notifications)) {
        setTabCache('admin:notifications', res.data.notifications);
      }
    }).catch(() => {});
  }
  if (!getTabCache('admin:ai-config')) {
    api.get('/ai/config').then((res) => {
      if (res.data) setTabCache('admin:ai-config', res.data);
    }).catch(() => {});
  }
  if (!getTabCache('settings:sessions:admin')) {
    api.get('/users/sessions').then((res) => {
      if (Array.isArray(res.data?.sessions)) {
        setTabCache('settings:sessions:admin', res.data.sessions);
      }
    }).catch(() => {});
  }
  syncPreferencesFromServer('admin').catch(() => {});
}
