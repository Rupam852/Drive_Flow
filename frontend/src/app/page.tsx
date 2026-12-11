'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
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

    // 3. Smooth 2500ms splash display so Lottie animation plays cleanly before transition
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
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-cyan-500/15 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/3 w-60 h-60 bg-blue-600/15 rounded-full blur-[90px] pointer-events-none" />

      {/* Center Glass Card Container */}
      <div className="relative z-10 flex flex-col items-center gap-4 p-8 rounded-3xl soft-glass-card border border-white/10 dark:border-white/10 shadow-2xl animate-fade-in max-w-xs w-full text-center">
        {/* Lottie Animation */}
        <div className="w-32 h-32 flex items-center justify-center">
          <DotLottieReact src="/splash.lottie" loop autoplay className="w-full h-full" />
        </div>

        {/* Title & Tagline */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">DriveFlow</h1>
          <p className="text-xs text-cyan-600 dark:text-cyan-300/80 font-medium">Securing Workspace...</p>
        </div>
      </div>
    </div>
  );
}
