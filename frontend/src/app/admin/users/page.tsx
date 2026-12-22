'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Mail,
  Trash2,
  Search,
  RefreshCw,
  Users,
  X,
  MoreVertical,
  Ban,
  Sparkles,
} from 'lucide-react';
import api from '@/lib/api';
import ResponsiveActionMenu from '@/components/ResponsiveActionMenu';

interface User {
  _id: string;
  name: string;
  email: string;
  role: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  aiChatBlocked?: boolean;
  profilePic?: string;
  createdAt: string;
}

// Tab-level in-memory cache: persists across Next.js route/tab switches, resets on full page refresh
let adminUsersMemoryCache: User[] | null = null;

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { color: string; icon: any; label: string }> = {
    approved: {
      color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      icon: CheckCircle2,
      label: 'Approved',
    },
    rejected: {
      color: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
      icon: XCircle,
      label: 'Rejected',
    },
    suspended: {
      color: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
      icon: Ban,
      label: 'Suspended',
    },
    pending: {
      color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      icon: Clock,
      label: 'Pending',
    },
  };
  const { color, icon: Icon, label } = map[status] || map.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${color}`}>
      <Icon className="w-3.5 h-3.5" />
      {label}
    </span>
  );
};

const getAvatarGradient = (name: string = '') => {
  const gradients = [
    'from-violet-500 to-purple-600',
    'from-blue-500 to-indigo-600',
    'from-emerald-500 to-teal-600',
    'from-amber-500 to-orange-600',
    'from-rose-500 to-pink-600',
    'from-cyan-500 to-blue-600',
  ];
  const charCode = (name.charCodeAt(0) || 0) % gradients.length;
  return gradients[charCode];
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>(() => adminUsersMemoryCache || []);
  const [loading, setLoading] = useState(() => !adminUsersMemoryCache);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'suspended' | 'rejected'>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ user: User; action: 'approve' | 'suspend' | 'delete' } | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<{ user: User; top: number; right: number; openUp: boolean } | null>(null);

  const fetchUsers = async (force = false) => {
    if (!force && adminUsersMemoryCache) {
      setUsers(adminUsersMemoryCache);
      setLoading(false);
      return;
    }
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await api.get('/users');
      const list = Array.isArray(res.data) ? res.data.filter((u: User) => u.role !== 'admin') : [];
      adminUsersMemoryCache = list;
      setUsers(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchUsers(false);
  }, []);

  const updateStatus = async (id: string, action: 'approve' | 'reject' | 'pending' | 'suspend') => {
    setActionLoading(id + action);
    try {
      await api.put(`/users/${id}/${action}`);
      const nextStatus: User['status'] =
        action === 'approve'
          ? 'approved'
          : action === 'reject'
            ? 'rejected'
            : action === 'suspend'
              ? 'suspended'
              : 'pending';
      setUsers((prev) => {
        const next = prev.map((u) => (u._id === id ? { ...u, status: nextStatus } : u));
        adminUsersMemoryCache = next;
        return next;
      });
    } catch (e) {
      console.error(e);
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal || actionLoading) return;
    const { user, action } = confirmModal;
    const id = user._id;
    setActionLoading(id + action);
    try {
      if (action === 'delete') {
        await api.delete(`/users/${id}`);
        setUsers((prev) => {
          const next = prev.filter((u) => u._id !== id);
          adminUsersMemoryCache = next;
          return next;
        });
      } else {
        await api.put(`/users/${id}/${action}`);
        const nextStatus: User['status'] = action === 'approve' ? 'approved' : 'suspended';
        setUsers((prev) => {
          const next = prev.map((u) => (u._id === id ? { ...u, status: nextStatus } : u));
          adminUsersMemoryCache = next;
          return next;
        });
      }
      setConfirmModal(null);
    } catch (e) {
      console.error(e);
    } finally {
      setActionLoading(null);
    }
  };

  const counts = useMemo(() => {
    return {
      all: users.length,
      pending: users.filter((u) => u.status === 'pending').length,
      approved: users.filter((u) => u.status === 'approved').length,
      suspended: users.filter((u) => u.status === 'suspended').length,
      rejected: users.filter((u) => u.status === 'rejected').length,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [users, search, statusFilter]);

  return (
    <div className="space-y-5 pb-10">
      {/* Bento Header */}
      <section className="glass-card rounded-3xl p-5 sm:p-6 border border-[var(--glass-card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--foreground)] tracking-tight flex items-center gap-2.5">
              <Users className="w-6 h-6 text-purple-500" />
              <span>User Management</span>
            </h2>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-300 tabular-nums">
              {users.length} {users.length === 1 ? 'user' : 'users'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--color-muted-val)]">
            Approve, manage, and review registered DriveFlow members.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchUsers(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--foreground)] hover:bg-slate-200/80 dark:hover:bg-white/10 transition-colors text-xs font-semibold self-start sm:self-auto cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 text-purple-500 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </section>

      {/* Search + Segmented Status Filter */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-muted-val)] pointer-events-none" />
          <input
            type="text"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 bg-[var(--input-bg)] border border-[var(--input-border)] rounded-2xl text-sm text-[var(--input-text)] placeholder-[var(--input-placeholder)] focus:outline-none focus:ring-2 focus:ring-purple-500/40 transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-[var(--color-border-val)]">
          {([
            { id: 'all', label: 'All' },
            { id: 'pending', label: 'Pending' },
            { id: 'approved', label: 'Approved' },
            { id: 'suspended', label: 'Suspended' },
            { id: 'rejected', label: 'Rejected' },
          ] as const).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                  active
                    ? 'bg-purple-600 !text-white shadow-sm shadow-purple-500/20'
                    : 'text-[var(--color-muted-val)] hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-[var(--foreground)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-white/10 text-[var(--color-muted-val)]'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Users Table */}
      <div className="glass-card rounded-3xl border border-[var(--glass-card-border)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left table-fixed sm:table-auto">
            <thead>
              <tr className="border-b border-[var(--color-border-val)] text-[var(--color-muted-val)] text-[11px] uppercase tracking-wider">
                <th className="px-3.5 sm:px-6 py-3.5 font-semibold">User</th>
                <th className="px-4 py-3.5 font-semibold hidden sm:table-cell">Email</th>
                <th className="px-2 sm:px-4 py-3.5 font-semibold w-[104px] sm:w-auto">Status</th>
                <th className="px-4 py-3.5 font-semibold hidden md:table-cell">Joined</th>
                <th className="px-2.5 sm:px-6 py-3.5 font-semibold text-right w-[58px] sm:w-auto">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="border-b border-[var(--color-border-val)] last:border-b-0">
                    <td className="px-3.5 sm:px-6 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full glass-shimmer shrink-0" />
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="h-3.5 w-28 max-w-full rounded glass-shimmer" />
                          <div className="h-2.5 w-36 max-w-full rounded glass-shimmer sm:hidden" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 hidden sm:table-cell">
                      <div className="h-3.5 w-44 rounded glass-shimmer" />
                    </td>
                    <td className="px-2 sm:px-4 py-3.5">
                      <div className="h-6 w-20 rounded-full glass-shimmer" />
                    </td>
                    <td className="px-4 py-3.5 hidden md:table-cell">
                      <div className="h-3 w-20 rounded glass-shimmer" />
                    </td>
                    <td className="px-2.5 sm:px-6 py-3.5">
                      <div className="h-7 w-7 rounded-xl glass-shimmer ml-auto" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-16 text-center text-sm text-[var(--color-muted-val)]">
                    No matching users found
                  </td>
                </tr>
              ) : (
                filtered.map((user) => (
                  <tr
                    key={user._id}
                    className="border-b border-[var(--color-border-val)] last:border-b-0 hover:bg-slate-100/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="px-3.5 sm:px-6 py-3.5 min-w-0">
                      <div className="flex items-center gap-3 min-w-0">
                        {user.profilePic ? (
                          <img
                            src={user.profilePic}
                            alt={user.name}
                            className="w-9 h-9 shrink-0 rounded-full object-cover border border-[var(--color-border-val)]"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div
                            className={`w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr ${getAvatarGradient(user.name)} flex items-center justify-center border border-white/20 shadow-sm text-white text-sm font-bold select-none`}
                          >
                            {user.name ? user.name[0].toUpperCase() : 'U'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-semibold text-[var(--foreground)] truncate">
                              {user.name}
                            </p>
                            {user.aiChatBlocked && (
                              <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/25 shrink-0">
                                AI Blocked
                              </span>
                            )}
                          </div>
                          <p className="sm:hidden text-xs text-[var(--color-muted-val)] truncate">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 hidden sm:table-cell">
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--color-muted-val)]">
                        <Mail className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span>{user.email}</span>
                      </div>
                    </td>
                    <td className="px-2 sm:px-4 py-3.5">
                      <StatusBadge status={user.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs sm:text-sm text-[var(--color-muted-val)] hidden md:table-cell tabular-nums">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-2.5 sm:px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const openUp = window.innerHeight - rect.bottom < 240;
                          setOpenActionMenu((prev) =>
                            prev?.user._id === user._id
                              ? null
                              : {
                                  user,
                                  top: openUp ? rect.top - 6 : rect.bottom + 6,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                  openUp,
                                }
                          );
                        }}
                        aria-label={`Actions for ${user.name}`}
                        aria-expanded={openActionMenu?.user._id === user._id}
                        className={`p-2 rounded-xl transition-colors inline-flex items-center justify-center cursor-pointer ${
                          openActionMenu?.user._id === user._id
                            ? 'bg-purple-500/20 text-purple-500'
                            : 'hover:bg-slate-200/80 dark:hover:bg-white/10 text-[var(--color-muted-val)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating 3-Dot Action Menu (Desktop Popover + Mobile Bottom Sheet) */}
      <ResponsiveActionMenu
        open={!!openActionMenu}
        onClose={() => setOpenActionMenu(null)}
        title={openActionMenu?.user.name || ''}
        subtitle={openActionMenu?.user.email}
        icon={
          openActionMenu ? (
            <span className="text-sm font-bold text-purple-400">
              {(openActionMenu.user.name?.[0] || 'U').toUpperCase()}
            </span>
          ) : undefined
        }
        anchor={openActionMenu}
      >
        {openActionMenu && (
          <>
            {openActionMenu.user.status !== 'approved' && (
              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.user;
                  setOpenActionMenu(null);
                  setConfirmModal({ user: target, action: 'approve' });
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-xl transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-[18px] h-[18px] shrink-0" />
                <span>Approve</span>
              </button>
            )}

            {openActionMenu.user.status !== 'suspended' && (
              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.user;
                  setOpenActionMenu(null);
                  setConfirmModal({ user: target, action: 'suspend' });
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 rounded-xl transition-colors cursor-pointer"
              >
                <Ban className="w-[18px] h-[18px] shrink-0" />
                <span>Suspend</span>
              </button>
            )}

            {openActionMenu.user.status !== 'rejected' && (
              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.user;
                  setOpenActionMenu(null);
                  updateStatus(target._id, 'reject');
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
              >
                <XCircle className="w-[18px] h-[18px] text-rose-500 shrink-0" />
                <span>Reject</span>
              </button>
            )}

            {openActionMenu.user.status !== 'pending' && (
              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.user;
                  setOpenActionMenu(null);
                  updateStatus(target._id, 'pending');
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
              >
                <Clock className="w-[18px] h-[18px] text-amber-500 shrink-0" />
                <span>Set Pending</span>
              </button>
            )}

            <div className="my-1 border-t border-[var(--color-border-val)]" />

            <button
              type="button"
              onClick={async () => {
                const target = openActionMenu.user;
                setOpenActionMenu(null);
                try {
                  await api.put(`/users/${target._id}/ai-block`, {
                    blocked: !target.aiChatBlocked,
                  });
                  setUsers((prev) =>
                    prev.map((u) =>
                      u._id === target._id ? { ...u, aiChatBlocked: !target.aiChatBlocked } : u
                    )
                  );
                  if (adminUsersMemoryCache) {
                    adminUsersMemoryCache = adminUsersMemoryCache.map((u) =>
                      u._id === target._id ? { ...u, aiChatBlocked: !target.aiChatBlocked } : u
                    );
                  }
                } catch (err) {
                  console.error('Failed to update AI access:', err);
                }
              }}
              className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-purple-500 dark:text-purple-400 hover:bg-purple-500/10 rounded-xl transition-colors cursor-pointer"
            >
              <Sparkles className="w-[18px] h-[18px] shrink-0" />
              <span>{openActionMenu.user.aiChatBlocked ? 'Unblock DriveFlow AI' : 'Block from DriveFlow AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const target = openActionMenu.user;
                setOpenActionMenu(null);
                setConfirmModal({ user: target, action: 'delete' });
              }}
              className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/15 rounded-xl transition-colors cursor-pointer"
            >
              <Trash2 className="w-[18px] h-[18px] shrink-0" />
              <span>Delete User</span>
            </button>
          </>
        )}
      </ResponsiveActionMenu>

      {/* Approve / Suspend / Delete User Confirmation Modal */}
      <AnimatePresence>
        {confirmModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
            onClick={() => !actionLoading && setConfirmModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0f172a] max-w-md w-full p-6 rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl space-y-5"
            >
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                  confirmModal.action === 'approve'
                    ? 'bg-emerald-500/15 border-emerald-500/25 text-emerald-500'
                    : confirmModal.action === 'suspend'
                      ? 'bg-orange-500/15 border-orange-500/25 text-orange-500'
                      : 'bg-red-500/15 border-red-500/25 text-red-500'
                }`}
              >
                {confirmModal.action === 'approve' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : confirmModal.action === 'suspend' ? (
                  <Ban className="w-6 h-6" />
                ) : (
                  <Trash2 className="w-6 h-6" />
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-[var(--foreground)]">
                  {confirmModal.action === 'approve'
                    ? 'Approve User Account?'
                    : confirmModal.action === 'suspend'
                      ? 'Suspend User Account?'
                      : 'Delete User Account?'}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--color-muted-val)] leading-relaxed">
                  {confirmModal.action === 'approve' ? (
                    <>
                      Are you sure you want to approve{' '}
                      <span className="text-[var(--foreground)] font-semibold">{confirmModal.user.name}</span> (
                      {confirmModal.user.email})? They will gain access to DriveFlow files immediately.
                    </>
                  ) : confirmModal.action === 'suspend' ? (
                    <>
                      Are you sure you want to suspend{' '}
                      <span className="text-[var(--foreground)] font-semibold">{confirmModal.user.name}</span> (
                      {confirmModal.user.email})? They can still sign in, but will see a full-screen suspension notice until restored.
                    </>
                  ) : (
                    <>
                      Are you sure you want to permanently remove{' '}
                      <span className="text-[var(--foreground)] font-semibold">{confirmModal.user.name}</span> (
                      {confirmModal.user.email})? This action cannot be undone.
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  disabled={!!actionLoading}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-[var(--foreground)] hover:bg-slate-200 dark:hover:bg-white/15 transition-colors text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAction}
                  disabled={!!actionLoading}
                  className={`px-5 py-2.5 rounded-xl !text-white font-semibold text-xs sm:text-sm transition-all flex items-center gap-2 cursor-pointer ${
                    confirmModal.action === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : confirmModal.action === 'suspend'
                        ? 'bg-orange-600 hover:bg-orange-500'
                        : 'bg-red-600 hover:bg-red-500'
                  }`}
                >
                  {actionLoading && (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>
                    {confirmModal.action === 'approve'
                      ? 'Yes, Approve'
                      : confirmModal.action === 'suspend'
                        ? 'Yes, Suspend'
                        : 'Yes, Delete'}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
