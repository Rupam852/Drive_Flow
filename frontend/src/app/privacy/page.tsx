'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import CloudLogo from '@/components/CloudLogo';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--color-border-val)] bg-white/70 dark:bg-white/[0.04] text-xs font-semibold hover:opacity-80 transition-opacity"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Login</span>
          </Link>
          <div className="flex items-center gap-2">
            <CloudLogo size={26} />
            <span className="text-sm font-bold tracking-tight">Drive Flow</span>
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--color-border-val)] bg-white/80 dark:bg-[#0d1324] p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="space-y-2 border-b border-[var(--color-border-val)] pb-5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-sky-300 text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Privacy Policy</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Drive Flow Privacy Policy
            </h1>
            <p className="text-xs text-[var(--color-muted-val)]">
              Effective Date: December 22, 2026 &bull; Website: https://driveflow.rupam.space
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">1. Information We Collect</h2>
            <p>
              Drive Flow (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) collects only the minimum information required to provide secure cloud file access and account authentication:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Account &amp; Google Sign-In Information:</strong> When you register or sign in with Google OAuth, we receive your name, email address, and profile picture (if provided) solely to identify your account and manage access permissions.
              </li>
              <li>
                <strong>Cloud Files &amp; Activity Logs:</strong> Files, folders, and metadata uploaded or shared by authorized administrators and users, along with basic security logs (login timestamps and download/upload actions).
              </li>
              <li>
                <strong>Push Notification Tokens:</strong> On mobile devices, Firebase Cloud Messaging (FCM) device tokens are stored only if you enable notifications.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">2. How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>To authenticate your account via email/password or Google Sign-In.</li>
              <li>To display, organize, preview, and download authorized cloud files and folders.</li>
              <li>To power DriveFlow AI assistant queries over accessible documents (without training external models on your private data).</li>
              <li>To send essential account verification, security alerts, and administrative announcements.</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">3. Google User Data &amp; Third-Party Sharing</h2>
            <p>
              Drive Flow does <strong>not</strong> sell, rent, or trade your personal information or Google user data to third parties. Data is shared only with essential infrastructure providers strictly needed to operate the service (such as cloud storage, email delivery, and authentication verification).
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">4. Data Security &amp; Retention</h2>
            <p>
              All traffic is encrypted over HTTPS/TLS, passwords are hashed using bcrypt, and session tokens are signed. Temporary AI chat history stored in cache automatically expires after 24 hours, and users can clear their chat history manually at any time. You may request account or data deletion by contacting us.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">5. Contact Us</h2>
            <p>
              If you have any questions about this Privacy Policy or wish to request data deletion, please contact us at{' '}
              <a href="mailto:rupambairagya07@gmail.com" className="text-blue-600 dark:text-sky-400 font-semibold hover:underline">
                rupambairagya07@gmail.com
              </a>.
            </p>
          </section>

          <div className="pt-4 border-t border-[var(--color-border-val)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-muted-val)]">
            <span>&copy; {new Date().getFullYear()} Drive Flow</span>
            <div className="flex items-center gap-4">
              <Link href="/terms" className="hover:underline font-medium">
                Terms of Service
              </Link>
              <Link href="/login" className="hover:underline font-medium">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
