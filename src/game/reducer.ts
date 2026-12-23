// The game's state machine. Practice is judged here in the browser. The Daily
// is judged by the server, so here it only shows what the server answered.
// Like the rest of src/game it has no browser or framework imports;
// useGameState connects it to React.
import { DAILY_ROUNDS, MAX_GUESSES, type Attempt } from "./daily";
import type { DailyView, GuessResult } from "./dailyView";

// Rounds in a Practice game.
export const TOTAL_QUESTIONS = 10;

export interface Clip {
  answers: string[]; // accepted titles; the first is the one shown
  quality?: string;
  year?: number | null;
}

// Practice clips by video URL.
export type ClipMap = Record<string, Clip>;

export interface GameState {
  phase: "intro" | "playing" | "gameOver";
  mode: "daily" | "practice";
  dailyView: DailyView | null; // the server's latest answer
  sending: boolean; // a Daily guess is on its way to the server
  hints: string[]; // Daily: the unlocked ones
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
  roundAttempts: Attempt[]; // Daily: guess number that got each anime (1-3), or 0 if missed
  guessValue: string;
  incorrectToastTrigger: number;
  lastMissSkipped: boolean; // daily: whether the last turn spent was a Skip
  validationTrigger: number;
}

export type GameAction =
  | { type: "START_GAME"; videoClips: ClipMap }
  | { type: "DAILY_LOADED"; view: DailyView }
  | { type: "DAILY_SENDING" }
  | { type: "DAILY_JUDGED"; result: GuessResult; skipped: boolean }
  | { type: "DAILY_SEND_FAILED" }
  | { type: "SWITCH_SOURCE"; videoClips: ClipMap; usingOnlineClips: boolean; year?: number | null }
  | { type: "SET_GUESS"; value: string }
  | { type: "SHOW_VALIDATION" }
  | { type: "SUBMIT_CORRECT" }
  | { type: "SUBMIT_INCORRECT_RETRY" }
  | { type: "SUBMIT_INCORRECT_FINAL" }
  | { type: "CONTINUE" }
  | { type: "PLAY_AGAIN" };

export const initialState: GameState = {
  phase: "intro",
  mode: "daily", // the app opens in daily mode
  dailyView: null,
  sending: false,
  hints: [],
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
  roundAttempts: [],
  guessValue: "",
  incorrectToastTrigger: 0,
  lastMissSkipped: false,
  validationTrigger: 0,
};

// Picks a random clip that hasn't been played yet this game. Returns null
// when every clip has been used, which ends the game early.
function pickNextClip(videoClips: ClipMap, usedClips: string[]): string | null {
  const unusedClips = Object.keys(videoClips).filter((url) => !usedClips.includes(url));
  if (unusedClips.length === 0) return null;
  return unusedClips[Math.floor(Math.random() * unusedClips.length)];
}

// Practice: sets up the next round. Picks a fresh clip, resets the per-round fields
// (guesses, input, reveal state), and marks the clip as used. If there are
// no clips left it flips the game into the gameOver phase instead.
// The clip after this one is picked now too (`upcomingClipUrl`) so the app
// can warm it up during the reveal sheet instead of preloading the library.
function startRound(state: GameState, videoClips: ClipMap, usedClips: string[]): GameState {
  const upcoming = state.upcomingClipUrl;
  const next =
    upcoming && videoClips[upcoming] && !usedClips.includes(upcoming)
      ? upcoming
      : pickNextClip(videoClips, usedClips);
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

  const nowUsed = [...usedClips, next];
  return {
    ...state,
    videoClips,
    usedClips: nowUsed,
    upcomingClipUrl: pickNextClip(videoClips, nowUsed),
    currentClipUrl: next,
    currentAcceptedAnswers: videoClips[next].answers,
    remainingGuesses: MAX_GUESSES,
    revealed: false,
    submitVisible: true,
    roundResult: null,
    guessValue: "",
  };
}

