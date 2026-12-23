// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { currentStreak, loadProgress, loadStreak, recordFinished, saveProgress } from "./dailyProgress";

beforeEach(() => localStorage.clear());

test("finishing consecutive Dailies extends the Streak", () => {
  recordFinished(5, [1, 0, 2]);
  expect(recordFinished(6, [0, 0, 0])).toMatchObject({ current: 2, longest: 2 });
});

test("missing a day restarts the Streak but keeps the longest", () => {
  recordFinished(5, [1, 1, 1]);
  recordFinished(6, [1, 1, 1]);
  expect(recordFinished(8, [1, 1, 1])).toMatchObject({ current: 1, longest: 2 });
});

test("recording the same Daily twice counts once", () => {
  recordFinished(5, [1, 1, 1]);
  expect(recordFinished(5, [1, 1, 1])).toMatchObject({ played: 1, current: 1 });
});

test("a Streak lasts through the next day, then lapses", () => {
  recordFinished(5, [1, 1, 1]);
  expect(currentStreak(loadStreak(), 6)).toBe(1);
  expect(currentStreak(loadStreak(), 7)).toBe(0);
});

test("progress is restored, and a week-old Daily is cleaned up", () => {
  saveProgress(1, { attempts: [1], remainingGuesses: 3 });
  saveProgress(9, { attempts: [2, 0], remainingGuesses: 1 });
  expect(loadProgress(9)).toEqual({ attempts: [2, 0], remainingGuesses: 1 });
  expect(loadProgress(1)).toBeNull();
});

test("damaged saved progress is ignored", () => {
  localStorage.setItem("daily-5", "{not json");
  localStorage.setItem("daily-6", '{"attempts":"oops"}');
  expect(loadProgress(5)).toBeNull();
  expect(loadProgress(6)).toBeNull();
});
