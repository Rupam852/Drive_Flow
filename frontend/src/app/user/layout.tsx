'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutDashboard, FolderOpen, LogOut, Menu, X, HardDrive, User as UserIcon, Smartphone, RefreshCw, Bell, Settings, ShieldAlert, Mail, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useAndroidBack } from '@/hooks/useAndroidBack';
import { useInactivityTimeout, useSessionHeartbeat } from '@/hooks/useInactivityTimeout';
import CloudLogo from '@/components/CloudLogo';
import AndroidAppModal from '@/components/AndroidAppModal';
import ThemeToggle from '@/components/ThemeToggle';
import NotificationBell from '@/components/NotificationBell';
import AppUpdaterModal from '@/components/AppUpdaterModal';
import SidebarProfileCard from '@/components/SidebarProfileCard';
import { useAppUpdater } from '@/hooks/useAppUpdater';
import { NOTIFICATION_SYNC_EVENT, NotificationSyncPayload } from '@/lib/notificationState';
import api from '@/lib/api';
import { prefetchUserScreens, clearTabCache } from '@/lib/tabMemoryCache';
import {
  UserPreferences,
  getStoredPreferences,
  applyPreferencesToDom,
  syncPreferencesFromServer,
} from '@/lib/userPreferences';

const navItems = [
  { label: 'Dashboard', href: '/user/dashboard', icon: LayoutDashboard },
  { label: 'My Files', href: '/user/files', icon: FolderOpen },
  { label: 'DriveFlow AI', href: '/user/ai', icon: Sparkles },
  { label: 'Notifications', href: '/user/notifications', icon: Bell },
  { label: 'Profile', href: '/user/profile', icon: UserIcon },
  { label: 'Settings', href: '/user/settings', icon: Settings },
];

