import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from 'framer-motion';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
  locale = 'en-PK',
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  locale?: string;
}) {
  const prefersReduced = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const spring = useSpring(0, { stiffness: 90, damping: 20, mass: 0.8 });
  const rounded = useTransform(spring, (latest) =>
    Number(latest).toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
  const [display, setDisplay] = useState(
    safeValue.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(
        safeValue.toLocaleString(locale, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      );
      return;
    }
    spring.set(safeValue);
    const unsub = rounded.on('change', (v) => setDisplay(v));
    return unsub;
  }, [safeValue, prefersReduced, spring, rounded, decimals, locale]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

/**
 * GPU-composited progress bar using scaleX (never animates width).
 */
export function AnimatedProgressBar({
  percent,
  barClassName = 'bg-emerald-500',
  trackClassName = 'bg-slate-200 dark:bg-slate-800',
  heightClassName = 'h-2',
}: {
  percent: number;
  barClassName?: string;
  trackClassName?: string;
  heightClassName?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0)) / 100;
  return (
    <div className={`w-full overflow-hidden rounded-full ${trackClassName} ${heightClassName}`}>
      <motion.div
        className={`h-full w-full origin-left rounded-full ${barClassName}`}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
      />
    </div>
  );
}

/**
 * Animated SVG ring progress indicator.
 */
export function AnimatedRing({
  percent,
  size = 64,
  strokeWidth = 6,
  strokeColor = '#10b981',
  trackColor = 'currentColor',
  trackOpacity = 0.14,
  children,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  strokeColor?: string;
  trackColor?: string;
  trackOpacity?: number;
  children?: React.ReactNode;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const targetOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeOpacity={trackOpacity}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.85, ease: EASE_OUT_EXPO }}
        />
      </svg>
      {children ? <div className="absolute inset-0 flex items-center justify-center">{children}</div> : null}
    </div>
  );
}

export function PageTransition({ routeKey, children }: { routeKey: string; children: React.ReactNode }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={routeKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function StaggerGrid({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.055 },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerCard({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <motion.div
      onClick={onClick}
      className={className}
      variants={{
        hidden: { opacity: 0, y: 12 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE_OUT_EXPO } },
      }}
      whileHover={{ y: -2, transition: { duration: 0.18 } }}
    >
      {children}
    </motion.div>
  );
}

export function ModalSheet({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-4 pt-16 overflow-y-auto"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        >
          <motion.div
            className={`w-full ${maxWidthClass} bg-white dark:bg-[#1a1f45] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden`}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
