// The Daily's rules: which anime each day has, how stages unlock, and what
// they're worth. Pure functions with no browser or framework imports, so the
// browser and the server can share them. The pool
// (public/data/dailyPool.json) is passed in by the caller.

// Which guess solved an anime (1-3), or 0 for a miss.
export type Attempt = 0 | 1 | 2 | 3;

export interface PoolAnime {
  anilistId: number;
  malId: number | null;
  title: string;
  answers: string[];
  hints: string[];
  videoUrl: string;
}

// Daily #1 is the player's local calendar day of LAUNCH_DATE. Each local
// midnight starts a new puzzle (Wordle-style), so everyone on the same
// calendar date gets the same anime.
const LAUNCH_DATE = { year: 2026, month: 11, day: 8 };
export const DAILY_ROUNDS = 3;

// Each anime has three stages. A wrong guess or Skip moves to the next one,
// which plays more of the opening and unlocks a hint. Earlier = more points.
// Keep STAGE_POINTS in sync with record_daily in supabase/daily.sql.
export const MAX_GUESSES = 3;
export const STAGE_SECONDS = [8, 30, 60];
export const STAGE_POINTS: Record<Attempt, number> = { 1: 100, 2: 60, 3: 30, 0: 0 };
export const MAX_DAILY_POINTS = DAILY_ROUNDS * STAGE_POINTS[1];

// Stage index (0-2) for the guesses left on the round (3, 2, 1).
export function stageIndex(remainingGuesses: number): number {
  return Math.min(Math.max(STAGE_SECONDS.length - remainingGuesses, 0), STAGE_SECONDS.length - 1);
}

// How many seconds of the opening the player can hear right now.
export function stageLimit(remainingGuesses: number): number {
  return STAGE_SECONDS[stageIndex(remainingGuesses)];
}

export function pointsFor(attempts: Attempt[]): number {
  return attempts.reduce<number>((total, attempt) => total + (STAGE_POINTS[attempt] ?? 0), 0);
}

// Fixed seed for the pool shuffle. Changing it, or rebuilding
// dailyPool.json, reshuffles every future day's picks.
const SHUFFLE_SEED = 0x41b1;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Counts whole local calendar days. Using Date.UTC on the local Y/M/D parts
// means DST shifts (23- or 25-hour days) can't skew the count.
function dayIndex(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);
}

const LAUNCH_INDEX = Math.floor(
  Date.UTC(LAUNCH_DATE.year, LAUNCH_DATE.month - 1, LAUNCH_DATE.day) / MS_PER_DAY
);

export function getPuzzleNumber(date: Date): number {
  return dayIndex(date) - LAUNCH_INDEX + 1;
}

// Small deterministic PRNG so the shuffle is identical for every player.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The whole pool in a fixed shuffled order; each day takes the next
// DAILY_ROUNDS anime, so nothing repeats until the pool runs out, then it
// cycles. Computed once per pool object.
const orders = new WeakMap<PoolAnime[], number[]>();
function shuffledOrder(pool: PoolAnime[]): number[] {
  const known = orders.get(pool);
  if (known) return known;

  const random = mulberry32(SHUFFLE_SEED);
  const indices = pool.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  orders.set(pool, indices);
  return indices;
}

// One day's anime, in play order.
export function getDailyAnime(pool: PoolAnime[], puzzleNumber: number): PoolAnime[] {
  const order = shuffledOrder(pool);
  const start = (puzzleNumber - 1) * DAILY_ROUNDS;
  return Array.from({ length: DAILY_ROUNDS }, (_, k) => {
    const position = (((start + k) % order.length) + order.length) % order.length;
    return pool[order[position]];
  });
}

// Milliseconds until the next local midnight (the next puzzle).
export function msUntilNextPuzzle(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}

// Pool titles matching a partial guess, for instant autocomplete in daily
// mode. Matches any accepted answer but shows the display title.
export function searchPool(
  pool: PoolAnime[],
  query: string,
  limit = 5
): { mal_id: number | null; title: string }[] {
  const q = query.toLowerCase();
  const startsWithQuery = (anime: PoolAnime) => (anime.title.toLowerCase().startsWith(q) ? 0 : 1);
  return pool
    .filter((anime) => anime.answers.some((answer) => answer.toLowerCase().includes(q)))
    .sort((a, b) => startsWithQuery(a) - startsWithQuery(b))
    .slice(0, limit)
    .map((anime) => ({ mal_id: anime.malId, title: anime.title }));
}