// Practice: the fields every new game starts with.
const NEW_PRACTICE_GAME = {
  mode: "practice",
  phase: "playing",
  totalQuestions: TOTAL_QUESTIONS,
  score: 0,
  questionsAnswered: 0,
  roundAttempts: [],
  hints: [],
  sending: false,
  lastMissSkipped: false,
} satisfies Partial<GameState>;

// Daily: shows exactly what the server says, whatever was on screen before.
function showDaily(state: GameState, view: DailyView): GameState {
  const { attempts, current } = view;
  // Once finished there is no next clip, so the last one stays behind the results.
  const lastClipUrl = state.mode === "daily" ? state.currentClipUrl : "";
  return {
    ...state,
    mode: "daily",
    phase: view.finished ? "gameOver" : "playing",
    dailyView: view,
    sending: false,
    totalQuestions: DAILY_ROUNDS,
    score: view.points,
    questionsAnswered: attempts.length,
    roundAttempts: attempts,
    usingOnlineClips: false,
    selectedYear: null,
    currentClipUrl: current?.clipUrl ?? lastClipUrl,
    upcomingClipUrl: null,
    currentAcceptedAnswers: [],
    hints: current?.hints ?? [],
    remainingGuesses: current?.remainingGuesses ?? MAX_GUESSES,
    revealed: view.finished,
    submitVisible: !view.finished,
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
          ...NEW_PRACTICE_GAME,
          usingOnlineClips: false,
          selectedYear: null,
        },
        action.videoClips,
        []
      );
    }
    case "DAILY_LOADED": {
      return showDaily(state, action.view);
    }
    case "DAILY_SENDING": {
      return { ...state, sending: true };
    }
    // `sending` is false if the player left the Daily, or it was loaded
    // again, while the guess was on its way. Then what's on screen stands.
    case "DAILY_JUDGED": {
      if (!state.sending) return state;
      const { status, view } = action.result;
      if (status === "stale") return showDaily(state, view);
      if (status === "miss") {
        return {
          ...showDaily(state, view),
          incorrectToastTrigger: state.incorrectToastTrigger + 1,
          lastMissSkipped: action.skipped,
        };
      }
      // The round is over. The view is already about the next anime, so keep
      // it for CONTINUE and stay on this clip while its title is shown.
      const correct = status === "correct";
      return {
        ...state,
        dailyView: view,
        sending: false,
        revealed: true,
        submitVisible: false,
        score: view.points,
        questionsAnswered: view.attempts.length,
        roundAttempts: view.attempts,
        remainingGuesses: correct ? state.remainingGuesses : 0,
        roundResult: { correct },
        currentAcceptedAnswers: view.titles.slice(-1),
        upcomingClipUrl: view.current?.clipUrl ?? null,
      };
    }
    case "DAILY_SEND_FAILED": {
      return state.sending ? { ...state, sending: false } : state;
    }
    case "SWITCH_SOURCE": {
      return startRound(
        {
          ...state,
          ...NEW_PRACTICE_GAME,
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
      return {
        ...state,
        revealed: true,
        score: state.score + 1,
        questionsAnswered: state.questionsAnswered + 1,
        submitVisible: false,
        roundResult: { correct: true },
      };
    }
    case "SUBMIT_INCORRECT_RETRY": {
      return {
        ...state,
        remainingGuesses: state.remainingGuesses - 1,
        incorrectToastTrigger: state.incorrectToastTrigger + 1,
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
      };
    }
    case "CONTINUE": {
      // Only a finished round can be continued. A second Continue (say, a
      // double-click during the transition) would otherwise skip a round.
      if (state.phase !== "playing" || !state.revealed) return state;
      if (state.mode === "daily") {
        return state.dailyView ? showDaily(state, state.dailyView) : state;
      }
      if (state.questionsAnswered >= state.totalQuestions) {
        return { ...state, phase: "gameOver", roundResult: null };
      }
      return startRound(state, state.videoClips, state.usedClips);
    }
    case "PLAY_AGAIN": {
      return startRound(
        {
          ...state,
          ...NEW_PRACTICE_GAME,
        },
        state.videoClips,
        []
      );
    }
    default:
      return state;
  }
}
