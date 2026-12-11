'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import api from '@/lib/api';
import { isSessionExpired, clearExpiredSession } from '@/hooks/useInactivityTimeout';

export default function Home() {
  const router = useRouter();
  const [isFading, setIsFading] = useState(false);

  useEffect(() => {
    const role = localStorage.getItem('role') as 'user' | 'admin' | null;
    const token = role ? (localStorage.getItem(`token_${role}`) || localStorage.getItem('token')) : null;

    let targetPath = '/login';
    if (role && token) {
      if (isSessionExpired(role)) {
        clearExpiredSession(role);
        targetPath = '/login?expired=true';
      } else {
        const pendingNotif = typeof window !== 'undefined' ? sessionStorage.getItem('pending_notification_url') : null;
        if (pendingNotif) {
          sessionStorage.removeItem('pending_notification_url');
          targetPath = pendingNotif;
        } else {
          targetPath = role === 'admin' ? '/admin/dashboard' : '/user/dashboard';
        }
      }
    }

    // 1. Prefetch destination page in background
    router.prefetch(targetPath);

    // 2. Perform non-blocking background ping (silent warm-up)
    api.get('/auth/ping').catch(() => {});

    // 3. Smooth 2500ms splash display so Cloud Sync animation plays cleanly before transition
    const timer = setTimeout(() => {
      setIsFading(true);
      setTimeout(() => {
        router.replace(targetPath);
      }, 250);
    }, 2500);

    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div className={`min-h-screen w-full bg-[var(--background)] flex flex-col items-center justify-center relative overflow-hidden transition-opacity duration-300 ${isFading ? 'opacity-0' : 'opacity-100'}`}>
      {/* Soft Ambient Background Orbs */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-purple-500/20 rounded-full blur-[110px] pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/3 w-60 h-60 bg-cyan-500/15 rounded-full blur-[90px] pointer-events-none" />

      {/* Center Glass Card Container */}
      <div className="relative z-10 flex flex-col items-center gap-5 p-8 rounded-3xl soft-glass-card border border-white/10 shadow-2xl animate-fade-in max-w-xs w-full text-center">
        {/* Custom Watermark-Free Animated Cloud Sync */}
        <div className="relative w-32 h-28 flex items-center justify-center">
          {/* Pulsing Halo */}
          <motion.div
            animate={{ scale: [0.92, 1.12, 0.92], opacity: [0.35, 0.65, 0.35] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-purple-500/35 to-cyan-400/30 blur-xl"
          />

          {/* Twinkling Sparkle */}
          <motion.svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-purple-400 absolute top-1 right-3"
            animate={{ scale: [0.7, 1.2, 0.7], opacity: [0.4, 1, 0.4], rotate: [0, 20, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            fill="currentColor"
          >
            <path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z" />
          </motion.svg>

          {/* Floating Cloud + Rotating Sync Arrows */}
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative flex items-center justify-center"
          >
            <svg viewBox="0 0 120 88" className="w-28 h-20 drop-shadow-[0_10px_22px_rgba(139,92,246,0.4)]">
              <defs>
                <linearGradient id="driveCloudGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#a855f7" />
                  <stop offset="55%" stopColor="#7c3aed" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
              </defs>
              <path
                d="M34 74h56c12.15 0 22-9.85 22-22 0-10.76-7.72-19.72-17.94-21.62C90.64 16.58 78.26 6 63.5 6 46.1 6 32 20.1 32 37.5c0 1.22.07 2.43.21 3.62C20.84 42.6 12 52.32 12 64c0 5.52 4.48 10 10 10h12z"
                fill="url(#driveCloudGrad)"
              />
            </svg>

            {/* Rotating Sync Arrows Inside Cloud */}
            <motion.svg
              viewBox="0 0 24 24"
              className="w-8 h-8 text-white absolute mt-2"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={{ rotate: 360 }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </motion.svg>
          </motion.div>
        </div>

        {/* Title & Tagline */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">DriveFlow</h1>
          <p className="text-xs text-purple-600 dark:text-purple-300/90 font-medium">Securing Workspace...</p>
        </div>

        {/* Sleek Liquid Progress Bar */}
        <div className="w-40 h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <motion.div
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: 2.3, ease: 'easeInOut' }}
            className="h-full rounded-full bg-gradient-to-r from-purple-500 via-indigo-500 to-cyan-400"
          />
        </div>
      </div>
    </div>
  );
}
