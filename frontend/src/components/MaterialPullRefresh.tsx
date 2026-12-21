'use client';

import { motion, AnimatePresence } from 'framer-motion';

interface MaterialPullRefreshProps {
  pullDistance: number;
  isRefreshing: boolean;
  isPulling: boolean;
}

/**
 * Google Material 3 style elevated circular Pull-to-Refresh indicator.
 */
export default function MaterialPullRefresh({
  pullDistance,
  isRefreshing,
  isPulling,
}: MaterialPullRefreshProps) {
  const visible = isPulling || isRefreshing || pullDistance > 0;
  const progress = Math.min(1, pullDistance / 50);
  const ready = progress >= 1;
  const circumference = 2 * Math.PI * 10; // r = 10 -> ~62.83

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -48, scale: 0.7 }}
          animate={{
            opacity: isRefreshing ? 1 : Math.min(1, 0.35 + progress * 0.65),
            y: isRefreshing ? 16 : Math.min(44, pullDistance * 0.72) - 8,
            scale: isRefreshing ? 1 : 0.78 + progress * 0.22,
          }}
          exit={{ opacity: 0, y: -48, scale: 0.7 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] w-11 h-11 rounded-full bg-white dark:bg-[#1e293b] border border-slate-200/90 dark:border-white/15 shadow-[0_6px_20px_rgba(0,0,0,0.16)] flex items-center justify-center pointer-events-none"
          aria-live="polite"
          aria-label={isRefreshing ? 'Refreshing' : 'Pull to refresh'}
        >
          {isRefreshing ? (
            <svg
              viewBox="0 0 28 28"
              className="w-6 h-6 animate-spin text-sky-600 dark:text-sky-400"
              style={{ animationDuration: '0.85s' }}
            >
              <circle
                cx="14"
                cy="14"
                r="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={`${circumference * 0.72} ${circumference}`}
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 28 28"
              className={`w-6 h-6 transition-colors duration-150 ${
                ready ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-300'
              }`}
              style={{ transform: `rotate(${progress * 260}deg)` }}
            >
              <circle
                cx="14"
                cy="14"
                r="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress * 0.78)}
              />
            </svg>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
