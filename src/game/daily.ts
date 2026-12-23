// The Daily's rules: which anime each day has, how stages unlock, and what
// they're worth. Pure functions with no browser or framework imports, so the
// browser and the server can share them. The pool (src/server/dailyPool.json)
// is passed in by the caller.

import { normalizeTitle } from "./titles";

// Which guess solved an anime (1-3), or 0 for a miss.
export type Attempt = 0 | 1 | 2 | 3;

// What suggestions need to know about an anime (public/data/titles.json).
export interface TitleEntry {
  malId: number | null;
  title: string;
  answers: string[];
}

export interface PoolAnime extends TitleEntry {
  anilistId: number;
  hints: string[];
  videoUrl: string;
}

// Daily #1 is the player's local calendar day of LAUNCH_DATE. Each local
// midnight starts a new Daily (Wordle-style), so everyone on the same
// calendar date gets the same anime.
export const LAUNCH_DATE = { year: 2026, month: 12, day: 22 };
export const DAILY_ROUNDS = 10;

// Each anime has three stages. A wrong guess or Skip moves to the next one,
// which plays more of the opening and unlocks a hint. Earlier = more points.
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

// The pool is in popularity order and split into three groups. Each day takes
// a few anime from every group, so no day is all famous or all obscure.
// `until` is where the group ends, as a share of the pool. The shares match
// the picks, so the groups run out at about the same time.
//
// Changing a seed or a group, or rebuilding dailyPool.json, reshuffles every
// future day's picks.
const POPULARITY_GROUPS = [
  { until: 0.4, picks: 4, seed: 0x41b1 }, // very popular
  { until: 0.8, picks: 4, seed: 0x41b4 }, // fairly popular
  { until: 1, picks: 2, seed: 0x41b3 }, // lesser known
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Counts whole local calendar days. Using Date.UTC on the local Y/M/D parts
// means DST shifts (23- or 25-hour days) can't skew the count.
function dayIndex(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);
}

const LAUNCH_INDEX = Math.floor(
  Date.UTC(LAUNCH_DATE.year, LAUNCH_DATE.month - 1, LAUNCH_DATE.day) / MS_PER_DAY
);

export function getDailyNumber(date: Date): number {
  return dayIndex(date) - LAUNCH_INDEX + 1;
}

// The Daily of that week's Monday, or Daily #1 in the week of the launch.
export function getWeekStart(dailyNumber: number): number {
  const day = LAUNCH_INDEX + dailyNumber - 1;
  const daysSinceMonday = (day + 3) % 7; // day 0 was Thursday, 1 January 1970
  return Math.max(1, dailyNumber - daysSinceMonday);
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

// Each group's pool positions in a fixed shuffled order. Computed once per
// pool object.
const orders = new WeakMap<PoolAnime[], number[][]>();
function shuffledGroups(pool: PoolAnime[]): number[][] {
  const known = orders.get(pool);
  if (known) return known;

  let start = 0;
  const groups = POPULARITY_GROUPS.map(({ until, seed }) => {
    const end = Math.round(pool.length * until);
    const positions = Array.from({ length: end - start }, (_, i) => start + i);
    start = end;

    const random = mulberry32(seed);
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    return positions;
  });
  orders.set(pool, groups);
  return groups;
}

// One day's anime in play order, most popular first. Each day takes the next
// few from every group, so nothing repeats until a group runs out, then that
// group starts over.
export function getDailyAnime(pool: PoolAnime[], dailyNumber: number): PoolAnime[] {
  return shuffledGroups(pool)
    .flatMap((group, g) => {
      const { picks } = POPULARITY_GROUPS[g];
      const start = (dailyNumber - 1) * picks;
      return Array.from({ length: picks }, (_, k) => {
        const position = (((start + k) % group.length) + group.length) % group.length;
        return group[position];
      });
    })
    .sort((a, b) => a - b)
    .map((position) => pool[position]);
}

// Milliseconds until the next local midnight (the next Daily).
export function msUntilNextDaily(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}

// Titles matching a partial guess, for instant autocomplete in the Daily.
// Matches any accepted answer but shows the display title. Compares the same
// way guesses are judged, so "hells paradise" finds "Hell's Paradise".
export function searchTitles(
  titles: TitleEntry[],
  query: string,
  limit = 5
): { mal_id: number | null; title: string }[] {
  const q = normalizeTitle(query);
  if (!q) return [];
  const startsWithQuery = (entry: TitleEntry) => (normalizeTitle(entry.title).startsWith(q) ? 0 : 1);
  return titles
    .filter((entry) => entry.answers.some((answer) => normalizeTitle(answer).includes(q)))
    .sort((a, b) => startsWithQuery(a) - startsWithQuery(b))
    .slice(0, limit)
    .map((entry) => ({ mal_id: entry.malId, title: entry.title }));
}
