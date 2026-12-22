'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Settings,
  Smartphone,
  ShieldCheck,
  Sparkles,
  Cloud,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Laptop,
  LogOut,
  RefreshCw,
  MonitorSmartphone,
  Clock,
  X,
} from 'lucide-react';
import api from '@/lib/api';
import { getTabCache, setTabCache } from '@/lib/tabMemoryCache';
import {
  UserPreferences,
  getStoredPreferences,
  syncPreferencesFromServer,
  updatePreferenceOnServer,
} from '@/lib/userPreferences';

interface DeviceSessionItem {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: 'web' | 'android';
  browser?: string;
  os?: string;
  ipAddress?: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 60 * 1000) return 'Active now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

interface SettingsViewProps {
  role: 'user' | 'admin';
}

export default function SettingsView({ role }: SettingsViewProps) {
  const router = useRouter();
  const cachedSessions = typeof window !== 'undefined' ? getTabCache<DeviceSessionItem[]>(`settings:sessions:${role}`) : null;
  const [prefs, setPrefs] = useState<UserPreferences>(() => getStoredPreferences(role));
  const [loading, setLoading] = useState<boolean>(false);
  const [savingKey, setSavingKey] = useState<keyof UserPreferences | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Logged-in Devices state
  const [sessions, setSessions] = useState<DeviceSessionItem[]>(() => cachedSessions ?? []);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(() => !cachedSessions);
  const [revoking, setRevoking] = useState<boolean>(false);
  const [confirmTarget, setConfirmTarget] = useState<
    { type: 'single'; session: DeviceSessionItem } | { type: 'others' } | null
  >(null);

  // Admin-only Global DriveFlow AI User Access toggle
  const [aiChatEnabled, setAiChatEnabled] = useState<boolean>(true);
  const [aiChatLoaded, setAiChatLoaded] = useState<boolean>(false);
  const [togglingAiChat, setTogglingAiChat] = useState<boolean>(false);
  const aiMutatedRef = useRef<boolean>(false);

  useEffect(() => {
    if (role !== 'admin') return;
    let active = true;
    api.get('/ai/chat/status').then((res) => {
      if (!active) return;
      if (!aiMutatedRef.current && typeof res.data?.enabledForUsers === 'boolean') {
        setAiChatEnabled(res.data.enabledForUsers);
      }
      setAiChatLoaded(true);
    }).catch(() => {
      if (active) setAiChatLoaded(true);
    });
    return () => { active = false; };
  }, [role]);

  const handleToggleAiChatGlobal = async () => {
    if (togglingAiChat || !aiChatLoaded) return;
    setTogglingAiChat(true);
    aiMutatedRef.current = true;
    try {
      const nextVal = !aiChatEnabled;
      const res = await api.put('/ai/chat/toggle', { enabled: nextVal });
      setAiChatEnabled(Boolean(res.data?.enabledForUsers));
      showToast(res.data?.message || (nextVal ? 'DriveFlow AI enabled for users' : 'DriveFlow AI disabled for users'));
    } catch {
      showToast('Failed to update DriveFlow AI setting', 'error');
    } finally {
      setTogglingAiChat(false);
    }
  };

  const fetchSessions = useCallback(async (force = false) => {
    if (!force && getTabCache<DeviceSessionItem[]>(`settings:sessions:${role}`)) {
      setSessionsLoading(false);
      return;
    }
    setSessionsLoading(true);
    try {
      const res = await api.get('/users/sessions');
      const list = Array.isArray(res.data?.sessions) ? res.data.sessions : [];
      setSessions(list);
      setTabCache(`settings:sessions:${role}`, list);
    } catch {
      // Keep existing list on transient error
    } finally {
      setSessionsLoading(false);
    }
  }, [role]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  useEffect(() => {
    let active = true;
    syncPreferencesFromServer(role).then((latest) => {
      if (active) {
        setPrefs(latest);
        setLoading(false);
      }
    });

    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{ role: 'user' | 'admin'; prefs: UserPreferences }>;
      if (custom.detail?.role === role && custom.detail?.prefs) {
        setPrefs(custom.detail.prefs);
      }
    };

    window.addEventListener('driveflow:prefs-updated', handleSync);
    return () => {
      active = false;
      window.removeEventListener('driveflow:prefs-updated', handleSync);
    };
  }, [role]);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleToggle = async (key: keyof UserPreferences) => {
    if (savingKey) return;
    const nextVal = !prefs[key];
    setSavingKey(key);
    try {
      const updated = await updatePreferenceOnServer(role, { [key]: nextVal });
      setPrefs(updated);
      showToast('Preference saved & synced across Web and App');
      if (key === 'keepLoggedIn') {
        fetchSessions();
      }
    } catch {
      showToast('Failed to save preference. Please try again.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const handleConfirmDeviceLogout = async () => {
    if (!confirmTarget || revoking) return;
    setRevoking(true);
    try {
      if (confirmTarget.type === 'single') {
        const res = await api.delete(`/users/sessions/${confirmTarget.session.id}`);
        if (res.data?.loggedOutCurrent) {
          localStorage.removeItem(`token_${role}`);
          localStorage.removeItem(`lastActiveTime_${role}`);
          if (localStorage.getItem('role') === role) {
            localStorage.removeItem('role');
            localStorage.removeItem('token');
          }
          setConfirmTarget(null);
          router.replace('/login');
          return;
        }
        setSessions((prev) => prev.filter((s) => s.id !== confirmTarget.session.id));
        showToast(`${confirmTarget.session.deviceName} logged out`);
      } else {
        await api.delete('/users/sessions');
        setSessions((prev) => prev.filter((s) => s.isCurrent));
        showToast('All other devices logged out');
      }
      setConfirmTarget(null);
    } catch {
      showToast('Failed to logout device. Please try again.', 'error');
    } finally {
      setRevoking(false);
    }
  };

  const toggleItems: Array<{
    key: keyof UserPreferences;
    title: string;
    description: string;
    icon: typeof Smartphone;
    accent: string;
    defaultLabel: string;
  }> = [
    {
      key: 'floatingDockEnabled',
      title: 'Mobile Floating Pill Dock',
      description: 'Floating quick-navigation bar at the bottom of mobile screens.',
      icon: Smartphone,
      accent: 'bg-cyan-500/15 text-cyan-500 dark:text-cyan-400 border-cyan-500/25',
      defaultLabel: 'Default: OFF',
    },
    {
      key: 'keepLoggedIn',
      title: 'Stay Logged In',
      description: 'Keep website sessions active without automatic inactivity logout.',
      icon: ShieldCheck,
      accent: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      defaultLabel: 'Default: OFF',
    },
    {
      key: 'glassThemeEnabled',
      title: 'Liquid Glass Theme',
      description: '3D crystal glass cards and blur effects. Turn off for a solid UI.',
      icon: Sparkles,
      accent: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/25',
      defaultLabel: 'Default: ON',
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[var(--foreground)] tracking-tight flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-purple-500" />
            <span>Settings</span>
          </h2>
          <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1">
            Preferences sync automatically between Website and Android App.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-xs font-semibold text-purple-600 dark:text-purple-300 self-start sm:self-auto whitespace-nowrap shrink-0">
          {loading || savingKey ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Cloud className="w-3.5 h-3.5" />
          )}
          <span>{savingKey ? 'Syncing...' : loading ? 'Loading...' : 'Cloud Synced'}</span>
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`px-4 py-3 rounded-2xl border flex items-center gap-2.5 text-xs sm:text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </motion.div>
      )}

      {/* Minimal Grouped Preferences Card */}
      <div className="glass-card rounded-3xl border border-[var(--glass-card-border)] divide-y divide-[var(--color-border-val)] overflow-hidden">
        {toggleItems.map(({ key, title, description, icon: Icon, accent }) => {
          const enabled = prefs[key];
          const isSaving = savingKey === key;

          return (
            <div
              key={key}
              className="px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 hover:bg-slate-100/50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold text-[var(--foreground)]">{title}</h3>
                  <p className="text-xs text-[var(--color-muted-val)] mt-0.5 leading-snug">
                    {description}
                  </p>
                </div>
              </div>

              {/* ON/OFF Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                disabled={isSaving}
                onClick={() => handleToggle(key)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-purple-500/50 cursor-pointer ${
                  enabled
                    ? 'bg-purple-600'
                    : 'bg-slate-300 dark:bg-white/15'
                } ${isSaving ? 'opacity-60' : ''}`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          );
        })}

        {role === 'admin' && (
          <div className="px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 hover:bg-slate-100/50 dark:hover:bg-white/[0.02] transition-colors">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 text-purple-500 bg-purple-500/12 border-purple-500/25">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-semibold text-[var(--foreground)]">DriveFlow AI (User Access)</h3>
                <p className="text-xs text-[var(--color-muted-val)] mt-0.5 leading-snug">
                  Turn DriveFlow AI on or off for all users. Admin access always stays enabled.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={aiChatEnabled}
              disabled={togglingAiChat || !aiChatLoaded}
              onClick={handleToggleAiChatGlobal}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-purple-500/50 cursor-pointer ${
                aiChatEnabled ? 'bg-purple-600' : 'bg-slate-300 dark:bg-white/15'
              } ${togglingAiChat || !aiChatLoaded ? 'opacity-60' : ''}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  aiChatEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* Logged-in Devices Section */}
      <div className="glass-card liquid-spotlight p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl border bg-sky-500/15 text-sky-500 dark:text-sky-400 border-sky-500/25 flex items-center justify-center shrink-0">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Logged-in Devices</h3>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 tabular-nums">
                  {sessions.length} {sessions.length === 1 ? 'device' : 'devices'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-400 mt-1">
                {prefs.keepLoggedIn
                  ? 'Stay Logged In is ON — Website and Android App sessions stay active until you manually log them out.'
                  : `Stay Logged In is OFF — Inactive website sessions auto-logout after ${role === 'admin' ? '60' : '30'} minutes. Android App stays logged in until you log it out.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => fetchSessions(true)}
              disabled={sessionsLoading}
              title="Refresh devices"
              className="p-2 rounded-xl border border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${sessionsLoading ? 'animate-spin' : ''}`} />
            </button>
            {sessions.filter((s) => !s.isCurrent).length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmTarget({ type: 'others' })}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                Logout Other Devices
              </button>
            )}
          </div>
        </div>

        {sessionsLoading && sessions.length === 0 ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading active devices...</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-6 text-center text-xs sm:text-sm text-slate-500 dark:text-gray-400 rounded-xl border border-dashed border-slate-200 dark:border-white/10">
            No tracked sessions found yet. Re-login on a device to see it listed here.
          </div>
        ) : (
          <div className="space-y-2.5">
            {sessions.map((session) => {
              const isAndroid = session.platform === 'android';
              const isMobileBrowser = !isAndroid && /Android|iOS/i.test(session.os || '');
              const DeviceIcon = isAndroid || isMobileBrowser ? Smartphone : Laptop;

              return (
                <div
                  key={session.id}
                  className={`p-3.5 sm:p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    session.isCurrent
                      ? 'bg-purple-500/5 border-purple-500/25'
                      : 'bg-slate-50/70 dark:bg-white/[0.03] border-slate-200/70 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isAndroid
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                          : 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25'
                      }`}
                    >
                      <DeviceIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {session.deviceName}
                        </span>
                        {session.isCurrent && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25">
                            This Device
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            isAndroid
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                              : 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
                          }`}
                        >
                          {isAndroid ? 'Android App' : 'Website'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 dark:text-gray-400 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(session.lastActiveAt)}
                        </span>
                        <span>• Signed in {new Date(session.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmTarget({ type: 'single', session })}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors cursor-pointer self-end sm:self-center shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Popup before Device Logout */}
      <AnimatePresence>
        {confirmTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !revoking && setConfirmTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-red-500/15 border border-red-500/25 text-red-500 flex items-center justify-center shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <button
                  type="button"
                  disabled={revoking}
                  onClick={() => setConfirmTarget(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {confirmTarget.type === 'single'
                    ? `Logout ${confirmTarget.session.deviceName}?`
                    : 'Logout All Other Devices?'}
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-400 mt-1.5 leading-relaxed">
                  {confirmTarget.type === 'single'
                    ? confirmTarget.session.isCurrent
                      ? 'You are about to log out of this current device. You will need to sign in again.'
                      : `This will immediately sign out your account from ${confirmTarget.session.deviceName} (${confirmTarget.session.platform === 'android' ? 'Android App' : 'Website'}).`
                    : 'All other logged-in Website and Android App sessions will be signed out immediately.'}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={revoking}
                  onClick={() => setConfirmTarget(null)}
                  className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-gray-300 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={revoking}
                  onClick={handleConfirmDeviceLogout}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-500 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {revoking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{revoking ? 'Logging out...' : 'Confirm Logout'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
