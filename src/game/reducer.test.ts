import { expect, test } from "vitest";
import {
  initialState,
  reducer,
  TOTAL_QUESTIONS,
  type ClipMap,
  type GameAction,
  type GameState,
} from "./reducer";

const clips: ClipMap = {
  a: { answers: ["Anime A"] },
  b: { answers: ["Anime B"] },
  c: { answers: ["Anime C"] },
};
const MISS: GameAction = { type: "SUBMIT_INCORRECT_RETRY" };
const FINAL_MISS: GameAction = { type: "SUBMIT_INCORRECT_FINAL" };
const CORRECT: GameAction = { type: "SUBMIT_CORRECT" };
const CONTINUE: GameAction = { type: "CONTINUE" };

const run = (state: GameState, ...actions: GameAction[]) => actions.reduce(reducer, state);
const daily = (progress: { attempts?: (0 | 1 | 2 | 3)[]; remainingGuesses?: number } = {}) =>
  reducer(initialState, { type: "START_DAILY", videoClips: clips, puzzleNumber: 45, ...progress });

test("solving on each stage scores 100, 60 and 30", () => {
  const first = run(daily(), CORRECT);
  expect(first.score).toBe(100);
  const second = run(first, CONTINUE, MISS, CORRECT);
  expect(second.score).toBe(160);
  const third = run(second, CONTINUE, MISS, MISS, CORRECT);
  expect(third.score).toBe(190);
  expect(third.roundAttempts).toEqual([1, 2, 3]);
});

test("three misses reveal the answer and record 0", () => {
  const state = run(daily(), MISS, MISS, FINAL_MISS);
  expect(state.revealed).toBe(true);
  expect(state.remainingGuesses).toBe(0);
  expect(state.roundAttempts).toEqual([0]);
  expect(state.score).toBe(0);
});

test("resuming keeps spent guesses", () => {
  const state = daily({ attempts: [1], remainingGuesses: 1 });
  expect(state.currentClipUrl).toBe("b");
  expect(state.remainingGuesses).toBe(1);
  expect(state.score).toBe(100);
});

test("resuming with a nonsense guess count starts the round fresh", () => {
  expect(daily({ attempts: [1], remainingGuesses: 99 }).remainingGuesses).toBe(3);
  expect(daily({ attempts: [1], remainingGuesses: 0 }).remainingGuesses).toBe(3);
});

test("resuming a finished Daily opens the results", () => {
  const state = daily({ attempts: [1, 0, 2] });
  expect(state.phase).toBe("gameOver");
  expect(state.score).toBe(160);
});

test("Daily clips keep their order, then the game ends", () => {
  let state = daily();
  const played: string[] = [];
  while (state.phase === "playing") {
    played.push(state.currentClipUrl);
    state = run(state, CORRECT, CONTINUE);
  }
  expect(played).toEqual(["a", "b", "c"]);
  expect(state.phase).toBe("gameOver");
});

test("a new round starts with full guesses, hidden, and an empty input", () => {
  const state = run(daily(), MISS, { type: "SET_GUESS", value: "anime a" }, CORRECT, CONTINUE);
  expect(state).toMatchObject({ remainingGuesses: 3, revealed: false, guessValue: "", roundResult: null });
});

test("Practice scores one point a round and never repeats a clip", () => {
  const many: ClipMap = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`clip${i}`, { answers: [`Anime ${i}`] }])
  );
  let state = reducer(initialState, { type: "START_GAME", videoClips: many });
  while (state.phase === "playing") state = run(state, CORRECT, CONTINUE);
  expect(state.score).toBe(TOTAL_QUESTIONS);
  expect(state.usedClips).toHaveLength(TOTAL_QUESTIONS);
  expect(new Set(state.usedClips).size).toBe(TOTAL_QUESTIONS);
});

test("Practice ends early when the clips run out", () => {
  let state = reducer(initialState, { type: "START_GAME", videoClips: clips });
  for (let i = 0; i < 3; i++) state = run(state, CORRECT, CONTINUE);
  expect(state.phase).toBe("gameOver");
  expect(state.questionsAnswered).toBe(3);
});

test("playing again clears the last game's score", () => {
  let state = reducer(initialState, { type: "START_GAME", videoClips: clips });
  state = run(state, CORRECT, { type: "PLAY_AGAIN" });
  expect(state).toMatchObject({ score: 0, questionsAnswered: 0, roundResults: [], phase: "playing" });
});

test("changing the clip source starts a fresh Practice game on those clips", () => {
  const online: ClipMap = { x: { answers: ["Anime X"], year: 2013 } };
  const state = run(daily(), CORRECT, {
    type: "SWITCH_SOURCE",
    videoClips: online,
    usingOnlineClips: true,
    year: 2013,
  });
  expect(state).toMatchObject({
    mode: "practice",
    score: 0,
    currentClipUrl: "x",
    selectedYear: 2013,
    usingOnlineClips: true,
  });
});

// Double-clicking Continue, or Enter while it has focus, sends it twice.
test("continuing twice moves on by only one round", () => {
  const state = run(daily(), CORRECT, CONTINUE, CONTINUE);
  expect(state.currentClipUrl).toBe("b");
  expect(state.usedClips).toEqual(["a", "b"]);
});
