import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getDailyAnime, getDailyNumber, type PoolAnime } from "../game/daily";
import type { DailyView, GuessResult } from "../game/dailyView";
import { getDailyView, isOpenDaily, submitGuess } from "./dailyService";
import poolJson from "./dailyPool.json";
import type { Db } from "./db";
import { createLocalDb } from "./localDb";
import { dailyGames } from "./schema";

vi.mock("server-only", () => ({}));

const PLAYER = "00000000-0000-4000-8000-000000000001";
const DAY = 7;
const anime = (day = DAY) => getDailyAnime(poolJson as PoolAnime[], day);

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users, daily_games restart identity cascade`);
});

// Plays the turn the player is on: the right answer, a wrong one, or a Skip.
async function play(guess: "right" | "wrong" | null, day = DAY): Promise<GuessResult> {
  const view = await getDailyView(db, PLAYER, day);
  const round = view.attempts.length;
  return submitGuess(db, PLAYER, {
    dailyNumber: day,
    round,
    remainingGuesses: view.current!.remainingGuesses,
    guess: guess === "right" ? anime(day)[round].title : guess && "not an anime",
  });
}

async function solve(count: number, day = DAY) {
  for (let i = 0; i < count; i++) await play("right", day);
}

test("a new player sees the first clip, no answers and no hints", async () => {
  const blank: DailyView = {
    dailyNumber: DAY,
    attempts: [],
    titles: [],
    points: 0,
    finished: false,
    current: { clipUrl: anime()[0].videoUrl, hints: [], remainingGuesses: 3 },
    streak: { current: 0, longest: 0 },
  };
  expect(await getDailyView(db, null, DAY)).toEqual(blank);
  expect(await getDailyView(db, PLAYER, DAY)).toEqual(blank);
  expect(await db.select().from(dailyGames)).toEqual([]); // looking doesn't start a game
});

test("the view never contains the current title, future titles or locked hints", async () => {
  await solve(2);
  for (const unlocked of [0, 1, 2]) {
    const view = await getDailyView(db, PLAYER, DAY);
    // Clip addresses are allowed to give the anime away (ADR-0002).
    const json = JSON.stringify({ ...view, current: { ...view.current, clipUrl: "" } });
    for (const { title } of anime().slice(2)) expect(json).not.toContain(JSON.stringify(title));
    for (const hint of anime()[2].hints.slice(unlocked)) expect(json).not.toContain(JSON.stringify(hint));
    expect(json).not.toContain(anime()[3].videoUrl);
    if (unlocked < 2) await play("wrong");
  }
});

test("solving on each stage scores 100, 60 and 30", async () => {
  await play("right");
  await play("wrong");
  await play("right");
  await play("wrong");
  await play("wrong");
  const { status, view } = await play("right");
  expect(status).toBe("correct");
  expect(view).toMatchObject({ attempts: [1, 2, 3], points: 190 });
  expect(view.titles).toEqual(anime().slice(0, 3).map(({ title }) => title));
  expect(view.current).toEqual({ clipUrl: anime()[3].videoUrl, hints: [], remainingGuesses: 3 });
});

test("a miss or a Skip unlocks one hint and costs one guess", async () => {
  const [first, second] = anime()[0].hints;
  const miss = await play("wrong");
  expect(miss.status).toBe("miss");
  expect(miss.view.current).toMatchObject({ hints: [first], remainingGuesses: 2 });
  const skip = await play(null);
  expect(skip.status).toBe("miss");
  expect(skip.view.current).toMatchObject({ hints: [first, second], remainingGuesses: 1 });
});

test("a third miss reveals the title and moves on with 0 points", async () => {
  await play("wrong");
  await play("wrong");
  const { status, view } = await play(null);
  expect(status).toBe("revealed");
  expect(view).toMatchObject({ attempts: [0], titles: [anime()[0].title], points: 0 });
  expect(view.current?.clipUrl).toBe(anime()[1].videoUrl);
});

test("leaving after six anime resumes at the seventh", async () => {
  await solve(6);
  await play("wrong");
  const view = await getDailyView(db, PLAYER, DAY);
  expect(view).toMatchObject({ points: 600, finished: false });
  expect(view.current).toMatchObject({ clipUrl: anime()[6].videoUrl, remainingGuesses: 2 });
});

test("the same guess sent twice is judged once", async () => {
  const guess = { dailyNumber: DAY, round: 0, remainingGuesses: 3, guess: "not an anime" };
  const results = await Promise.all([submitGuess(db, PLAYER, guess), submitGuess(db, PLAYER, guess)]);
  expect(results.map((result) => result.status).sort()).toEqual(["miss", "stale"]);
  expect((await getDailyView(db, PLAYER, DAY)).current?.remainingGuesses).toBe(2);
});

test("a guess for another anime or stage is not judged", async () => {
  const right = anime()[1].title;
  const result = await submitGuess(db, PLAYER, { dailyNumber: DAY, round: 1, remainingGuesses: 3, guess: right });
  expect(result.status).toBe("stale");
  expect(result.view.attempts).toEqual([]);
  // Otherwise it would count as started, and a Guest's Daily couldn't move here.
  expect(await db.select().from(dailyGames)).toEqual([]);
});

test("only the tenth anime finishes the Daily and extends the Streak", async () => {
  await solve(10, DAY - 1);
  await solve(9);
  const nine = await getDailyView(db, PLAYER, DAY);
  expect(nine).toMatchObject({ finished: false, streak: { current: 1, longest: 1 } });
  const { view } = await play("right");
  expect(view).toMatchObject({
    finished: true,
    points: 1000,
    current: null,
    streak: { current: 2, longest: 2 },
  });
  expect(view.titles).toHaveLength(10);
});

test("a finished Daily cannot be changed", async () => {
  await solve(10);
  const [before] = await db.select().from(dailyGames);
  expect(before.finishedAt).toBeInstanceOf(Date);
  for (const round of [9, 10]) {
    const again = await submitGuess(db, PLAYER, { dailyNumber: DAY, round, remainingGuesses: 3, guess: null });
    expect(again.status).toBe("stale");
  }
  expect(await db.select().from(dailyGames)).toEqual([before]);
});

test("players do not affect each other", async () => {
  await solve(3);
  const other = await getDailyView(db, "00000000-0000-4000-8000-000000000002", DAY);
  expect(other.attempts).toEqual([]);
});

test("only yesterday's, today's and tomorrow's Dailies are open", () => {
  // Late on 22 December in UTC, whatever time zone the server is in.
  const now = new Date("2027-12-22T23:30:00Z");
  const today = getDailyNumber(new Date(2027, 11, 22));
  const open = [-2, -1, 0, 1, 2].map((offset) => isOpenDaily(today + offset, now));
  expect(open).toEqual([false, true, true, true, false]);
  expect(isOpenDaily(0, new Date(2026, 10, 8, 12))).toBe(false);
});

// Possible when flying west across the date line.
test("a later finished Daily does not count towards an earlier one's Streak", async () => {
  await solve(10, DAY + 1);
  expect((await getDailyView(db, PLAYER, DAY)).streak).toEqual({ current: 0, longest: 0 });
});
