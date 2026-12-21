'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  HardDrive,
  File,
  Folder,
  AlertCircle,
  TrendingUp,
  ArrowUpRight,
  FolderOpen,
  Sparkles,
  Clock,
  Settings,
  Bell,
  User as UserIcon,
  FileText,
  Image as ImageIcon,
  Film,
  Download,
  Eye,
  Trash2,
} from 'lucide-react';
import api from '@/lib/api';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
}

interface ActivityItem {
  _id: string;
  action: string;
  details: string;
  timestamp: string;
}

// Tab-level in-memory cache: persists across Next.js route/tab switches, resets on full page refresh
let dashboardMemoryCache: {
  userId: string;
  stats: any;
  quickItems: DriveItem[];
  recentLogs: ActivityItem[];
  userName: string;
} | null = null;

function getCachedUserDashboard() {
  if (typeof window === 'undefined' || !dashboardMemoryCache) return null;
  try {
    const raw = localStorage.getItem('user');
    if (raw) {
      const parsed = JSON.parse(raw);
      const uid = parsed?._id || parsed?.id || parsed?.email || '';
      if (dashboardMemoryCache.userId === uid) return dashboardMemoryCache;
    }
  } catch {}
  return null;
}

const fmt = (bytes?: string) => {
  if (!bytes || bytes === '0' || isNaN(parseInt(bytes, 10))) return '0 B';
  const b = parseInt(bytes, 10);
  if (b <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  if (i < 0) return '0 B';
  return `${parseFloat((b / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
};

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const getItemIcon = (mimeType: string) => {
  const m = (mimeType || '').toLowerCase();
  if (m === 'application/vnd.google-apps.folder') {
    return <Folder className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (m.startsWith('image/')) {
    return <ImageIcon className="w-4 h-4 text-sky-400 shrink-0" />;
  }
  if (m.startsWith('video/')) {
    return <Film className="w-4 h-4 text-purple-400 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-indigo-400 shrink-0" />;
};

export default function UserDashboard() {
  const initialCache = typeof window !== 'undefined' ? getCachedUserDashboard() : null;
  const [stats, setStats] = useState<any>(() => initialCache?.stats ?? null);
  const [quickItems, setQuickItems] = useState<DriveItem[]>(() => initialCache?.quickItems ?? []);
  const [recentLogs, setRecentLogs] = useState<ActivityItem[]>(() => initialCache?.recentLogs ?? []);
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [userName, setUserName] = useState<string>(() => initialCache?.userName ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<boolean>(() => !initialCache);
  const [mounted, setMounted] = useState<boolean>(() => !!initialCache);
  const [skipEntranceAnim] = useState<boolean>(() => !!initialCache);
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const load = useCallback(async (isManualRefresh = false) => {
    try {
      const role = localStorage.getItem('role');
      if (role !== 'user') {
        dashboardMemoryCache = null;
        router.replace('/login');
        return;
      }

      let currentUserId = '';
      let currentFirstName = '';
      try {
        const storedUser = localStorage.getItem('user');
        if (storedUser) {
          const parsed = JSON.parse(storedUser);
          currentUserId = parsed?._id || parsed?.id || parsed?.email || '';
          if (parsed?.name) currentFirstName = parsed.name.split(' ')[0];
          if (currentFirstName) setUserName(currentFirstName);
        }
      } catch {}

      setMounted(true);

      // Serve instantly from tab memory cache on route/tab switches unless manual refresh or user changed
      if (!isManualRefresh && dashboardMemoryCache && dashboardMemoryCache.userId === currentUserId) {
        setStats(dashboardMemoryCache.stats);
        setQuickItems(dashboardMemoryCache.quickItems);
        setRecentLogs(dashboardMemoryCache.recentLogs);
        if (dashboardMemoryCache.userName) setUserName(dashboardMemoryCache.userName);
        setError('');
        setLoading(false);
        return;
      }

      const [statsRes, filesRes, logsRes] = await Promise.all([
        api.get('/files/stats').catch((e) => {
          console.error('Stats fetch failed:', e);
          return { data: null, error: e };
        }),
        api.get('/files?parentId=ROOT').catch(() => ({ data: [] })),
        api.get('/files/user-logs').catch(() => ({ data: [] })),
      ]);

      if (!statsRes.data && (statsRes as any).error) {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          setError(`Connection Error: ${api.defaults.baseURL}`);
        }
      }

      const nextStats = statsRes.data ?? dashboardMemoryCache?.stats ?? null;
      const nextQuick = Array.isArray(filesRes.data) ? filesRes.data.slice(0, 5) : (dashboardMemoryCache?.quickItems ?? []);
      const nextLogs = Array.isArray(logsRes.data) ? logsRes.data : (dashboardMemoryCache?.recentLogs ?? []);

      if (statsRes.data) {
        setStats(statsRes.data);
        setError('');
      }
      if (Array.isArray(filesRes.data)) {
        setQuickItems(nextQuick);
      }
      if (Array.isArray(logsRes.data)) {
        setRecentLogs(nextLogs);
      }

      if (statsRes.data) {
        dashboardMemoryCache = {
          userId: currentUserId,
          stats: nextStats,
          quickItems: nextQuick,
          recentLogs: nextLogs,
          userName: currentFirstName,
        };
      }
    } catch (e: any) {
      console.error(e);
      if (typeof navigator === 'undefined' || navigator.onLine) {
        setError('System Error: ' + (e.message || 'Unknown failure'));
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handleReconnect = () => {
      setError('');
      load(true);
    };
    window.addEventListener('app:network-reconnected', handleReconnect);
    window.addEventListener('online', handleReconnect);
    return () => {
      window.removeEventListener('app:network-reconnected', handleReconnect);
      window.removeEventListener('online', handleReconnect);
    };
  }, [load]);

  useEffect(() => {
    if (!showAllLogs) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAllLogs(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAllLogs]);

  const { rawPct, usedPct } = useMemo(() => {
    let raw = 0;
    if (stats?.used && stats?.limit) {
      const used = parseInt(stats.used, 10);
      const limit = parseInt(stats.limit, 10);
      if (!isNaN(used) && !isNaN(limit) && limit > 0) {
        raw = (used / limit) * 100;
      }
    }
    let formatted = '0';
    if (raw > 0) {
      if (raw < 0.01) formatted = '<0.01';
      else if (raw < 0.1) formatted = raw.toFixed(2);
      else formatted = raw.toFixed(1);
    }
    return { rawPct: raw, usedPct: formatted };
  }, [stats]);

  const sortedTypes = useMemo(() => {
    if (!stats?.types) return [];
    const formatMimeType = (mime: string) => {
      if (!mime) return null;
      const m = mime.toLowerCase();
      if (m.includes('document') || m.includes('word') || m.includes('text') || m.includes('plain')) return 'DOCUMENT';
      if (m.includes('spreadsheet') || m.includes('excel')) return 'SPREADSHEET';
      if (m.includes('presentation') || m.includes('powerpoint')) return 'PRESENTATION';
      if (m.includes('pdf')) return 'PDF';
      if (m.includes('image')) return 'IMAGE';
      if (m.includes('video')) return 'VIDEO';
      if (m.includes('zip') || m.includes('rar') || m.includes('tar') || m.includes('compressed')) return 'ARCHIVE';
      return 'OTHER';
    };

    const grouped = stats.types.reduce((acc: Record<string, number>, curr: any) => {
      const label = formatMimeType(curr._id);
      if (!label) return acc;
      acc[label] = (acc[label] || 0) + curr.count;
      return acc;
    }, {});

    return Object.entries(grouped)
      .map(([label, count]) => ({ label, count: count as number }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [stats]);

  const totalDisplayedTypes = useMemo(
    () => sortedTypes.reduce((sum, t) => sum + t.count, 0),
    [sortedTypes]
  );

  const motionProps = (delay = 0) =>
    prefersReducedMotion || skipEntranceAnim
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  const handleClearUserLogs = async () => {
    if (clearingLogs) return;
    setClearingLogs(true);
    try {
      await api.delete('/files/user-logs');
      setRecentLogs([]);
      if (dashboardMemoryCache) {
        dashboardMemoryCache.recentLogs = [];
      }
      setShowAllLogs(false);
    } catch (err) {
      console.error('Failed to clear user logs:', err);
    } finally {
      setClearingLogs(false);
    }
  };

  if (!mounted || loading) {
    return (
      <div className="space-y-6 pb-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="glass-card p-6 sm:p-7 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2.5">
            <div className="h-4 w-28 rounded-full glass-shimmer" />
            <div className="h-8 w-56 rounded-xl glass-shimmer" />
            <div className="h-4 w-44 rounded-lg glass-shimmer" />
          </div>
          <div className="h-11 w-36 rounded-2xl glass-shimmer" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="glass-card p-5 rounded-2xl h-28 flex items-center justify-between">
              <div className="space-y-3">
                <div className="h-3.5 w-24 rounded-md glass-shimmer" />
                <div className="h-8 w-20 rounded-lg glass-shimmer" />
              </div>
              <div className="w-12 h-12 rounded-2xl glass-shimmer" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 glass-card p-6 rounded-3xl h-64 glass-shimmer" />
          <div className="lg:col-span-2 glass-card p-6 rounded-3xl h-64 glass-shimmer" />
        </div>
      </div>
    );
  }

  const kpiCards = [
    {
      icon: HardDrive,
      label: 'Storage Used',
      value: fmt(stats?.used),
      sub: `${usedPct}% of ${fmt(stats?.limit)}`,
      accent: 'from-purple-500/25 to-indigo-500/20 text-purple-400 border-purple-500/25',
      href: '/user/files',
    },
    {
      icon: File,
      label: 'Total Files',
      value: stats?.totalFiles ?? 0,
      sub: sortedTypes[0] ? `Top: ${sortedTypes[0].label}` : 'Ready to browse',
      accent: 'from-blue-500/25 to-cyan-500/20 text-blue-400 border-blue-500/25',
      href: '/user/files',
    },
    {
      icon: Folder,
      label: 'Total Folders',
      value: stats?.totalFolders ?? 0,
      sub: 'Organized collections',
      accent: 'from-emerald-500/25 to-teal-500/20 text-emerald-400 border-emerald-500/25',
      href: '/user/files',
    },
  ];

  const colorsMap: Record<string, string> = {
    PDF: 'bg-blue-500',
    DOCUMENT: 'bg-emerald-500',
    SPREADSHEET: 'bg-teal-500',
    PRESENTATION: 'bg-amber-500',
    IMAGE: 'bg-pink-500',
    VIDEO: 'bg-purple-500',
    ARCHIVE: 'bg-indigo-500',
    OTHER: 'bg-slate-500',
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Hero Welcome Bento */}
      <motion.section
        {...motionProps(0)}
        className="glass-card liquid-spotlight relative overflow-hidden rounded-3xl p-5 sm:p-7 border border-[var(--glass-card-border)]"
      >
        <div className="pointer-events-none absolute -top-20 -right-16 w-60 h-60 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-16 w-52 h-52 rounded-full bg-teal-500/10 blur-3xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <hgroup className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-[11px] font-semibold tracking-wide">
              <Sparkles className="w-3 h-3" />
              <span>DriveFlow Workspace</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
              {getGreeting()}{userName ? `, ${userName}` : ''}
            </h2>
            <p className="text-sm text-[var(--color-muted-val)]">
              Your cloud files, folders, and activity at a glance.
            </p>
          </hgroup>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/user/files"
              className="inline-flex items-center gap-2 px-5 h-11 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 !text-white text-sm font-semibold shadow-lg shadow-sky-500/20 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Browse Files</span>
              <ArrowUpRight className="w-4 h-4 opacity-80" />
            </Link>
          </div>
        </div>
      </motion.section>

      {error && (
        <motion.div
          {...motionProps(0.05)}
          role="alert"
          className="bg-red-500/10 border border-red-500/25 text-red-300 p-4 rounded-2xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span className="text-sm truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => load(true)}
            className="text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 transition-colors shrink-0"
          >
            Retry
          </button>
        </motion.div>
      )}

      {/* 3-Column KPI Bento Grid */}
      <section aria-label="Storage summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {kpiCards.map((c, i) => {
          const Icon = c.icon;
          return (
            <motion.div key={c.label} {...motionProps(0.06 + i * 0.05)}>
              <Link
                href={c.href}
                className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-purple-500 group"
              >
                <article className="glass-card liquid-spotlight p-5 rounded-2xl h-full border border-[var(--glass-card-border)] transition-transform duration-200 ease-out group-hover:-translate-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-val)] mb-1.5">
                        {c.label}
                      </p>
                      <p className="text-3xl font-bold text-[var(--foreground)] tabular-nums tracking-tight">
                        {c.value}
                      </p>
                      <p className="text-xs text-[var(--color-muted-val)] mt-1.5 truncate">
                        {c.sub}
                      </p>
                    </div>
                    <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br border flex items-center justify-center shrink-0 ${c.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                </article>
              </Link>
            </motion.div>
          );
        })}
      </section>

      {/* Main 2-Column Bento: Storage Allocation + Quick Access */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Storage Allocation */}
        <motion.article
          {...motionProps(0.2)}
          className="lg:col-span-3 glass-card p-5 sm:p-6 rounded-3xl border border-[var(--glass-card-border)] flex flex-col justify-between"
        >
          <header className="flex items-center justify-between gap-2 mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/20 flex items-center justify-center">
                <TrendingUp className="w-4 h-4 text-purple-400" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--foreground)]">Storage Allocation</h3>
                <p className="text-xs text-[var(--color-muted-val)]">Breakdown by file category</p>
              </div>
            </div>
            <span className="text-[11px] sm:text-xs font-semibold px-3 py-1.5 rounded-full bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--color-muted-val)] tabular-nums whitespace-nowrap shrink-0">
              {fmt(stats?.used)} / {fmt(stats?.limit)}
            </span>
          </header>

          <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
            <div className="relative w-36 h-36 sm:w-40 sm:h-40 shrink-0" aria-label={`Storage ${usedPct} percent used`}>
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r="66"
                  stroke="currentColor"
                  strokeWidth="12"
                  fill="transparent"
                  className="text-white/10"
                />
                <motion.circle
                  cx="80"
                  cy="80"
                  r="66"
                  stroke="url(#storageRingGrad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  fill="transparent"
                  strokeDasharray={414.69}
                  initial={prefersReducedMotion ? false : { strokeDashoffset: 414.69 }}
                  animate={{ strokeDashoffset: 414.69 - (414.69 * Math.min(rawPct, 100)) / 100 }}
                  transition={prefersReducedMotion ? { duration: 0 } : { duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
                />
                <defs>
                  <linearGradient id="storageRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#a855f7" />
                    <stop offset="100%" stopColor="#6366f1" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-[var(--foreground)] tabular-nums">{usedPct}%</span>
                <span className="text-[10px] text-[var(--color-muted-val)] uppercase tracking-widest font-semibold">Used</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3.5">
              {sortedTypes.length === 0 ? (
                <p className="text-sm text-[var(--color-muted-val)] text-center sm:text-left py-4">
                  No files categorized yet.
                </p>
              ) : (
                sortedTypes.map((t, i) => {
                  const pct = ((t.count / Math.max(1, totalDisplayedTypes)) * 100).toFixed(1);
                  const color = colorsMap[t.label] || 'bg-slate-500';
                  return (
                    <div key={t.label} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-[var(--color-muted-val)]">{t.label}</span>
                        <span className="text-[var(--foreground)] tabular-nums">
                          {t.count} <span className="text-[var(--color-muted-val)] font-normal">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                        <motion.div
                          initial={prefersReducedMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: parseFloat(pct) / 100 }}
                          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.7, delay: 0.25 + i * 0.08, ease: 'easeOut' }}
                          style={{ transformOrigin: 'left center' }}
                          className={`h-full w-full rounded-full ${color}`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </motion.article>

        {/* Quick Access Root Items */}
        <motion.article
          {...motionProps(0.26)}
          className="lg:col-span-2 glass-card p-5 sm:p-6 rounded-3xl border border-[var(--glass-card-border)] flex flex-col"
        >
          <header className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--foreground)]">Quick Access</h3>
              <p className="text-xs text-[var(--color-muted-val)]">Top folders &amp; files</p>
            </div>
            <Link
              href="/user/files"
              className="text-xs font-semibold text-purple-400 hover:text-purple-300 inline-flex items-center gap-1"
            >
              <span>View all</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </header>

          {quickItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-[var(--color-muted-val)]">
              <FolderOpen className="w-8 h-8 opacity-50 mb-2" />
              <p className="text-sm">Your root workspace is empty.</p>
            </div>
          ) : (
            <ul className="space-y-2 flex-1">
              {quickItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href="/user/files"
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-white/5 border border-transparent hover:border-[var(--color-border-val)] transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white/5 border border-[var(--color-border-val)] flex items-center justify-center shrink-0">
                        {getItemIcon(item.mimeType)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--foreground)] truncate group-hover:text-purple-400 transition-colors">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-[var(--color-muted-val)] tabular-nums">
                          {item.mimeType === 'application/vnd.google-apps.folder' ? 'Folder' : fmt(item.size)}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[var(--color-muted-val)] opacity-60 group-hover:opacity-100 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </motion.article>
      </div>

      {/* Bottom Bento: Recent Activity + Quick Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 lazy-section">
        <motion.article
          {...motionProps(0.32)}
          className="lg:col-span-3 glass-card p-5 sm:p-6 rounded-3xl border border-[var(--glass-card-border)]"
        >
          <header className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center">
                <Clock className="w-4 h-4 text-indigo-400" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--foreground)]">Recent Activity</h3>
                <p className="text-xs text-[var(--color-muted-val)]">Your latest file actions (24h)</p>
              </div>
            </div>
            {recentLogs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllLogs(true)}
                className="text-xs font-semibold text-purple-400 hover:text-purple-300 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/5 transition-colors focus-visible:outline-2 focus-visible:outline-purple-500 shrink-0"
              >
                <span>View all ({recentLogs.length})</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </header>

          {recentLogs.length === 0 ? (
            <p className="text-sm text-[var(--color-muted-val)] py-6 text-center">
              No recent activity recorded in the last 24 hours.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-border-val)]">
              {recentLogs.slice(0, 4).map((log) => (
                <li key={log._id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                      {log.action === 'download' ? (
                        <Download className="w-3.5 h-3.5 text-blue-400" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 text-purple-400" />
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--foreground)] truncate">{log.details}</p>
                  </div>
                  <span className="text-[11px] text-[var(--color-muted-val)] whitespace-nowrap shrink-0 tabular-nums">
                    {timeAgo(log.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </motion.article>

        <motion.section
          {...motionProps(0.36)}
          aria-label="Quick shortcuts"
          className="lg:col-span-2 grid grid-cols-2 gap-3"
        >
          {[
            { href: '/user/files', label: 'All Files', desc: 'Browse & preview', icon: FolderOpen, color: 'text-purple-400 bg-purple-500/10' },
            { href: '/user/notifications', label: 'Alerts', desc: 'Announcements', icon: Bell, color: 'text-sky-400 bg-sky-500/10' },
            { href: '/user/settings', label: 'Settings', desc: 'Theme & dock', icon: Settings, color: 'text-emerald-400 bg-emerald-500/10' },
            { href: '/user/profile', label: 'Profile', desc: 'Account info', icon: UserIcon, color: 'text-pink-400 bg-pink-500/10' },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.href}
                href={s.href}
                className="glass-card p-4 rounded-2xl border border-[var(--glass-card-border)] flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform duration-150 ease-out group focus-visible:outline-2 focus-visible:outline-purple-500"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${s.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--foreground)] group-hover:text-purple-400 transition-colors">
                    {s.label}
                  </p>
                  <p className="text-[11px] text-[var(--color-muted-val)]">{s.desc}</p>
                </div>
              </Link>
            );
          })}
        </motion.section>
      </div>

      {/* View All Activity Logs Modal (Last 24h) */}
      {showAllLogs && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="all-logs-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setShowAllLogs(false)}
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-lg max-h-[80vh] rounded-3xl border border-[var(--glass-card-border)] flex flex-col overflow-hidden shadow-2xl"
          >
            <header className="p-5 border-b border-[var(--color-border-val)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center">
                  <Clock className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <h3 id="all-logs-title" className="text-base font-semibold text-[var(--foreground)]">
                    Activity Logs
                  </h3>
                  <p className="text-xs text-[var(--color-muted-val)]">Last 24 hours ({recentLogs.length} entries)</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {recentLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearUserLogs}
                    disabled={clearingLogs}
                    aria-label="Clean all activity logs"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/25 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{clearingLogs ? 'Cleaning...' : 'Clean All'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAllLogs(false)}
                  aria-label="Close activity logs"
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-[var(--foreground)] border border-[var(--color-border-val)]"
                >
                  Close
                </button>
              </div>
            </header>

            <div className="p-5 overflow-y-auto flex-1">
              <ul className="divide-y divide-[var(--color-border-val)]">
                {recentLogs.map((log) => (
                  <li key={log._id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                        {log.action === 'download' ? (
                          <Download className="w-3.5 h-3.5 text-blue-400" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 text-purple-400" />
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-[var(--foreground)] break-words">{log.details}</p>
                    </div>
                    <span className="text-[11px] text-[var(--color-muted-val)] whitespace-nowrap shrink-0 tabular-nums">
                      {timeAgo(log.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
