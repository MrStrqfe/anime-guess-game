import { expect, test } from "vitest";
import type { DailyView, GuessResult } from "./dailyView";
import {
  initialState,
  reducer,
  TOTAL_QUESTIONS,
  type ClipMap,
  type GameAction,
  type GameState,
} from "./reducer";

const MISS: GameAction = { type: "SUBMIT_INCORRECT_RETRY" };
const FINAL_MISS: GameAction = { type: "SUBMIT_INCORRECT_FINAL" };
const CORRECT: GameAction = { type: "SUBMIT_CORRECT" };
const CONTINUE: GameAction = { type: "CONTINUE" };
const SENDING: GameAction = { type: "DAILY_SENDING" };

const run = (state: GameState, ...actions: GameAction[]) => actions.reduce(reducer, state);

// ---- Daily: the server judges, the reducer shows ----

const view = (changes: Partial<DailyView> = {}): DailyView => ({
  dailyNumber: 7,
  attempts: [],
  titles: [],
  points: 0,
  finished: false,
  current: { clipUrl: "clip0", hints: [], remainingGuesses: 3 },
  streak: { current: 0, longest: 0 },
  ...changes,
});
const clip = (n: number, remainingGuesses = 3, hints: string[] = []) => ({
  clipUrl: `clip${n}`,
  hints,
  remainingGuesses,
});
const load = (changes?: Partial<DailyView>) =>
  reducer(initialState, { type: "DAILY_LOADED", view: view(changes) });
const judged = (status: GuessResult["status"], changes: Partial<DailyView>, skipped = false): GameAction => ({
  type: "DAILY_JUDGED",
  result: { status, view: view(changes) },
  skipped,
});
const solvedFirst = judged("correct", { attempts: [1], titles: ["Anime 0"], points: 100, current: clip(1) });

test("loading a Daily partway shows the right round, score and hints", () => {
  const state = load({ attempts: [1, 0], titles: ["A", "B"], points: 100, current: clip(2, 2, ["hint"]) });
  expect(state).toMatchObject({
    phase: "playing",
    mode: "daily",
    score: 100,
    questionsAnswered: 2,
    totalQuestions: 10,
    currentClipUrl: "clip2",
    remainingGuesses: 2,
    hints: ["hint"],
    revealed: false,
  });
});

test("loading a finished Daily opens the results", () => {
  const state = load({ attempts: Array(10).fill(1), points: 1000, finished: true, current: null });
  expect(state).toMatchObject({ phase: "gameOver", score: 1000, submitVisible: false });
});

test("a miss unlocks the next stage and clears the guess", () => {
  const typed = run(load(), { type: "SET_GUESS", value: "wrong" }, SENDING);
  expect(typed).toMatchObject({ sending: true, guessValue: "wrong", remainingGuesses: 3 });
  const state = run(typed, judged("miss", { current: clip(0, 2, ["hint"]) }));
  expect(state).toMatchObject({
    sending: false,
    guessValue: "",
    remainingGuesses: 2,
    hints: ["hint"],
    lastMissSkipped: false,
    incorrectToastTrigger: 1,
  });
  expect(run(state, SENDING, judged("miss", { current: clip(0, 1) }, true)).lastMissSkipped).toBe(true);
});

test("a reveal waits for Continue before showing the next anime", () => {
  const revealed = run(load(), SENDING, solvedFirst);
  expect(revealed).toMatchObject({
    phase: "playing",
    revealed: true,
    roundResult: { correct: true },
    currentAcceptedAnswers: ["Anime 0"],
    currentClipUrl: "clip0",
    upcomingClipUrl: "clip1",
    score: 100,
    questionsAnswered: 1,
  });
  const next = run(revealed, CONTINUE);
  expect(next).toMatchObject({ revealed: false, roundResult: null, currentClipUrl: "clip1", remainingGuesses: 3 });
  expect(run(next, CONTINUE)).toBe(next); // a double-click changes nothing
});

test("running out of guesses reveals the title", () => {
  const missed = judged("revealed", { attempts: [0], titles: ["Anime 0"], current: clip(1) });
  expect(run(load({ current: clip(0, 1) }), SENDING, missed)).toMatchObject({
    revealed: true,
    remainingGuesses: 0,
    roundResult: { correct: false },
    currentAcceptedAnswers: ["Anime 0"],
    score: 0,
  });
});

test("the tenth Continue opens the results", () => {
  const nine = load({ attempts: Array(9).fill(1), points: 900, current: clip(9) });
  const last = run(
    nine,
    SENDING,
    judged("correct", { attempts: Array(10).fill(1), titles: ["J"], points: 1000, finished: true, current: null })
  );
  expect(last.phase).toBe("playing");
  expect(run(last, CONTINUE)).toMatchObject({ phase: "gameOver", score: 1000, currentClipUrl: "clip9" });
});

test("a guess that could not be sent keeps the text and the guesses", () => {
  const state = run(load(), { type: "SET_GUESS", value: "monster" }, SENDING, { type: "DAILY_SEND_FAILED" });
  expect(state).toMatchObject({ sending: false, guessValue: "monster", remainingGuesses: 3, revealed: false });
});

test("when another tab got ahead, its progress is shown at once", () => {
  const state = run(load(), SENDING, judged("stale", { attempts: [1, 1], points: 200, current: clip(2) }));
  expect(state).toMatchObject({ currentClipUrl: "clip2", score: 200, revealed: false, sending: false });
});

test("a result that arrives after switching to Practice is ignored", () => {
  const practice = run(load(), SENDING, { type: "START_GAME", videoClips: { a: { answers: ["A"] } } });
  expect(practice.sending).toBe(false);
  expect(run(practice, solvedFirst)).toBe(practice);
  expect(run(practice, { type: "DAILY_SEND_FAILED" })).toBe(practice);
});

// ---- Practice: judged in the browser ----

const clips: ClipMap = {
  a: { answers: ["Anime A"] },
  b: { answers: ["Anime B"] },
  c: { answers: ["Anime C"] },
};
const practice = (videoClips = clips) => reducer(initialState, { type: "START_GAME", videoClips });

test("three misses reveal the answer and score nothing", () => {
  const state = run(practice(), MISS, MISS, FINAL_MISS);
  expect(state).toMatchObject({ revealed: true, remainingGuesses: 0, score: 0, roundResult: { correct: false } });
});

test("a new round starts with full guesses, hidden, and an empty input", () => {
  const state = run(practice(), MISS, { type: "SET_GUESS", value: "anime a" }, CORRECT, CONTINUE);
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
  expect(state).toMatchObject({ score: 0, questionsAnswered: 0, phase: "playing" });
});

test("changing the clip source starts a fresh Practice game on those clips", () => {
  const online: ClipMap = { x: { answers: ["Anime X"], year: 2013 } };
  const state = run(load(), {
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
  const state = run(practice(), CORRECT, CONTINUE, CONTINUE);
  expect(state.usedClips).toHaveLength(2);
});
