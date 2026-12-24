import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getDailyNumber, type Attempt } from "../game/daily";
import { claimGuestGames, getStats } from "./dailyService";
import type { Db } from "./db";
import { createLocalDb } from "./localDb";
import { dailyGames } from "./schema";

vi.mock("server-only", () => ({}));

const GUEST = "00000000-0000-4000-8000-000000000001";
const ACCOUNT = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const NOW = new Date("2027-01-20T12:00:00Z");
const TODAY = getDailyNumber(new Date(2027, 0, 20));

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users, daily_games restart identity cascade`);
});

const addGame = (playerId: string, dailyNumber: number, points: number, finished = true) =>
  db.insert(dailyGames).values({
    playerId,
    dailyNumber,
    points,
    attempts: Array<Attempt>(finished ? 10 : 4).fill(1),
    finishedAt: finished ? NOW : null,
  });

async function gamesOf(playerId: string) {
  const games = await db.select().from(dailyGames).orderBy(dailyGames.dailyNumber);
  return games.filter((game) => game.playerId === playerId).map((game) => [game.dailyNumber, game.points]);
}

test("a new Account receives all the Guest's games", async () => {
  await addGame(GUEST, TODAY - 9, 500);
  await addGame(GUEST, TODAY, 400, false);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  expect(await gamesOf(ACCOUNT)).toEqual([[TODAY - 9, 500], [TODAY, 400]]);
  expect(await gamesOf(GUEST)).toEqual([]);
});

test("an existing Account receives today's Daily if it has not started", async () => {
  await addGame(ACCOUNT, TODAY - 5, 900);
  await addGame(GUEST, TODAY - 9, 500);
  await addGame(GUEST, TODAY, 400, false);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  expect(await gamesOf(ACCOUNT)).toEqual([[TODAY - 5, 900], [TODAY, 400]]);
  expect(await gamesOf(GUEST)).toEqual([[TODAY - 9, 500]]);
});

test("an Account that already played today keeps its own", async () => {
  await addGame(ACCOUNT, TODAY, 300, false);
  await addGame(GUEST, TODAY, 1000);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  expect(await gamesOf(ACCOUNT)).toEqual([[TODAY, 300]]);
});

// Otherwise the same person would be in the Distribution twice.
test("a Guest's copy of a Daily the Account already has is removed", async () => {
  await addGame(ACCOUNT, TODAY, 300, false);
  await addGame(GUEST, TODAY, 1000);
  await addGame(GUEST, TODAY - 9, 500);
  await addGame(OTHER, TODAY, 700);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  expect(await gamesOf(GUEST)).toEqual([[TODAY - 9, 500]]);
  expect(await gamesOf(OTHER)).toEqual([[TODAY, 700]]);
});

test("claiming twice changes nothing", async () => {
  await addGame(GUEST, TODAY, 400, false);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  await claimGuestGames(db, GUEST, ACCOUNT, NOW);
  expect(await gamesOf(ACCOUNT)).toEqual([[TODAY, 400]]);
});

test("stats count only finished Dailies", async () => {
  await addGame(ACCOUNT, TODAY - 5, 1000);
  await addGame(ACCOUNT, TODAY - 2, 500);
  await addGame(ACCOUNT, TODAY - 1, 601);
  await addGame(ACCOUNT, TODAY, 400, false);
  await addGame(GUEST, TODAY, 1000);
  expect(await getStats(db, ACCOUNT, TODAY)).toEqual({
    played: 3,
    best: 1000,
    average: 700,
    perfect: 1,
    streak: { current: 2, longest: 2 },
  });
});

test("stats for someone who has never finished are all zero", async () => {
  expect(await getStats(db, ACCOUNT, TODAY)).toEqual({
    played: 0,
    best: 0,
    average: 0,
    perfect: 0,
    streak: { current: 0, longest: 0 },
  });
});
