'use client';

import { useEffect } from 'react';
import Link from 'next/link';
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

  return (
    <main className="min-h-screen w-full bg-[var(--background)]">
      <div className="sr-only">
        <h1>Drive Flow</h1>
        <p>
          Drive Flow is a secure cloud workspace and file management platform that lets authorized users organize folders, preview and download documents, receive announcements, and use the built-in DriveFlow AI assistant for study and document Q&amp;A.
        </p>
        <Link href="/login">Sign In</Link>
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Service</Link>
      </div>
    </main>
  );
}
