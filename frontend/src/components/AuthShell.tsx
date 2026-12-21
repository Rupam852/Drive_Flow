'use client';

import React from 'react';
import { motion } from 'framer-motion';
import CloudLogo from '@/components/CloudLogo';
import ThemeToggle from '@/components/ThemeToggle';

interface AuthShellProps {
  children: React.ReactNode;
}

/**
 * Clean, minimal SaaS authentication wrapper shared across Login, Register/OTP,
 * Forgot Password, and Reset Password pages.
 */
export default function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-[var(--background)] relative overflow-hidden">
      {/* Subtle SaaS radial accent */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-40"
        style={{
          background:
            'radial-gradient(600px circle at 20% 15%, rgba(139, 92, 246, 0.12), transparent 60%), radial-gradient(500px circle at 85% 85%, rgba(56, 189, 248, 0.10), transparent 60%)',
        }}
      />

      {/* Minimal Top Bar: Brand + Theme Toggle */}
      <header className="relative z-20 w-full max-w-5xl mx-auto px-5 pt-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <CloudLogo size={32} />
          <span className="font-bold text-base tracking-tight text-[var(--foreground)]">DriveFlow</span>
        </div>
        <ThemeToggle />
      </header>

      {/* Centered Card Container */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="glass-card w-full max-w-[410px] p-6 sm:p-8 rounded-3xl border border-[var(--glass-card-border)] shadow-xl"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
