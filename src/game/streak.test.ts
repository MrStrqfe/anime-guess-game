import { expect, test } from "vitest";
import { getStreak } from "./streak";

test("no finished Dailies means no streak", () => {
  expect(getStreak([], 5)).toEqual({ current: 0, longest: 0 });
});

test("a streak stays alive until a whole day is missed", () => {
  expect(getStreak([1, 2, 3], 3)).toEqual({ current: 3, longest: 3 });
  expect(getStreak([1, 2, 3], 4)).toEqual({ current: 3, longest: 3 }); // today not played yet
  expect(getStreak([1, 2, 3], 5)).toEqual({ current: 0, longest: 3 });
});

test("a missed day starts the streak again", () => {
  expect(getStreak([1, 2, 4], 4)).toEqual({ current: 1, longest: 2 });
});

test("the order the Dailies arrive in does not matter", () => {
  expect(getStreak([3, 1, 2], 3)).toEqual({ current: 3, longest: 3 });
});
