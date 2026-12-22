'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User,
  Mail,
  Shield,
  Edit2,
  Check,
  X,
  Key,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Eye,
  EyeOff,
  Send,
  ShieldCheck,
  Calendar,
  LogOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { getTabCache, setTabCache, clearTabCache } from '@/lib/tabMemoryCache';

interface ProfileData {
  _id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  profilePic?: string;
  createdAt?: string;
  isGoogleUser?: boolean;
}

interface ProfileViewProps {
  role: 'user' | 'admin';
}

export default function ProfileView({ role }: ProfileViewProps) {
  const router = useRouter();
  const isAdmin = role === 'admin';

  const cachedProfile = typeof window !== 'undefined' ? getTabCache<ProfileData>(`profile:${role}`) : null;
  const [profile, setProfile] = useState<ProfileData | null>(() => cachedProfile);
  const [loading, setLoading] = useState<boolean>(() => !cachedProfile);

  // Edit Name State
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(() => cachedProfile?.name || '');
  const [savingName, setSavingName] = useState(false);

  // OTP-Protected Password Change State
  const [otpStep, setOtpStep] = useState<'idle' | 'otp_sent'>('idle');
  const [enteredOtp, setEnteredOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = () => {
    if (signingOut) return;
    setSigningOut(true);
    api.post('/auth/logout').catch(() => {});
    setTimeout(() => {
      clearTabCache();
      localStorage.removeItem(`token_${role}`);
      localStorage.removeItem(`lastActiveTime_${role}`);
      localStorage.removeItem(`user_${role}`);
      sessionStorage.removeItem('driveflow_app_prompt_dismissed');
      if (localStorage.getItem('role') === role) {
        localStorage.removeItem('role');
        localStorage.removeItem('token');
      }
      router.replace('/login');
    }, 350);
  };

  // Forgot Password / Reset Link State
  const [sendingResetLink, setSendingResetLink] = useState(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [showPasswordSuccessModal, setShowPasswordSuccessModal] = useState(false);

  // Feedback Alerts
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => {
      setStatusMessage(null);
    }, 5500);
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (cachedProfile) return;
    const fetchProfile = async () => {
      try {
        const res = await api.get('/auth/profile');
        if (res.data) {
          setProfile(res.data);
          setNameInput(res.data.name || '');
          setTabCache(`profile:${role}`, res.data);

          const localUserStr = localStorage.getItem('user');
          if (localUserStr) {
            const parsed = JSON.parse(localUserStr);
            localStorage.setItem('user', JSON.stringify({ ...parsed, ...res.data }));
          }
        }
      } catch {
        const localUserStr = localStorage.getItem('user');
        if (localUserStr) {
          const parsed = JSON.parse(localUserStr);
          setProfile(parsed);
          setNameInput(parsed.name || '');
        } else {
          router.replace('/login');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [router, role]);

  const handleUpdateName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      showStatus('error', 'Name cannot be empty.');
      return;
    }

    setSavingName(true);
    try {
      const res = await api.put('/auth/profile', { name: nameInput.trim() });
      const updated = res.data.user;
      setProfile((prev) => (prev ? { ...prev, name: updated.name } : null));
      setIsEditingName(false);

      const localUserStr = localStorage.getItem('user');
      if (localUserStr) {
        const parsed = JSON.parse(localUserStr);
        localStorage.setItem('user', JSON.stringify({ ...parsed, name: updated.name }));
      }

      showStatus('success', 'Profile name updated.');
    } catch (err: any) {
      showStatus('error', err.response?.data?.message || 'Failed to update name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleSendPasswordOtp = async () => {
    setSendingOtp(true);
    try {
      const res = await api.post('/auth/send-password-otp');
      setOtpStep('otp_sent');
      setResendCooldown(60);
      showStatus('success', res.data?.message || `6-digit OTP sent to ${profile?.email}`);
    } catch (err: any) {
      showStatus('error', err.response?.data?.message || 'Failed to send OTP. Please try again.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtpAndChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enteredOtp || enteredOtp.trim().length !== 6) {
      showStatus('error', 'Please enter the 6-digit OTP received in your email.');
      return;
    }
    if (!newPassword || newPassword.length < 6 || newPassword.length > 9) {
      showStatus('error', 'Password must be between 6 and 9 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showStatus('error', 'Passwords do not match.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await api.post('/auth/verify-password-otp', {
        otp: enteredOtp.trim(),
        newPassword,
      });
      setShowPasswordSuccessModal(true);
      showStatus('success', res.data?.message || 'Password updated successfully.');
      setOtpStep('idle');
      setEnteredOtp('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      showStatus('error', err.response?.data?.message || 'Invalid or expired OTP.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleTriggerForgotPassword = async () => {
    if (!profile?.email) return;
    setSendingResetLink(true);
    try {
      await api.post('/auth/forgot-password', { email: profile.email });
      setShowResetConfirmModal(false);
      showStatus('success', `Password reset link sent to ${profile.email}`);
    } catch (err: any) {
      showStatus('error', err.response?.data?.message || 'Failed to send reset link.');
      setShowResetConfirmModal(false);
    } finally {
      setSendingResetLink(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 py-4">
        <div className="h-8 w-40 rounded-xl glass-shimmer" />
        <div className="glass-card rounded-3xl p-6 sm:p-7 border border-[var(--glass-card-border)] flex items-center gap-5">
          <div className="w-20 h-20 rounded-2xl glass-shimmer shrink-0" />
          <div className="space-y-2.5 flex-1">
            <div className="h-5 w-44 rounded-lg glass-shimmer" />
            <div className="h-3.5 w-56 rounded-lg glass-shimmer" />
          </div>
        </div>
        <div className="glass-card rounded-3xl p-6 sm:p-7 border border-[var(--glass-card-border)] space-y-4">
          <div className="h-5 w-48 rounded-lg glass-shimmer" />
          <div className="h-12 w-full rounded-2xl glass-shimmer" />
          <div className="h-12 w-full rounded-2xl glass-shimmer" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      {/* Minimal Header */}
      <div>
        <h2 className="text-2xl font-bold text-[var(--foreground)] tracking-tight flex items-center gap-2.5">
          <User className="w-6 h-6 text-purple-500" />
          <span>{isAdmin ? 'Admin Profile' : 'My Profile'}</span>
        </h2>
        <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1">
          Manage your account identity and password security.
        </p>
      </div>

      {/* Status Toast */}
      <AnimatePresence>
        {statusMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`px-4 py-3 rounded-2xl border flex items-center gap-3 text-xs sm:text-sm font-medium ${
              statusMessage.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            )}
            <span className="flex-1">{statusMessage.text}</span>
            <button onClick={() => setStatusMessage(null)} className="p-1 hover:opacity-75 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Card 1: Clean Identity Card */}
      <div className="glass-card rounded-3xl p-6 sm:p-7 border border-[var(--glass-card-border)]">
        <div className="flex flex-col sm:flex-row items-center sm:items-center gap-5">
          {/* Avatar */}
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-[var(--glass-card-border)] shadow-md bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center shrink-0">
            {profile?.profilePic ? (
              <img
                src={profile.profilePic}
                alt={profile.name || 'Profile'}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-2xl font-bold text-white">
                {(profile?.name || 'U').charAt(0).toUpperCase()}
              </span>
            )}
          </div>

          {/* Info & Inline Name Edit */}
          <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
            {isEditingName ? (
              <form onSubmit={handleUpdateName} className="flex items-center justify-center sm:justify-start gap-2 max-w-sm">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-sm bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="p-2 rounded-xl bg-purple-600 hover:bg-purple-500 !text-white transition-colors cursor-pointer"
                  title="Save"
                >
                  {savingName ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingName(false);
                    setNameInput(profile?.name || '');
                  }}
                  className="p-2 rounded-xl bg-slate-200/80 dark:bg-white/10 text-[var(--foreground)] hover:bg-slate-300/80 dark:hover:bg-white/15 transition-colors cursor-pointer"
                  title="Cancel"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <h3 className="text-xl font-bold text-[var(--foreground)] truncate">
                  {profile?.name || (isAdmin ? 'Admin' : 'DriveFlow User')}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsEditingName(true)}
                  className="p-1.5 rounded-lg text-[var(--color-muted-val)] hover:text-purple-500 hover:bg-purple-500/10 transition-colors cursor-pointer"
                  title="Edit Name"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              </div>
            )}

            <p className="text-sm text-[var(--color-muted-val)] flex items-center justify-center sm:justify-start gap-1.5 truncate">
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{profile?.email}</span>
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                <Shield className="w-3 h-3" />
                {isAdmin ? 'Administrator' : 'Member'}
              </span>
              {profile?.isGoogleUser && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  Google Connected
                </span>
              )}
              {profile?.createdAt && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-muted-val)]">
                  <Calendar className="w-3 h-3" />
                  Joined {new Date(profile.createdAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Minimal Security & Password */}
      <div className="glass-card rounded-3xl p-6 sm:p-7 border border-[var(--glass-card-border)] space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-500 border border-purple-500/25 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-[var(--foreground)]">Security & Password</h4>
            <p className="text-xs text-[var(--color-muted-val)]">
              Protected by 6-digit email OTP verification.
            </p>
          </div>
        </div>

        {/* Option 1: Change Password via Email OTP */}
        <div className="rounded-2xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] p-4 sm:p-5">
          {otpStep === 'idle' ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--foreground)]">Change Password</p>
                <p className="text-xs text-[var(--color-muted-val)] mt-0.5">
                  Send a 6-digit verification code to {profile?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSendPasswordOtp}
                disabled={sendingOtp}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 !text-white text-xs font-semibold transition-all cursor-pointer shrink-0"
              >
                {sendingOtp ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{sendingOtp ? 'Sending OTP...' : 'Send OTP'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtpAndChangePassword} className="space-y-3.5">
              <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400">
                <span className="font-medium truncate">OTP sent to {profile?.email}</span>
                <button
                  type="button"
                  onClick={() => setOtpStep('idle')}
                  className="text-[var(--color-muted-val)] hover:text-[var(--foreground)] underline shrink-0 ml-2 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--color-muted-val)] mb-1">
                    6-Digit OTP
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={enteredOtp}
                    onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full px-3 py-2.5 text-center font-mono text-sm tracking-widest bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] focus:outline-none focus:ring-2 focus:ring-purple-500/40 font-bold"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--color-muted-val)] mb-1">
                    New Password (6–9 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      maxLength={9}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password"
                      className="w-full px-3 py-2.5 text-xs bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] focus:outline-none focus:ring-2 focus:ring-purple-500/40 pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass(!showNewPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--color-muted-val)] mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    maxLength={9}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2.5 text-xs bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSendPasswordOtp}
                  disabled={resendCooldown > 0 || sendingOtp}
                  className="text-xs text-purple-600 dark:text-purple-400 hover:underline font-medium disabled:opacity-50 disabled:no-underline cursor-pointer text-left"
                >
                  {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                </button>
                <button
                  type="submit"
                  disabled={verifyingOtp || enteredOtp.length !== 6 || !newPassword || !confirmPassword}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 !text-white text-xs font-semibold transition-all cursor-pointer"
                >
                  {verifyingOtp ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{verifyingOtp ? 'Updating...' : 'Update Password'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Option 2: Send Password Reset Link */}
        <div className="rounded-2xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/25 flex items-center justify-center shrink-0">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">Forgot Password?</p>
              <p className="text-xs text-[var(--color-muted-val)] mt-0.5">
                Send a 10-minute reset link to your email.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowResetConfirmModal(true)}
            disabled={sendingResetLink}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send Reset Link</span>
          </button>
        </div>
      </div>

      {/* Sign Out Card */}
      <div className="glass-card rounded-3xl border border-[var(--glass-card-border)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/25 flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">Sign Out</h3>
            <p className="text-xs text-[var(--color-muted-val)] mt-0.5">
              Sign out from your DriveFlow {isAdmin ? 'admin' : 'user'} session on this device.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowSignOutConfirm(true)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Confirmation Modal for Sign Out */}
      <AnimatePresence>
        {showSignOutConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => !signingOut && setShowSignOutConfirm(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4"
            >
              <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center border border-rose-500/25">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)]">Sign out of DriveFlow?</h3>
                <p className="text-xs text-[var(--color-muted-val)] mt-1 leading-relaxed">
                  You will be signed out of this device and redirected to the login page.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSignOutConfirm(false)}
                  disabled={signingOut}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-[var(--foreground)] hover:bg-slate-200 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 !text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {signingOut ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                  <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Modal for Reset Link */}
      <AnimatePresence>
        {showResetConfirmModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => !sendingResetLink && setShowResetConfirmModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4"
            >
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center border border-amber-500/25">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)]">Send Password Reset Link?</h3>
                <p className="text-xs text-[var(--color-muted-val)] mt-1 leading-relaxed">
                  A secure reset link (valid for 10 minutes) will be sent to <strong>{profile?.email}</strong>.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowResetConfirmModal(false)}
                  disabled={sendingResetLink}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-[var(--foreground)] hover:bg-slate-200 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleTriggerForgotPassword}
                  disabled={sendingResetLink}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 !text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {sendingResetLink ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{sendingResetLink ? 'Sending...' : 'Send Link'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Password Changed Successfully Modal */}
      <AnimatePresence>
        {showPasswordSuccessModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowPasswordSuccessModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center space-y-4"
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center border border-emerald-500/25">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)]">Password Updated</h3>
                <p className="text-xs text-[var(--color-muted-val)] mt-1 leading-relaxed">
                  Your password has been changed successfully.
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setShowPasswordSuccessModal(false)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
