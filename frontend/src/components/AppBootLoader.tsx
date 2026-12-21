'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import api from '@/lib/api';
import { isSessionExpired, clearExpiredSession } from '@/hooks/useInactivityTimeout';
import { syncPreferencesFromServer } from '@/lib/userPreferences';

const BOOT_SESSION_KEY = 'driveflow_booted';

export default function AppBootLoader() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [bootProgress, setBootProgress] = useState(12);
  const [bootStatus, setBootStatus] = useState('Initializing workspace...');

  useLayoutEffect(() => {
    try {
      if (sessionStorage.getItem(BOOT_SESSION_KEY) === '1') {
        return;
      }
      sessionStorage.setItem(BOOT_SESSION_KEY, '1');
    } catch {}
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;

    const role = localStorage.getItem('role') as 'user' | 'admin' | null;
    const token = role ? (localStorage.getItem(`token_${role}`) || localStorage.getItem('token')) : null;
    const isLoggedIn = Boolean(role && token && !isSessionExpired(role));

    if (role && token && !isLoggedIn) {
      clearExpiredSession(role);
    }

    const trackedTasks: Array<{ label: string; promise: Promise<unknown> }> = [];

    if (isLoggedIn && role) {
      if (role === 'admin') {
        router.prefetch('/admin/dashboard');
        router.prefetch('/admin/files');
        router.prefetch('/admin/users');
        trackedTasks.push(
          { label: 'Verifying session...', promise: api.get('/auth/session') },
          { label: 'Syncing preferences...', promise: syncPreferencesFromServer('admin') },
          { label: 'Loading admin stats...', promise: api.get('/files/admin-stats') },
          { label: 'Warming file index...', promise: api.get('/files?parentId=ROOT') },
        );
      } else {
        router.prefetch('/user/dashboard');
        router.prefetch('/user/files');
        router.prefetch('/user/settings');
        let activeFolder = 'ROOT';
        try {
          const savedPath = sessionStorage.getItem('driveflow_user_files_path');
          if (savedPath) {
            const parsed = JSON.parse(savedPath);
            if (Array.isArray(parsed) && parsed.length > 0 && parsed[parsed.length - 1]?.id) {
              activeFolder = parsed[parsed.length - 1].id;
            }
          }
        } catch {}

        trackedTasks.push(
          { label: 'Verifying session...', promise: api.get('/auth/session') },
          { label: 'Syncing preferences...', promise: syncPreferencesFromServer('user') },
          { label: 'Loading storage stats...', promise: api.get('/files/stats?parentId=ROOT') },
          { label: 'Preloading your files...', promise: api.get(`/files?parentId=${activeFolder}`) },
          { label: 'Checking notifications...', promise: api.get('/notifications') },
        );
      }
    } else {
      router.prefetch('/login');
      router.prefetch('/register');
      trackedTasks.push({ label: 'Connecting to DriveFlow...', promise: api.get('/auth/ping') });

      const gsiPromise = new Promise<void>((resolve) => {
        try {
          if (document.querySelector('link[href="/api/gsi/client"]')) {
            resolve();
            return;
          }
          const preload = document.createElement('link');
          preload.rel = 'preload';
          preload.as = 'script';
          preload.href = '/api/gsi/client';
          preload.onload = () => resolve();
          preload.onerror = () => resolve();
          document.head.appendChild(preload);
          setTimeout(resolve, 1200);
        } catch {
          resolve();
        }
      });
      trackedTasks.push({ label: 'Preparing sign-in...', promise: gsiPromise });
    }

    const total = trackedTasks.length;
    let completed = 0;
    const startedAt = Date.now();

    const finishBoot = () => {
      if (cancelled) return;
      setBootProgress(100);
      setBootStatus('Ready!');
      setTimeout(() => {
        if (!cancelled) setVisible(false);
      }, 220);
    };

    // Real promise-driven progress tracking
    trackedTasks.forEach((task) => {
      Promise.resolve(task.promise)
        .catch(() => {})
        .finally(() => {
          if (cancelled) return;
          completed += 1;
          const pct = Math.min(98, 15 + Math.round((completed / total) * 83));
          setBootProgress(pct);
          setBootStatus(task.label);
        });
    });

    // Safety cap (max 3.5s) in case backend is waking from cold start
    const safetyTimer = setTimeout(finishBoot, 3500);

    Promise.allSettled(trackedTasks.map((t) => t.promise)).then(() => {
      if (cancelled) return;
      clearTimeout(safetyTimer);
      const elapsed = Date.now() - startedAt;
      const minWait = Math.max(0, 650 - elapsed);
      setTimeout(finishBoot, minWait);
    });

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
    };
  }, [visible, router]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="fixed inset-0 z-[9990] bg-[var(--background)] flex flex-col items-center justify-center overflow-hidden select-none"
        >
          {/* Lightweight Ambient Background Glow */}
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-1/3 right-1/3 w-60 h-60 bg-cyan-500/12 rounded-full blur-3xl pointer-events-none" />

          {/* Center Glass Card Container */}
          <div className="relative z-10 flex flex-col items-center gap-5 p-8 rounded-3xl soft-glass-card border border-[var(--glass-card-border)] shadow-2xl max-w-xs w-full text-center mx-4">
            <div className="relative w-32 h-28 flex items-center justify-center">
              <motion.div
                animate={{ scale: [0.92, 1.12, 0.92], opacity: [0.35, 0.65, 0.35] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-purple-500/35 to-cyan-400/30 blur-xl"
              />

              <motion.svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-purple-400 absolute top-1 right-3"
                animate={{ scale: [0.7, 1.2, 0.7], opacity: [0.4, 1, 0.4], rotate: [0, 20, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                fill="currentColor"
              >
                <path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z" />
              </motion.svg>

              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 2.0, repeat: Infinity, ease: 'easeInOut' }}
                className="relative flex items-center justify-center"
              >
                <svg viewBox="0 0 120 88" className="w-28 h-20 drop-shadow-[0_10px_22px_rgba(139,92,246,0.4)]">
                  <defs>
                    <linearGradient id="bootCloudGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#a855f7" />
                      <stop offset="55%" stopColor="#7c3aed" />
                      <stop offset="100%" stopColor="#38bdf8" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M34 74h56c12.15 0 22-9.85 22-22 0-10.76-7.72-19.72-17.94-21.62C90.64 16.58 78.26 6 63.5 6 46.1 6 32 20.1 32 37.5c0 1.22.07 2.43.21 3.62C20.84 42.6 12 52.32 12 64c0 5.52 4.48 10 10 10h12z"
                    fill="url(#bootCloudGrad)"
                  />
                </svg>

                <motion.svg
                  viewBox="0 0 24 24"
                  className="w-8 h-8 text-white absolute mt-2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2.0, repeat: Infinity, ease: 'linear' }}
                >
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 16h5v5" />
                </motion.svg>
              </motion.div>
            </div>

            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight">DriveFlow</h1>
              <p className="text-xs text-[var(--color-muted-val)] font-medium">{bootStatus}</p>
            </div>

            {/* Real Task-Driven Boot Progress Bar */}
            <div className="w-full space-y-1.5 mt-1">
              <div className="w-full h-1.5 bg-slate-200/80 dark:bg-white/10 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: '12%' }}
                  animate={{ width: `${bootProgress}%` }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="h-full bg-gradient-to-r from-purple-500 via-indigo-500 to-sky-400 rounded-full"
                />
              </div>
              <p className="text-[10px] font-semibold text-[var(--color-muted-val)] tabular-nums">{bootProgress}%</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
