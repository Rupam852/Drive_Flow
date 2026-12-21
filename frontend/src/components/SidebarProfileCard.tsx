'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

interface SidebarProfileCardProps {
  role: 'user' | 'admin';
  onNavigate?: () => void;
}

interface StoredProfile {
  name?: string;
  email?: string;
  profilePic?: string;
}

export default function SidebarProfileCard({ role, onNavigate }: SidebarProfileCardProps) {
  const [profile, setProfile] = useState<StoredProfile | null>(null);

  useEffect(() => {
    const readProfile = () => {
      try {
        const raw =
          localStorage.getItem(`user_${role}`) ||
          localStorage.getItem('user');
        if (raw) {
          const parsed = JSON.parse(raw);
          setProfile({
            name: parsed?.name || (role === 'admin' ? 'Admin' : 'User'),
            email: parsed?.email || '',
            profilePic: parsed?.profilePic || '',
          });
        }
      } catch {}
    };

    readProfile();
    window.addEventListener('storage', readProfile);
    window.addEventListener('focus', readProfile);
    return () => {
      window.removeEventListener('storage', readProfile);
      window.removeEventListener('focus', readProfile);
    };
  }, [role]);

  if (!profile) return null;

  const displayName = profile.name || (role === 'admin' ? 'Admin' : 'User');
  const initial = displayName.charAt(0).toUpperCase();
  const profileHref = role === 'admin' ? '/admin/profile' : '/user/profile';

  return (
    <Link
      href={profileHref}
      onClick={onNavigate}
      className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-slate-100/75 dark:bg-white/[0.04] hover:bg-slate-200/70 dark:hover:bg-white/[0.08] border border-[var(--color-border-val)] transition-all group cursor-pointer"
    >
      <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-purple-500/20 border-t-purple-500 border-r-indigo-500 animate-[spin_3.5s_linear_infinite] motion-reduce:animate-none"
        />
        {profile.profilePic ? (
          <img
            src={profile.profilePic}
            alt={displayName}
            className="w-8 h-8 rounded-full object-cover relative z-10"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white text-xs font-bold relative z-10">
            {initial}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <p className="text-xs font-bold text-[var(--foreground)] truncate leading-tight">
            {displayName}
          </p>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--color-muted-val)] group-hover:translate-x-0.5 transition-transform shrink-0" />
        </div>
        {profile.email && (
          <p className="text-[10.5px] text-[var(--color-muted-val)] break-all leading-tight mt-0.5">
            {profile.email}
          </p>
        )}
      </div>
    </Link>
  );
}
