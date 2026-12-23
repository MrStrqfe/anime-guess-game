import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  getDailyAnime,
  getDailyNumber,
  getWeekStart,
  LAUNCH_DATE,
  MAX_DAILY_POINTS,
  msUntilNextDaily,
  pointsFor,
  searchTitles,
  stageIndex,
  stageLimit,
  type PoolAnime,
  type TitleEntry,
} from "./daily";
import { normalizeTitle } from "./titles";

const pool: PoolAnime[] = JSON.parse(readFileSync("src/server/dailyPool.json", "utf8"));
const positions = (n: number) => getDailyAnime(pool, n).map((anime) => pool.indexOf(anime));
const days = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

test("each day has 4, 4 and 2 from the three popularity groups", () => {
  const secondGroup = Math.round(pool.length * 0.4);
  const thirdGroup = Math.round(pool.length * 0.8);
  for (const day of days(200)) {
    const picks = positions(day);
    expect(new Set(picks).size).toBe(10);
    expect(picks.filter((i) => i < secondGroup)).toHaveLength(4);
    expect(picks.filter((i) => i >= secondGroup && i < thirdGroup)).toHaveLength(4);
    expect(picks.filter((i) => i >= thirdGroup)).toHaveLength(2);
  }
});

test("the most popular anime comes first", () => {
  for (const day of days(200)) {
    const picks = positions(day);
    expect(picks).toEqual([...picks].sort((a, b) => a - b));
  }
});

test("no anime repeats within 69 days", () => {
  const picks = days(69).flatMap(positions);
  expect(new Set(picks).size).toBe(690);
});

// "Fruits Basket" and "Fruits Basket (2019)" are both in the pool.
test("a show and its remake never share a day", () => {
  for (const day of days(69)) {
    const names = getDailyAnime(pool, day).map((anime) => normalizeTitle(anime.title.replace(/\(\d{4}\).*$/, "")));
    expect(new Set(names).size, `Daily #${day}`).toBe(10);
  }
});

// Changing the pool, seeds or groups changes every player's Dailies, so this
// should only ever fail on purpose.
test("picks are the same every time", () => {
  const titles = (n: number) => getDailyAnime(pool, n).map((anime) => anime.title);
  expect(titles(1)).toMatchInlineSnapshot(`
    [
      "Your lie in April",
      "Fruits Basket (2019)",
      "Moriarty the Patriot",
      "Plunderer",
      "SCHOOL-LIVE!",
      "The Ramparts of Ice",
      "The Girl I Like Forgot Her Glasses",
      "By the Grace of the Gods",
      "Anti-Magic Academy: The 35th Test Platoon",
      "Attack on Titan: Junior High",
    ]
  `);
  expect(titles(50)).toMatchInlineSnapshot(`
    [
      "Bungo Stray Dogs",
      "Miss Kobayashi's Dragon Maid",
      "The Pet Girl of Sakurasou",
      "ORESUKI: Are you the only one who loves me?",
      "Hunter x Hunter",
      "Keep Your Hands Off Eizouken!",
      "EDENS ZERO",
      "Chainsmoker Cat",
      "ONIMAI: I'm Now Your Sister!",
      "Yamada's First Time: B Gata H Kei",
    ]
  `);
});

test("the number follows the local calendar date", () => {
  const { year, month, day } = LAUNCH_DATE;
  const on = (offset: number, hours: number, minutes: number) =>
    getDailyNumber(new Date(year, month - 1, day + offset, hours, minutes));
  expect(on(0, 0, 0)).toBe(1);
  expect(on(44, 23, 59)).toBe(45);
  expect(on(45, 0, 0)).toBe(46);
});

// Checked against the real calendar, so it holds for any launch date.
test("weeks start on Monday, or at the first Daily", () => {
  const { year, month, day } = LAUNCH_DATE;
  for (let n = 1; n <= 21; n++) {
    const monday = new Date(year, month - 1, day + n - 1);
    while (monday.getDay() !== 1) monday.setDate(monday.getDate() - 1);
    expect(getWeekStart(n), `Daily #${n}`).toBe(Math.max(1, getDailyNumber(monday)));
  }
});

// Run with TZ=America/Edmonton so March 2027 really contains a clock change.
test("clock changes never skip or repeat a day", () => {
  const n = (day: number) => getDailyNumber(new Date(2027, 2, day, 12));
  for (let day = 2; day <= 31; day++) expect(n(day) - n(day - 1)).toBe(1);
});

test("the countdown runs to the next local midnight", () => {
  expect(msUntilNextDaily(new Date(2026, 11, 22, 23, 59, 30))).toBe(30_000);
});

test("each stage is worth fewer points, and a miss is worth none", () => {
  expect(pointsFor([1, 2, 3])).toBe(190);
  expect(pointsFor([0, 0, 0])).toBe(0);
  expect(MAX_DAILY_POINTS).toBe(1000);
});

test("each miss unlocks a longer stage", () => {
  expect([3, 2, 1].map(stageIndex)).toEqual([0, 1, 2]);
  expect([3, 2, 1].map(stageLimit)).toEqual([8, 30, 60]);
  expect(stageLimit(0)).toBe(60); // round over
});

test("title search looks at every accepted answer but shows the display title", () => {
  const results = searchTitles(pool, "shingeki no kyojin").map((result) => result.title);
  expect(results).toContain("Attack on Titan");
});

const entry = (title: string): TitleEntry => ({ malId: null, title, answers: [title] });

test("title search puts titles that start with the query first", () => {
  const small = [entry("The Blue Sky"), entry("Blue Lock")];
  expect(searchTitles(small, "blue").map((result) => result.title)).toEqual(["Blue Lock", "The Blue Sky"]);
});

test("searching ignores apostrophes and punctuation", () => {
  const small = [entry("Hell’s Paradise"), entry("Steins;Gate")];
  expect(searchTitles(small, "hells paradise").map((result) => result.title)).toEqual(["Hell’s Paradise"]);
  expect(searchTitles(small, "steins gate").map((result) => result.title)).toEqual(["Steins;Gate"]);
  expect(searchTitles(small, "!!!")).toEqual([]);
});
