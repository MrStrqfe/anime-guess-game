import type { Attempt } from "../game/daily";
import { DAILY_STORAGE_PREFIX as PREFIX } from "./dayOverride";
import { readItem, writeItem } from "./storage";

// Browser-side daily state, kept in localStorage for every player (guests
// and signed-in alike):
//   <prefix>-<n>       today's progress: { attempts: [1|2|3|0...], remainingGuesses }
//   <prefix>-streak    { played, perfect, current, longest, lastPuzzle }
// Signed-in players also get results saved to Supabase (see api/stats.ts).

export interface SavedProgress {
  attempts: Attempt[];
  remainingGuesses: number;
}

export interface Streak {
  played: number;
  perfect: number;
  current: number;
  longest: number;
  lastPuzzle: number | null;
}

function read<T>(key: string): Partial<T> | null {
  try {
    return JSON.parse(readItem(key) ?? "null");
  } catch {
    return null; // damaged data
  }
}

export function loadProgress(puzzleNumber: number): SavedProgress | null {
  const saved = read<SavedProgress>(`${PREFIX}-${puzzleNumber}`);
  return Array.isArray(saved?.attempts) ? (saved as SavedProgress) : null;
}

export function saveProgress(puzzleNumber: number, progress: SavedProgress): void {
  writeItem(`${PREFIX}-${puzzleNumber}`, JSON.stringify(progress));
  // Drop progress from more than a week ago so keys don't pile up forever.
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const match = localStorage.key(i)?.match(new RegExp(`^${PREFIX}-(\\d+)$`));
      if (match && Number(match[1]) < puzzleNumber - 7) localStorage.removeItem(match[0]);
    }
  } catch {
    // ignore
  }
}

const EMPTY_STREAK: Streak = { played: 0, perfect: 0, current: 0, longest: 0, lastPuzzle: null };

export function loadStreak(): Streak {
  return { ...EMPTY_STREAK, ...read<Streak>(`${PREFIX}-streak`) };
}

// Counts a finished daily toward the streak. Safe to call more than once for
// the same puzzle. Streak = consecutive days completed, any score.
export function recordFinished(puzzleNumber: number, attempts: Attempt[]): Streak {
  const streak = loadStreak();
  if (streak.lastPuzzle === puzzleNumber) return streak;

  const current = streak.lastPuzzle === puzzleNumber - 1 ? streak.current + 1 : 1;
  const next: Streak = {
    played: streak.played + 1,
    perfect: streak.perfect + (attempts.every((a) => a === 1) ? 1 : 0), // full marks
    current,
    longest: Math.max(streak.longest, current),
    lastPuzzle: puzzleNumber,
  };
  writeItem(`${PREFIX}-streak`, JSON.stringify(next));
  return next;
}

// The streak as it stands today: it's broken if the last completed daily
// was before yesterday.
export function currentStreak(streak: Streak, puzzleNumber: number): number {
  return streak.lastPuzzle !== null && streak.lastPuzzle >= puzzleNumber - 1
    ? streak.current
    : 0;
}
