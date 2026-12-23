// The game's state machine, for both Daily and Practice. Like the rest of
// src/game it has no browser or framework imports; useGameState connects it
// to React.
import { DAILY_ROUNDS, MAX_GUESSES, STAGE_POINTS, pointsFor, type Attempt } from "./daily";

// Rounds in a Practice game.
export const TOTAL_QUESTIONS = 10;

export interface Clip {
  answers: string[]; // accepted titles; the first is the one shown
  hints?: string[]; // daily only
  quality?: string;
  year?: number | null;
}

// Clips by video URL. Daily plays them in this order.
export type ClipMap = Record<string, Clip>;

export interface GameState {
  phase: "intro" | "playing" | "gameOver";
  mode: "daily" | "practice";
  puzzleNumber: number | null; // daily only
  totalQuestions: number;
  score: number;
  questionsAnswered: number;
  usedClips: string[];
  videoClips: ClipMap;
  usingOnlineClips: boolean;
  selectedYear: number | null; // null = all years (any clip source)
  currentClipUrl: string;
  upcomingClipUrl: string | null; // the next round's clip, warmed up during the reveal
  currentAcceptedAnswers: string[];
  remainingGuesses: number;
  revealed: boolean;
  submitVisible: boolean;
  roundResult: { correct: boolean } | null;
  roundResults: boolean[]; // per-round correctness for the current game, in order
  roundAttempts: Attempt[]; // per round: guess number that got it (1-3), or 0 if missed
  guessValue: string;
  incorrectToastTrigger: number;
  lastMissSkipped: boolean; // daily: whether the last turn spent was a Skip
  validationTrigger: number;
}

export type GameAction =
  | { type: "START_GAME"; videoClips: ClipMap }
  | {
      type: "START_DAILY";
      videoClips: ClipMap;
      puzzleNumber: number;
      attempts?: Attempt[];
      remainingGuesses?: number;
    }
  | { type: "SWITCH_SOURCE"; videoClips: ClipMap; usingOnlineClips: boolean; year?: number | null }
  | { type: "SET_GUESS"; value: string }
  | { type: "SHOW_VALIDATION" }
  | { type: "SUBMIT_CORRECT" }
  | { type: "SUBMIT_INCORRECT_RETRY"; skipped?: boolean }
  | { type: "SUBMIT_INCORRECT_FINAL"; skipped?: boolean }
  | { type: "CONTINUE" }
  | { type: "PLAY_AGAIN" };

export const initialState: GameState = {
  phase: "intro",
  mode: "daily", // the app opens in daily mode
  puzzleNumber: null,
  totalQuestions: DAILY_ROUNDS,
  score: 0,
  questionsAnswered: 0,
  usedClips: [],
  videoClips: {},
  usingOnlineClips: false,
  selectedYear: null,
  currentClipUrl: "",
  upcomingClipUrl: null,
  currentAcceptedAnswers: [],
  remainingGuesses: MAX_GUESSES,
  revealed: false,
  submitVisible: true,
  roundResult: null,
  roundResults: [],
  roundAttempts: [],
  guessValue: "",
  incorrectToastTrigger: 0,
  lastMissSkipped: false,
  validationTrigger: 0,
};

// Picks a clip that hasn't been played yet this game: random in practice,
// in listed order in daily mode (the daily's anime have a fixed order).
// Returns null when every clip has been used, which ends the game early.
function pickNextClip(
  videoClips: ClipMap,
  usedClips: string[],
  ordered = false
): { url: string; answers: string[] } | null {
  const clipUrls = Object.keys(videoClips);
  const unusedClips = clipUrls.filter((url) => !usedClips.includes(url));
  if (unusedClips.length === 0) return null;

  const url = ordered
    ? unusedClips[0]
    : unusedClips[Math.floor(Math.random() * unusedClips.length)];
  return { url, answers: videoClips[url].answers };
}

// Sets up the next round: picks a fresh clip, resets the per-round fields
// (guesses, input, reveal state), and marks the clip as used. If there are
// no clips left it flips the game into the gameOver phase instead.
// The clip after this one is picked now too (`upcomingClipUrl`) so the app
// can warm it up during the reveal sheet instead of preloading the library.
function startRound(state: GameState, videoClips: ClipMap, usedClips: string[]): GameState {
  const ordered = state.mode === "daily";
  // Daily order is fixed, so recompute it (a resumed daily could otherwise
  // inherit a stale pick and skip a round); practice reuses the random pick.
  const upcoming = ordered ? null : state.upcomingClipUrl;
  const next =
    upcoming && videoClips[upcoming] && !usedClips.includes(upcoming)
      ? { url: upcoming, answers: videoClips[upcoming].answers }
      : pickNextClip(videoClips, usedClips, ordered);
  if (!next) {
    return {
      ...state,
      videoClips,
      usedClips,
      phase: "gameOver",
      submitVisible: false,
      roundResult: null,
      upcomingClipUrl: null,
    };
  }

  const nowUsed = [...usedClips, next.url];
  return {
    ...state,
    videoClips,
    usedClips: nowUsed,
    upcomingClipUrl: pickNextClip(videoClips, nowUsed, ordered)?.url ?? null,
    currentClipUrl: next.url,
    currentAcceptedAnswers: next.answers,
    remainingGuesses: MAX_GUESSES,
    revealed: false,
    submitVisible: true,
    roundResult: null,
    guessValue: "",
  };
}

