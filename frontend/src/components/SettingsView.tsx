'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Settings, Smartphone, ShieldCheck, Sparkles, Cloud, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  UserPreferences,
  getStoredPreferences,
  syncPreferencesFromServer,
  updatePreferenceOnServer,
} from '@/lib/userPreferences';

interface SettingsViewProps {
  role: 'user' | 'admin';
}

export default function SettingsView({ role }: SettingsViewProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(() => getStoredPreferences(role));
  const [loading, setLoading] = useState<boolean>(true);
  const [savingKey, setSavingKey] = useState<keyof UserPreferences | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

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
    } catch {
      showToast('Failed to save preference. Please try again.', 'error');
    } finally {
      setSavingKey(null);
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
      description: 'Show a floating quick-navigation pill bar at the bottom of mobile screens.',
      icon: Smartphone,
      accent: 'bg-cyan-500/15 text-cyan-500 dark:text-cyan-400 border-cyan-500/25',
      defaultLabel: 'Default: OFF',
    },
    {
      key: 'keepLoggedIn',
      title: 'Stay Logged In (Disable Auto-Logout)',
      description: 'Keep your website session active without automatic inactivity logout. You can turn this off anytime.',
      icon: ShieldCheck,
      accent: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      defaultLabel: 'Default: OFF',
    },
    {
      key: 'glassThemeEnabled',
      title: 'Liquid Glass Theme',
      description: 'Enable 3D crystal glass cards, blur effects, and spotlight highlights. Turn off for a clean solid UI.',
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
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-purple-500" />
            <span>App & Web Settings</span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-gray-400 mt-1">
            Customize your DriveFlow experience. All toggles sync automatically between Website and Android App.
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

      {/* Toggle Cards */}
      <div className="space-y-4">
        {toggleItems.map(({ key, title, description, icon: Icon, accent, defaultLabel }) => {
          const enabled = prefs[key];
          const isSaving = savingKey === key;

          return (
            <div
              key={key}
              className="glass-card liquid-spotlight p-5 sm:p-6 rounded-2xl flex items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4 min-w-0">
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-gray-300">
                      {defaultLabel}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-400 mt-1 leading-relaxed">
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
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-purple-500/50 cursor-pointer ${
                  enabled
                    ? 'bg-purple-600'
                    : 'bg-slate-300 dark:bg-white/15'
                } ${isSaving ? 'opacity-60' : ''}`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
