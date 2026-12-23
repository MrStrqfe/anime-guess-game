// What the server and the browser say to each other about a Daily.
import type { Attempt } from "./daily";

// Everything the player is allowed to see. Titles that haven't been answered,
// future anime and locked hints are never in here.
export interface DailyView {
  dailyNumber: number;
  attempts: Attempt[]; // one per finished anime
  titles: string[]; // their titles, in the same order
  points: number;
  finished: boolean;
  current: { clipUrl: string; hints: string[]; remainingGuesses: number } | null; // null once finished
  streak: { current: number; longest: number };
}

// `round` and `remainingGuesses` say which turn the guess is for, so one that
// arrives twice is only judged once.
export interface GuessInput {
  dailyNumber: number;
  round: number;
  remainingGuesses: number;
  guess: string | null; // null = Skip
}

export interface GuessResult {
  // "revealed": that was the last guess for this anime, and it was wrong.
  // "stale": not the turn the player is on, so nothing was judged.
  status: "correct" | "miss" | "revealed" | "stale";
  view: DailyView;
}

// An Account's results over every Finished Daily.
export interface DailyStats {
  played: number;
  best: number; // points
  average: number; // points, rounded
  perfect: number; // Dailies with full marks
  streak: { current: number; longest: number };
}
