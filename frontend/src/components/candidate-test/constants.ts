import { type LucideIcon, AlertTriangle, ArrowRight, Clock, EyeOff, Monitor, Video } from 'lucide-react';

export const MAX_WARNINGS = 3;

/** Fallbacks used only when the backend has no project/process configuration. */
export const DEFAULT_DURATION_MINUTES = 15;
export const DEFAULT_TOTAL_QUESTIONS = 10;
export const TOTAL_TEST_SECONDS = DEFAULT_DURATION_MINUTES * 60;

export const VIOLATION_LABELS: Record<string, string> = {
  fullscreen_exit: 'Exited fullscreen mode',
  tab_switch: 'Switched browser tabs',
  window_blur: 'Lost window focus',
  copy: 'Attempted to copy content',
  paste: 'Attempted to paste content',
  right_click: 'Used right-click / context menu',
};

export interface Guideline {
  icon: LucideIcon;
  title: string;
  body: string;
  tone: string;
}

export const buildGuidelines = (durationMinutes: number): Guideline[] => [
  {
    icon: Video,
    title: 'You are being recorded',
    body: 'Your webcam is recording for the entire session. The video is reviewed for proctoring purposes.',
    tone: 'bg-rose-50 text-rose-600 border-rose-100',
  },
  {
    icon: Monitor,
    title: 'Stay in fullscreen',
    body: 'This assessment must be taken in full-screen mode for the entire session.',
    tone: 'bg-blue-50 text-blue-600 border-blue-100',
  },
  {
    icon: EyeOff,
    title: 'Stay focused',
    body: 'Exiting fullscreen, switching tabs, or losing focus is recorded as a violation.',
    tone: 'bg-violet-50 text-violet-600 border-violet-100',
  },
  {
    icon: AlertTriangle,
    title: 'Limited warnings',
    body: `After ${MAX_WARNINGS} violations, your test is auto-submitted and flagged for review.`,
    tone: 'bg-amber-50 text-amber-600 border-amber-100',
  },
  {
    icon: ArrowRight,
    title: 'No going back',
    body: 'Answer one question at a time — you cannot return to previous questions.',
    tone: 'bg-sky-50 text-sky-600 border-sky-100',
  },
  {
    icon: Clock,
    title: 'Timed session',
    body: `You have ${durationMinutes} minutes total. The assessment auto-submits when the timer runs out.`,
    tone: 'bg-rose-50 text-rose-600 border-rose-100',
  },
];
