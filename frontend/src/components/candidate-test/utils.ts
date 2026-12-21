import type { Question } from './types';

export function parseOptions(raw: Question['options']): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (typeof parsed === 'object') return Object.values(parsed);
    } catch {
      return [];
    }
  }
  if (typeof raw === 'object') return Object.values(raw);
  return [];
}

export function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m <= 0) return `${s}s`;
  if (s === 0) return `${m} min`;
  return `${m}m ${s}s`;
}

export function questionTypeLabel(type?: string) {
  if (!type) return 'Question';
  return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}