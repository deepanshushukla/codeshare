import { supabase } from '../../lib/supabase';

// The global best across every player (migration 0009). Break mode is often
// opened exactly when the network is down, so the last value seen is kept in
// localStorage and shown until a fresh one arrives -- and a failed request is
// never an error the player sees, just a stale (or missing) number.

const CACHE_KEY = 'codeshare.break.globalBest';

export function readCachedGlobalBest(): number {
  try {
    const n = Number(localStorage.getItem(CACHE_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function cache(n: number): number {
  try {
    if (n > readCachedGlobalBest()) localStorage.setItem(CACHE_KEY, String(n));
  } catch {
    // storage unavailable: the in-memory value still shows
  }
  return Math.max(n, readCachedGlobalBest());
}

/** Latest global best, or null if it couldn't be fetched (offline). */
export async function fetchGlobalBest(): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('break_global_best');
    if (error || typeof data !== 'number') return null;
    return cache(data);
  } catch {
    return null;
  }
}

/**
 * Records a finished run (the server keeps only the player's highest) and
 * returns the resulting global best, or null if offline.
 */
export async function submitScore(score: number): Promise<number | null> {
  if (score <= 0) return null;
  try {
    const { data, error } = await supabase.rpc('submit_break_score', { p_score: score });
    if (error || typeof data !== 'number') return null;
    return cache(data);
  } catch {
    return null;
  }
}
