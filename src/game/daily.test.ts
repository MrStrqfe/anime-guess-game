import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  getDailyAnime,
  getPuzzleNumber,
  MAX_DAILY_POINTS,
  msUntilNextPuzzle,
  pointsFor,
  searchPool,
  stageIndex,
  stageLimit,
  type PoolAnime,
} from "./daily";

const pool: PoolAnime[] = JSON.parse(readFileSync("public/data/dailyPool.json", "utf8"));
const titles = (n: number) => getDailyAnime(pool, n).map((anime) => anime.title);

test("picks match the live site", () => {
  expect(titles(1)).toEqual(["BLUE LOCK", "Kabaneri of the Iron Fortress", "Wistoria: Wand and Sword"]);
  expect(titles(45)).toEqual(["Akashic Records of Bastard Magic Instructor", "Monster", "Attack on Titan"]);
  expect(titles(111)).toEqual(["DRIFTERS", "Fullmetal Alchemist", "BLUE LOCK"]); // pool wraps round
});

test("the number follows the local calendar date", () => {
  expect(getPuzzleNumber(new Date(2026, 10, 8, 0, 0))).toBe(1);
  expect(getPuzzleNumber(new Date(2026, 11, 22, 23, 59))).toBe(45);
  expect(getPuzzleNumber(new Date(2026, 11, 23, 0, 0))).toBe(46);
});

// Run with TZ=America/Edmonton so March 2027 really contains a clock change.
test("clock changes never skip or repeat a day", () => {
  const n = (day: number) => getPuzzleNumber(new Date(2027, 2, day, 12));
  for (let day = 2; day <= 31; day++) expect(n(day) - n(day - 1)).toBe(1);
});

test("the countdown runs to the next local midnight", () => {
  expect(msUntilNextPuzzle(new Date(2026, 11, 22, 23, 59, 30))).toBe(30_000);
});

test("each stage is worth fewer points, and a miss is worth none", () => {
  expect(pointsFor([1, 2, 3])).toBe(190);
  expect(pointsFor([0, 0, 0])).toBe(0);
  expect(MAX_DAILY_POINTS).toBe(300);
});

test("each miss unlocks a longer stage", () => {
  expect([3, 2, 1].map(stageIndex)).toEqual([0, 1, 2]);
  expect([3, 2, 1].map(stageLimit)).toEqual([8, 30, 60]);
  expect(stageLimit(0)).toBe(60); // round over
});

test("title search looks at every accepted answer but shows the display title", () => {
  const results = searchPool(pool, "shingeki no kyojin").map((result) => result.title);
  expect(results).toContain("Attack on Titan");
});

test("title search puts titles that start with the query first", () => {
  const anime = (title: string): PoolAnime => ({
    anilistId: 1, malId: null, title, answers: [title], hints: [], videoUrl: title,
  });
  const small = [anime("The Blue Sky"), anime("Blue Lock")];
  expect(searchPool(small, "blue").map((result) => result.title)).toEqual(["Blue Lock", "The Blue Sky"]);
});