// Central game state machine. Every gameplay event (starting a game,
// submitting a guess, moving to the next round, ...) is an action handled
// here, so all the rules live in one place instead of scattered across
// components.
export function reducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "START_GAME": {
      return startRound(
        {
          ...state,
          mode: "practice",
          puzzleNumber: null,
          totalQuestions: TOTAL_QUESTIONS,
          score: 0,
          questionsAnswered: 0,
          roundResults: [],
          roundAttempts: [],
          usingOnlineClips: false,
          selectedYear: null,
          phase: "playing",
        },
        action.videoClips,
        []
      );
    }
    // Starts (or resumes) today's daily. `attempts` is the saved per-round
    // progress and `remainingGuesses` the guesses left on the round in play,
    // so a refresh can't hand out fresh guesses.
    case "START_DAILY": {
      const { videoClips, puzzleNumber, attempts = [], remainingGuesses } = action;
      const urls = Object.keys(videoClips);
      const usedClips = urls.slice(0, attempts.length);
      const score = pointsFor(attempts);
      const base: GameState = {
        ...state,
        mode: "daily",
        puzzleNumber,
        totalQuestions: urls.length,
        score,
        questionsAnswered: attempts.length,
        roundResults: attempts.map((a) => a > 0),
        roundAttempts: attempts,
        usingOnlineClips: false,
        selectedYear: null,
        phase: "playing",
      };

      // Already finished today: land on the results with the last clip shown.
      if (attempts.length >= urls.length) {
        const lastUrl = urls[urls.length - 1];
        return {
          ...base,
          videoClips,
          usedClips: urls,
          phase: "gameOver",
          currentClipUrl: lastUrl,
          currentAcceptedAnswers: videoClips[lastUrl].answers,
          revealed: true,
          submitVisible: false,
          roundResult: null,
          guessValue: "",
        };
      }

      const next = startRound(base, videoClips, usedClips);
      return remainingGuesses && remainingGuesses > 0 && remainingGuesses <= MAX_GUESSES
        ? { ...next, remainingGuesses }
        : next;
    }
    case "SWITCH_SOURCE": {
      return startRound(
        {
          ...state,
          mode: "practice",
          puzzleNumber: null,
          totalQuestions: TOTAL_QUESTIONS,
          score: 0,
          questionsAnswered: 0,
          roundResults: [],
          roundAttempts: [],
          usingOnlineClips: action.usingOnlineClips,
          selectedYear: action.year ?? null,
        },
        action.videoClips,
        []
      );
    }
    case "SET_GUESS": {
      return { ...state, guessValue: action.value };
    }
    case "SHOW_VALIDATION": {
      return { ...state, validationTrigger: state.validationTrigger + 1 };
    }
    case "SUBMIT_CORRECT": {
      // Daily scores by stage (100 / 60 / 30); practice is 1 point a round.
      const attempt = (MAX_GUESSES - state.remainingGuesses + 1) as Attempt;
      return {
        ...state,
        revealed: true,
        score: state.score + (state.mode === "daily" ? STAGE_POINTS[attempt] : 1),
        questionsAnswered: state.questionsAnswered + 1,
        submitVisible: false,
        roundResult: { correct: true },
        roundResults: [...state.roundResults, true],
        roundAttempts: [...state.roundAttempts, attempt],
      };
    }
    case "SUBMIT_INCORRECT_RETRY": {
      return {
        ...state,
        remainingGuesses: state.remainingGuesses - 1,
        incorrectToastTrigger: state.incorrectToastTrigger + 1,
        lastMissSkipped: Boolean(action.skipped),
        guessValue: "",
      };
    }
    case "SUBMIT_INCORRECT_FINAL": {
      return {
        ...state,
        remainingGuesses: 0,
        revealed: true,
        questionsAnswered: state.questionsAnswered + 1,
        submitVisible: false,
        roundResult: { correct: false },
        roundResults: [...state.roundResults, false],
        roundAttempts: [...state.roundAttempts, 0],
      };
    }
    case "CONTINUE": {
      // Only a finished round can be continued. A second Continue (say, a
      // double-click during the transition) would otherwise skip a round.
      if (state.phase !== "playing" || !state.revealed) return state;
      if (state.questionsAnswered >= state.totalQuestions) {
        return { ...state, phase: "gameOver", roundResult: null };
      }
      return startRound(state, state.videoClips, state.usedClips);
    }
    case "PLAY_AGAIN": {
      return startRound(
        {
          ...state,
          score: 0,
          questionsAnswered: 0,
          roundResults: [],
          roundAttempts: [],
          phase: "playing",
        },
        state.videoClips,
        []
      );
    }
    default:
      return state;
  }
}