export default function UserLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const [showUpdaterModal, setShowUpdaterModal] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isSessionExpired, setIsSessionExpired] = useState(false);
  const [isSuspended, setIsSuspended] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw)?.status === 'suspended' : false;
    } catch {
      return false;
    }
  });
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [prefs, setPrefs] = useState<UserPreferences>(() => getStoredPreferences('user'));

  const {
    currentVersion,
    latestVersion,
    hasUpdate,
    downloadUrl,
    description,
    isChecking,
    statusMessage,
    autoCheckEnabled,
    checkForUpdates,
    toggleAutoCheck,
  } = useAppUpdater();
  const [authorized, setAuthorized] = useState(() => {
    if (typeof window === 'undefined') return true;
    return !!(localStorage.getItem('token_user') || localStorage.getItem('token'));
  });
  const router = useRouter();
  const pathname = usePathname();

  // Combined Mount & Auth Check (Client-only)
  useEffect(() => {
    try {
      setIsNativeApp(!!(window as any).Capacitor?.isNativePlatform?.());

      // If user is currently an Admin, redirect them out of /user routes
      let role = '';
      try {
        role = localStorage.getItem('role') || '';
        if (!role) {
          const userStr = localStorage.getItem('user');
          if (userStr) role = JSON.parse(userStr).role || '';
        }
      } catch {}

      if (role === 'admin') {
        if (pathname?.includes('/notifications')) {
          router.replace('/admin/notifications');
        } else {
          router.replace('/admin/dashboard');
        }
        return;
      }

      const token = localStorage.getItem('token_user') || localStorage.getItem('token');
      if (token) {
        setAuthorized(true);
        prefetchUserScreens();
      } else {
        router.replace('/login');
      }
    } catch (e) {
      router.replace('/login');
    }
  }, [router, pathname]);

  // Listen for native status bar notification tap event to open Updater
  useEffect(() => {
    const handleOpenUpdater = () => {
      setShowUpdaterModal(true);
    };
    window.addEventListener('open-app-updater', handleOpenUpdater);
    return () => window.removeEventListener('open-app-updater', handleOpenUpdater);
  }, []);

  // Listen for global notification sync events to update menu badges in real-time
  useEffect(() => {
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<NotificationSyncPayload>;
      const detail = customEvent.detail;
      if (!detail) return;

      if (detail.type === 'set_count' && typeof detail.unreadCount === 'number') {
        setUnreadNotifs(detail.unreadCount);
      } else if (detail.type === 'clear') {
        setUnreadNotifs(0);
      } else if (detail.type === 'decrement') {
        setUnreadNotifs(prev => Math.max(0, prev - (detail.delta || 1)));
      }
    };

    window.addEventListener(NOTIFICATION_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(NOTIFICATION_SYNC_EVENT, handleSync);
  }, []);

  // Lock body scroll when sidebar is open on mobile
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [sidebarOpen]);

  // Android back gesture handling (priority 0)
  useAndroidBack(() => {
    if (sidebarOpen) {
      setSidebarOpen(false);
      return true; // handled
    }
    
    // Check if we are on dashboard. If so, return false to let Capacitor exit app.
    // If not on dashboard, navigate to dashboard
    if (pathname === '/user/dashboard') {
      import('@capacitor/app').then(({ App }) => App.exitApp());
      return true;
    } else {
      router.push('/user/dashboard');
      return true;
    }
  }, 0, [sidebarOpen, pathname, router]);

  const handleLogout = (isExpired: boolean = false) => {
    if (isLoggingOut) return;
    if (isExpired === true) setIsSessionExpired(true);
    setIsLoggingOut(true);
    api.post('/auth/logout').catch(() => {});
    setTimeout(() => {
      clearTabCache();
      localStorage.removeItem('token_user');
      localStorage.removeItem('lastActiveTime_user');
      sessionStorage.removeItem('driveflow_app_prompt_dismissed');
      // Only remove generic role if it matches user
      if (localStorage.getItem('role') === 'user') {
        localStorage.removeItem('role');
        localStorage.removeItem('token');
      }
      router.replace(isExpired === true ? '/login?expired=true' : '/login');
    }, 600);
  };

  useInactivityTimeout('user', handleLogout);
  useSessionHeartbeat('user');

  // Sync user preferences (Mobile Dock, Stay Logged In, Liquid Glass Theme) across Web & App
  useEffect(() => {
    const initial = getStoredPreferences('user');
    setPrefs(initial);
    applyPreferencesToDom(initial);
    syncPreferencesFromServer('user').then(setPrefs);

    const onPrefsUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ role: 'user' | 'admin'; prefs: UserPreferences }>;
      if (custom.detail?.role === 'user' && custom.detail?.prefs) {
        setPrefs(custom.detail.prefs);
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncPreferencesFromServer('user').then(setPrefs);
      }
    };

    window.addEventListener('driveflow:prefs-updated', onPrefsUpdated);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const onAccountStatus = (e: Event) => {
      const custom = e as CustomEvent<{ status?: string }>;
      if (custom.detail?.status) {
        setIsSuspended(custom.detail.status === 'suspended');
      }
    };
    window.addEventListener('driveflow:account-status', onAccountStatus);
    api.get('/auth/session')
      .then((res) => {
        if (res.data?.status) setIsSuspended(res.data.status === 'suspended');
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('driveflow:prefs-updated', onPrefsUpdated);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('driveflow:account-status', onAccountStatus);
    };
  }, []);

  // While mounting or verifying, show a stable loading screen
  if (!mounted || !authorized) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex flex-col items-center justify-center text-[var(--foreground)]">
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm text-gray-400 font-medium tracking-wide">Connecting...</p>
        </div>
      </div>
    );
  }

  if (isSuspended) {
    return (
      <div className="min-h-[100dvh] w-full bg-[var(--background)] flex items-center justify-center p-4">
        <div className="glass-card max-w-md w-full rounded-3xl border border-red-500/25 p-7 sm:p-8 text-center shadow-2xl space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight">You are Suspended</h1>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)] leading-relaxed">
              Your DriveFlow account has been temporarily suspended by an administrator. You cannot access files or workspace features until your account is restored.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <a
              href="mailto:rupambairagya08@gmail.com?subject=Suspended%20Account%20Inquiry"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 !text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>Contact Admin</span>
            </a>
            <button
              type="button"
              onClick={() => handleLogout(false)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-600 dark:text-red-400 border border-red-500/25 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <AndroidAppModal isOpen={showAndroidModal} onClose={() => setShowAndroidModal(false)} />
      {isNativeApp && (
        <AppUpdaterModal
          isOpen={showUpdaterModal}
          onClose={() => setShowUpdaterModal(false)}
          currentVersion={currentVersion}
          latestVersion={latestVersion}
          hasUpdate={hasUpdate}
          downloadUrl={downloadUrl}
          description={description}
          isChecking={isChecking}
          statusMessage={statusMessage}
          autoCheckEnabled={autoCheckEnabled}
          onCheckForUpdates={() => checkForUpdates(true)}
          onToggleAutoCheck={toggleAutoCheck}
        />
      )}

      {/* Smooth Logout Transition Overlay */}
      <AnimatePresence>
        {isLoggingOut && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center text-white p-4 select-none"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 350, damping: 25 }}
              className="bg-[#0f172a]/95 border border-purple-500/30 rounded-3xl p-8 shadow-[0_0_50px_rgba(168,85,247,0.2)] flex flex-col items-center gap-4 text-center max-w-xs w-full relative overflow-hidden"
            >
              <div className="relative flex items-center justify-center">
                <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
                <LogOut className="w-5 h-5 text-purple-400 absolute" />
              </div>

              <div>
                <h4 className="text-base font-bold text-white tracking-wide">
                  {isSessionExpired ? 'Session Expired' : 'Logging Out...'}
                </h4>
                <p className="text-xs text-gray-400 mt-1">
                  {isSessionExpired ? 'Logged out due to 30 minutes of inactivity' : 'Clearing session & redirecting safely'}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Mobile Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 z-20 lg:hidden backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar — hidden off-screen on mobile, always visible on lg+ */}
      <aside
        className={`fixed top-0 left-0 z-30 h-full w-64 glass border-r border-white/10 flex flex-col transition-transform duration-300 ease-in-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="p-6 border-b border-slate-200/60 dark:border-white/10">
          <div className="flex items-center gap-3">
            <CloudLogo size={38} />
            <div>
              <h1 className="font-bold text-slate-900 dark:text-white text-lg leading-none">DriveFlow</h1>
              <span className="text-xs text-purple-600 dark:text-purple-400 font-medium">Cloud Workspace</span>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(({ label, href, icon: Icon }) => {
            const isActive = pathname === href;
            return (
              <Link
                key={label}
                href={href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] transition-all border cursor-pointer group
                  ${isActive
                    ? 'bg-[var(--color-primary)]/15 text-[var(--color-primary)] border-[var(--color-primary)]/30 font-semibold shadow-sm'
                    : 'text-[var(--color-muted-val)] hover:bg-slate-100/80 dark:hover:bg-white/5 hover:text-[var(--foreground)] border-transparent'}`}>
                <div className="flex items-center gap-3">
                  <div className="relative flex items-center justify-center">
                    <Icon className={`w-[18px] h-[18px] flex-shrink-0 transition-transform duration-150 ${isActive ? 'scale-105' : 'group-hover:scale-105'}`} />
                    {label === 'Notifications' && unreadNotifs > 0 && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#080711]" />
                    )}
                  </div>
                  <span className="font-medium leading-none tracking-[-0.01em]">{label}</span>
                </div>
                {label === 'Notifications' && unreadNotifs > 0 && (
                  <span className="flex h-4 min-w-4 px-1.5 items-center justify-center rounded-full bg-red-500 text-[10px] font-extrabold text-white shadow-sm">
                    {unreadNotifs > 9 ? '9+' : unreadNotifs}
                  </span>
                )}
              </Link>
            );
          })}

          {/* App Update Button (Right below Profile - ONLY on Android Mobile App) */}
          {isNativeApp && (
            <button
              onClick={() => {
                setShowUpdaterModal(true);
                setSidebarOpen(false);
              }}
              className="flex items-center justify-between w-full px-3 py-2.5 rounded-xl text-[13.5px] text-[var(--color-muted-val)] hover:bg-slate-100/80 dark:hover:bg-white/5 hover:text-[var(--foreground)] transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <RefreshCw className={`w-[18px] h-[18px] flex-shrink-0 ${isChecking ? 'animate-spin text-blue-500' : 'group-hover:rotate-45 transition-transform duration-300'}`} />
                <span className="font-medium leading-none tracking-[-0.01em]">App Update</span>
              </div>
              {hasUpdate ? (
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-gray-300">
                  {currentVersion}
                </span>
              )}
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-slate-200/60 dark:border-white/10 space-y-2">
          <SidebarProfileCard role="user" onNavigate={() => setSidebarOpen(false)} />
          <button onClick={() => setShowLogoutConfirm(true)}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] text-[var(--color-muted-val)] hover:bg-red-500/10 hover:text-red-500 dark:hover:text-red-400 transition-all w-full cursor-pointer">
            <LogOut className="w-[18px] h-[18px]" />
            <span className="font-medium leading-none">Logout</span>
          </button>
        </div>
      </aside>

      {/* Main content — offset on desktop to account for fixed sidebar */}
      <div className="flex flex-col min-h-screen lg:pl-64">
        <header className="sticky top-0 z-10 h-16 glass border-b border-white/10 flex items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden text-gray-400 hover:text-white p-1 relative"
              aria-label="Toggle navigation menu"
            >
              {sidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              {/* Show red indicator on hamburger if update available or unread notifications */}
              {!sidebarOpen && ((isNativeApp && hasUpdate) || unreadNotifs > 0) && (
                <span className="absolute top-1 right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 ring-2 ring-white dark:ring-[#080711]"></span>
                </span>
              )}
            </button>
            <h2 className="text-slate-900 dark:text-white font-semibold">{navItems.find(n => n.href === pathname)?.label || 'DriveFlow'}</h2>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Website Only - Android App Download Button */}
            {!isNativeApp && (
              <button
                onClick={() => setShowAndroidModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-xs font-semibold transition-all active:scale-95 cursor-pointer shadow-sm"
                title="Download Android App"
              >
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="hidden sm:inline text-emerald-700 dark:text-emerald-300">Android App</span>
                <span className="sm:hidden text-emerald-700 dark:text-emerald-300">App</span>
              </button>
            )}
            <NotificationBell />
            <a
              href="https://github.com/Rupam852"
              target="_blank"
              rel="noopener noreferrer"
              title="GitHub Profile"
              aria-label="Visit Rupam852 on GitHub"
              className="p-2 rounded-xl border border-[var(--color-border-val)] bg-white/80 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-[var(--foreground)] transition-all active:scale-95 flex items-center justify-center shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
              </svg>
            </a>
            <ThemeToggle />
          </div>
        </header>

        <main className={`flex-1 overflow-y-auto p-4 lg:p-6 ${prefs.floatingDockEnabled ? 'pb-24 lg:pb-6' : ''}`}>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Floating Liquid Glass Pill Dock (Controlled by Settings Toggle - Default OFF) */}
      {prefs.floatingDockEnabled && (
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-20 glass-card rounded-2xl px-2 py-1.5 flex items-center justify-around shadow-2xl"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        {navItems.slice(0, 4).map(({ label, href, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={label}
              href={href}
              className={`relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl transition-all active:scale-95 ${
                active
                  ? 'bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 border border-purple-500/30 shadow-[0_0_16px_rgba(139,92,246,0.2)]'
                  : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {label === 'Notifications' && unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#080711]" />
                )}
              </div>
              <span className="text-[10px] font-semibold leading-none">
                {label === 'Notifications' ? 'Alerts' : label}
              </span>
            </Link>
          );
        })}
      </nav>
      )}

      {/* Sign Out Confirmation Modal */}
      {showLogoutConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-logout-confirm-title"
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-sm rounded-3xl border border-[var(--glass-card-border)] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-500/15 border border-red-500/25 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 id="user-logout-confirm-title" className="text-base font-bold text-[var(--foreground)]">
                  Sign Out?
                </h3>
                <p className="text-xs text-[var(--color-muted-val)] mt-0.5">
                  Are you sure you want to log out of DriveFlow?
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-2xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-[var(--foreground)] border border-[var(--color-border-val)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false);
                  handleLogout(false);
                }}
                className="flex-1 py-2.5 px-4 rounded-2xl text-xs font-semibold bg-red-600 hover:bg-red-500 !text-white shadow-lg shadow-red-500/20 transition-all active:scale-95"
              >
                Yes, Sign Out
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
