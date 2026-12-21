import { useCallback, useEffect, useRef, useState } from 'react';

/* ─── Types ───────────────────────────────────────────────────── */
export type ViolationType =
  | 'fullscreen_exit'
  | 'tab_switch'
  | 'window_blur'
  | 'copy'
  | 'paste'
  | 'right_click';

export interface Violation {
  type: ViolationType;
  count: number;
  timestamp: string;
}

export interface UseFullscreenGuardOptions {
  /** Maximum warnings before auto-submit (default: 3) */
  maxWarnings?: number;
  /** Whether the guard is active (typically true after test starts) */
  enabled?: boolean;
  /** Called each time a new violation is recorded */
  onViolation?: (violation: Violation) => void;
  /** Debounce window in ms to coalesce rapid duplicate events (default: 1000) */
  debounceMs?: number;
}

export interface UseFullscreenGuardReturn {
  /** Whether the browser is currently in fullscreen */
  isFullscreen: boolean;
  /** Running count of warnings */
  warnings: number;
  /** True when warnings >= maxWarnings */
  exceededLimit: boolean;
  /** Whether the Fullscreen API is supported */
  isFullscreenSupported: boolean;
  /** Request fullscreen — must be called inside a user gesture handler */
  requestFullscreen: (element?: HTMLElement) => Promise<void>;
  /** Exit fullscreen */
  exitFullscreen: () => Promise<void>;
  /** List of recorded violations (for UI display) */
  violations: Violation[];
}

/* ─── Fullscreen API helpers (vendor prefixes) ────────────────── */
function getFullscreenElement(): Element | null {
  return (
    document.fullscreenElement ??
    (document as any).webkitFullscreenElement ??
    (document as any).msFullscreenElement ??
    null
  );
}

function requestFS(el: HTMLElement): Promise<void> {
  if (el.requestFullscreen) return el.requestFullscreen();
  if ((el as any).webkitRequestFullscreen) return (el as any).webkitRequestFullscreen();
  if ((el as any).msRequestFullscreen) return (el as any).msRequestFullscreen();
  return Promise.reject(new Error('Fullscreen API not supported'));
}

function exitFS(): Promise<void> {
  if (document.exitFullscreen) return document.exitFullscreen();
  if ((document as any).webkitExitFullscreen) return (document as any).webkitExitFullscreen();
  if ((document as any).msExitFullscreen) return (document as any).msExitFullscreen();
  return Promise.reject(new Error('Fullscreen API not supported'));
}

function isFullscreenSupported(): boolean {
  return !!(
    document.fullscreenEnabled ??
    (document as any).webkitFullscreenEnabled ??
    (document as any).msFullscreenEnabled
  );
}

/* ─── Hook ────────────────────────────────────────────────────── */
export function useFullscreenGuard(
  options: UseFullscreenGuardOptions = {},
): UseFullscreenGuardReturn {
  const {
    maxWarnings = 3,
    enabled = false,
    onViolation,
    debounceMs = 1000,
  } = options;

  const [isFullscreen, setIsFullscreen] = useState(!!getFullscreenElement());
  const [violations, setViolations] = useState<Violation[]>([]);
  const [warnings, setWarnings] = useState(0);
  const [exceededLimit, setExceededLimit] = useState(false);

  // Refs for debouncing and preventing stale closures
  const lastViolationRef = useRef<{ type: string; time: number }>({ type: '', time: 0 });
  const warningCountRef = useRef(0);
  const exceededRef = useRef(false);
  const suppressExitRef = useRef(false);
  const onViolationRef = useRef(onViolation);
  onViolationRef.current = onViolation;

  const supported = isFullscreenSupported();

  /* ── Core violation recorder ────────────────────────────── */
  const recordViolation = useCallback(
    (type: ViolationType) => {
      if (exceededRef.current) return;

      const now = Date.now();
      const last = lastViolationRef.current;

      // Debounce: ignore same type within debounceMs window
      if (last.type === type && now - last.time < debounceMs) return;
      lastViolationRef.current = { type, time: now };

      warningCountRef.current += 1;
      const count = warningCountRef.current;
      const timestamp = new Date().toISOString();
      const violation: Violation = { type, count, timestamp };

      setViolations((prev) => [...prev, violation]);
      setWarnings(count);

      if (count >= maxWarnings) {
        exceededRef.current = true;
        setExceededLimit(true);
      }

      onViolationRef.current?.(violation);
    },
    [maxWarnings, debounceMs],
  );

  /* ── Fullscreen change listener ─────────────────────────── */
  useEffect(() => {
    if (!enabled) return;

    const handler = () => {
      const inFS = !!getFullscreenElement();
      setIsFullscreen(inFS);

      // Only record a violation when fullscreen was exited (not entered)
      if (!inFS) {
        // Intentional exit via our own exitFullscreen() (e.g. test submit) — ignore
        if (suppressExitRef.current) {
          suppressExitRef.current = false;
          return;
        }
        recordViolation('fullscreen_exit');
      }
    };

    const events = ['fullscreenchange', 'webkitfullscreenchange', 'MSFullscreenChange'];
    events.forEach((ev) => document.addEventListener(ev, handler));
    return () => events.forEach((ev) => document.removeEventListener(ev, handler));
  }, [enabled, recordViolation]);

  /* ── Visibility change (tab switch) ─────────────────────── */
  useEffect(() => {
    if (!enabled) return;

    const handler = () => {
      if (document.hidden) {
        recordViolation('tab_switch');
      }
    };

    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [enabled, recordViolation]);

  /* ── Window blur (focus loss) ───────────────────────────── */
  useEffect(() => {
    if (!enabled) return;

    const handler = () => {
      recordViolation('window_blur');
    };

    window.addEventListener('blur', handler);
    return () => window.removeEventListener('blur', handler);
  }, [enabled, recordViolation]);

  /* ── Context menu (right-click) block ───────────────────── */
  useEffect(() => {
    if (!enabled) return;

    const handler = (e: MouseEvent) => {
      e.preventDefault();
      recordViolation('right_click');
    };

    document.addEventListener('contextmenu', handler);
    return () => document.removeEventListener('contextmenu', handler);
  }, [enabled, recordViolation]);

  /* ── Copy / Paste block ─────────────────────────────────── */
  useEffect(() => {
    if (!enabled) return;

    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      recordViolation('copy');
    };

    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      recordViolation('paste');
    };

    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, [enabled, recordViolation]);

  /* ── Public helpers ─────────────────────────────────────── */
  const requestFullscreen = useCallback(async (element?: HTMLElement) => {
    const target = element ?? document.documentElement;
    try {
      await requestFS(target);
      setIsFullscreen(true);
    } catch {
      // User denied or API unsupported — handled gracefully upstream
    }
  }, []);

  const exitFullscreenFn = useCallback(async () => {
    suppressExitRef.current = true;
    try {
      await exitFS();
      setIsFullscreen(false);
    } catch {
      // Already not fullscreen
    }
  }, []);

  return {
    isFullscreen,
    warnings,
    exceededLimit,
    isFullscreenSupported: supported,
    requestFullscreen,
    exitFullscreen: exitFullscreenFn,
    violations,
  };
}
