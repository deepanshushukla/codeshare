import { track } from '@vercel/analytics/react';
import type { BreakSource } from './breakModeStore';

// Break mode usage, reported as Vercel Web Analytics custom events (the
// <Analytics /> in App.tsx already loads the script).
//
//   break_opened  { source }                       -- how many people play
//   break_closed  { source, duration, runs, best } -- how long they play
//
// Vercel's dashboard counts events and breaks them down by property value; it
// doesn't average numbers. So durations and run counts go out as a few fixed
// buckets, which read as a histogram there, instead of raw seconds (hundreds
// of one-off values nobody can read).

export function durationBucket(ms: number): string {
  const s = ms / 1000;
  if (s < 10) return '<10s';
  if (s < 30) return '10-30s';
  if (s < 60) return '30-60s';
  if (s < 180) return '1-3m';
  if (s < 600) return '3-10m';
  return '10m+';
}

export function runsBucket(runs: number): string {
  if (runs === 0) return '0';
  if (runs === 1) return '1';
  if (runs <= 5) return '2-5';
  if (runs <= 20) return '6-20';
  return '20+';
}

export function trackBreakOpened(source: BreakSource): void {
  track('break_opened', { source });
}

export function trackBreakClosed(source: BreakSource, ms: number, runs: number, best: number): void {
  track('break_closed', {
    source,
    duration: durationBucket(ms),
    runs: runsBucket(runs),
    // Personal best at close time -- a rough "how good do people get".
    best: runsBucket(best),
  });
}

export type ShareNetwork = 'x' | 'linkedin' | 'facebook' | 'native' | 'image';

export function trackBreakShared(network: ShareNetwork): void {
  track('break_shared', { network });
}
