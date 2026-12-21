'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ResponsiveActionMenuProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  anchor: { top: number; right: number; openUp: boolean } | null;
  widthClass?: string;
  children: React.ReactNode;
}

export default function ResponsiveActionMenu({
  open,
  onClose,
  title,
  subtitle,
  icon,
  anchor,
  widthClass = 'w-56',
  children,
}: ResponsiveActionMenuProps) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return (
    <AnimatePresence>
      {open && anchor && (
        isMobile ? (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-[130] bg-black/55 backdrop-blur-sm"
              onClick={onClose}
              onPointerDown={onClose}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-x-0 bottom-0 z-[140] rounded-t-3xl bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-2xl border-t border-[var(--glass-card-border)] shadow-2xl px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[82vh] overflow-y-auto"
            >
              <div className="w-10 h-1 rounded-full bg-slate-400/40 dark:bg-white/20 mx-auto mb-3" />
              <div className="flex items-center justify-between gap-3 pb-3 mb-2 border-b border-[var(--color-border-val)]">
                <div className="flex items-center gap-3 min-w-0">
                  {icon && (
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/5 border border-[var(--glass-card-border)] flex items-center justify-center shrink-0">
                      {icon}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--foreground)] truncate">{title}</p>
                    {subtitle && (
                      <p className="text-xs text-[var(--color-muted-val)] truncate">{subtitle}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close actions"
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 flex items-center justify-center text-[var(--color-muted-val)] shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">{children}</div>
            </motion.div>
          </>
        ) : (
          <>
            <div
              className="fixed inset-0 z-[110]"
              onClick={onClose}
              onPointerDown={onClose}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: anchor.openUp ? 6 : -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: anchor.openUp ? 6 : -6 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              onMouseLeave={onClose}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: anchor.openUp ? undefined : anchor.top,
                bottom: anchor.openUp ? window.innerHeight - anchor.top : undefined,
                right: anchor.right,
              }}
              className={`z-[120] ${widthClass} bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-2 shadow-2xl space-y-1`}
            >
              {children}
            </motion.div>
          </>
        )
      )}
    </AnimatePresence>
  );
}
