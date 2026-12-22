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
    <main className="min-h-screen w-full bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center p-6">
      <div className="max-w-lg w-full text-center space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">Drive Flow</h1>
        <p className="text-sm text-[var(--color-muted-val)] leading-relaxed">
          Drive Flow is a secure cloud workspace and file management platform that lets authorized users organize folders, preview and download documents, receive announcements, and use the built-in DriveFlow AI assistant for study and document Q&amp;A.
        </p>
        <div className="flex items-center justify-center gap-4 text-xs text-[var(--color-muted-val)] pt-2">
          <Link href="/login" className="text-[var(--color-primary)] font-semibold hover:underline">
            Sign In
          </Link>
          <span>&bull;</span>
          <Link href="/privacy" className="hover:underline">
            Privacy Policy
          </Link>
          <span>&bull;</span>
          <Link href="/terms" className="hover:underline">
            Terms of Service
          </Link>
        </div>
      </div>
    </main>
  );
}
