'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { isSessionExpired, clearExpiredSession } from '@/hooks/useInactivityTimeout';

export default function Home() {
  const router = useRouter();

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

    router.replace(targetPath);
  }, [router]);

  return <div className="min-h-screen w-full bg-[var(--background)]" />;
}
