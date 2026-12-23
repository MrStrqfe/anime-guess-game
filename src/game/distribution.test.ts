import { expect, test } from "vitest";
import { summarize } from "./distribution";

// `count` results that all have the same points.
const results = (count: number, points: number) => Array<number>(count).fill(points);

test("each bar covers a tenth of the points, and a perfect score is in the last one", () => {
  const chart = summarize([0, 99, 100, 899, 900, 1000], 100, 1000);
  expect(chart.bars).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 1, 2]);
  expect(chart).toMatchObject({ players: 6, score: 100, mine: 1, max: 1000 });
  expect(summarize([1000], 1000, 1000).mine).toBe(9);
});

test("bars stretch to the week's maximum", () => {
  expect(summarize([2430, 299, 300, 3000], 2430, 3000).bars).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 1, 1]);
});

test("a single result still gets a chart", () => {
  expect(summarize([460], 460, 1000)).toEqual({
    players: 1,
    bars: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    score: 460,
    mine: 4,
    max: 1000,
    beat: null,
  });
});

test("the percentage needs 20 results", () => {
  expect(summarize([...results(18, 100), 500], 500, 1000).beat).toBeNull();
  expect(summarize([...results(19, 100), 500], 500, 1000).beat).toBe(100);
});

test("the percentage counts only lower scores, out of everyone else, rounded down", () => {
  const scores = [...results(10, 100), ...results(4, 500), ...results(6, 900)]; // 500 is mine and three ties
  expect(summarize(scores, 500, 1000).beat).toBe(52); // 10 of 19 = 52.6
});

test("beating nobody shows no percentage", () => {
  expect(summarize([0, ...results(19, 500)], 0, 1000).beat).toBeNull();
  expect(summarize(results(20, 500), 500, 1000).beat).toBeNull();
  expect(summarize([10, ...results(1, 0), ...results(150, 500)], 10, 1000).beat).toBeNull(); // 0.6%
});
