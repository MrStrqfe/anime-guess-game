import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getWeekStart, type Attempt } from "../game/daily";
import type { Db } from "./db";
import { getDistributions } from "./distributionService";
import { createLocalDb } from "./localDb";
import { dailyGames } from "./schema";

vi.mock("server-only", () => ({}));

const ME = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const THIRD = "00000000-0000-4000-8000-000000000003";
const MONDAY = getWeekStart(30);
const WEDNESDAY = MONDAY + 2;

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users, daily_games restart identity cascade`);
});

const addGame = (playerId: string | null, dailyNumber: number, points: number, finished = true) =>
  db.insert(dailyGames).values({
    playerId,
    dailyNumber,
    points,
    attempts: Array<Attempt>(finished ? 10 : 9).fill(1),
    finishedAt: finished ? new Date() : null,
  });

test("there is nothing to see before finishing the Daily", async () => {
  await addGame(OTHER, WEDNESDAY, 500);
  expect(await getDistributions(db, ME, WEDNESDAY)).toBeNull();
  await addGame(ME, WEDNESDAY, 900, false);
  await addGame(ME, WEDNESDAY - 1, 900);
  expect(await getDistributions(db, ME, WEDNESDAY)).toBeNull();
});

test("Today counts every finished game of that Daily, including deleted Guests'", async () => {
  await addGame(ME, WEDNESDAY, 730);
  await addGame(OTHER, WEDNESDAY, 210);
  await addGame(null, WEDNESDAY, 1000);
  await addGame(THIRD, WEDNESDAY, 900, false);
  await addGame(OTHER, WEDNESDAY - 1, 500);
  await addGame(OTHER, WEDNESDAY + 1, 500);
  expect((await getDistributions(db, ME, WEDNESDAY))?.today).toEqual({
    players: 3,
    bars: [0, 0, 1, 0, 0, 0, 0, 1, 0, 1],
    score: 730,
    mine: 7,
    max: 1000,
    beat: null,
  });
});

test("This Week adds up each player's points from Monday to today", async () => {
  await addGame(ME, MONDAY - 1, 1000); // last week
  await addGame(ME, MONDAY, 1000);
  await addGame(ME, MONDAY + 1, 900);
  await addGame(ME, WEDNESDAY, 530);
  await addGame(OTHER, MONDAY, 400); // missed two days
  await addGame(OTHER, WEDNESDAY + 1, 1000); // already on tomorrow's
  await addGame(THIRD, WEDNESDAY, 600, false);
  expect((await getDistributions(db, ME, WEDNESDAY))?.week).toEqual({
    players: 2,
    bars: [0, 1, 0, 0, 0, 0, 0, 0, 1, 0],
    score: 2430,
    mine: 8,
    max: 3000,
    beat: null,
  });
});

test("on a Monday both charts are the same", async () => {
  await addGame(ME, MONDAY - 1, 1000);
  await addGame(ME, MONDAY, 700);
  await addGame(OTHER, MONDAY, 300);
  const charts = await getDistributions(db, ME, MONDAY);
  expect(charts?.week).toEqual(charts?.today);
});

test("nobody's id is in the result", async () => {
  await addGame(ME, WEDNESDAY, 700);
  await addGame(OTHER, WEDNESDAY, 300);
  expect(JSON.stringify(await getDistributions(db, ME, WEDNESDAY))).not.toContain("00000000-");
});
