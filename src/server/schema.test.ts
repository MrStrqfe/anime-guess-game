import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import type { Db } from "./db";
import { createLocalDb } from "./localDb";
import { dailyGames, friendships, usernames } from "./schema";

const PLAYER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

let db: Db;
beforeEach(async () => {
  db = await createLocalDb();
});

test("the Drizzle table matches the SQL file", async () => {
  await db.insert(dailyGames).values({ playerId: PLAYER, dailyNumber: 1 });
  const [fresh] = await db.select().from(dailyGames);
  expect(fresh).toMatchObject({
    id: 1,
    playerId: PLAYER,
    dailyNumber: 1,
    attempts: [],
    remainingGuesses: 3,
    points: 0,
    finishedAt: null,
  });
  expect(fresh.startedAt).toBeInstanceOf(Date);

  const finishedAt = new Date("2026-12-22T12:00:00Z");
  await db.update(dailyGames).set({ attempts: [1, 0, 3], remainingGuesses: 2, points: 130, finishedAt });
  const [played] = await db.select().from(dailyGames);
  expect(played).toMatchObject({ attempts: [1, 0, 3], remainingGuesses: 2, points: 130, finishedAt });
});

test("a player has at most one game per Daily", async () => {
  await db.insert(dailyGames).values({ playerId: PLAYER, dailyNumber: 1 });
  await expect(db.insert(dailyGames).values({ playerId: PLAYER, dailyNumber: 1 })).rejects.toThrow();
  await db.insert(dailyGames).values({ playerId: OTHER, dailyNumber: 1 });
});

test("deleting a player keeps their points", async () => {
  await db.insert(dailyGames).values({ playerId: PLAYER, dailyNumber: 1, points: 640 });
  await db.execute(sql`delete from auth.users where id = ${PLAYER}`);
  expect(await db.select().from(dailyGames)).toMatchObject([{ playerId: null, points: 640 }]);
});

test.each(["anon", "authenticated"])("the browser's %s role cannot read any table", async (role) => {
  await db.execute(sql.raw(`grant usage on schema public to ${role}`));
  await db.execute(sql.raw(`set role ${role}`));
  for (const table of [dailyGames, usernames, friendships]) {
    await expect(db.select().from(table)).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringContaining("permission denied") }),
    });
  }
});

test("the cleanup job deletes only Guests who stopped playing", async () => {
  const job = readFileSync("supabase/cleanup.sql", "utf8").split("$$")[1];
  const guest = async (id: string, anonymous: boolean, joinedDaysAgo: number) =>
    db.execute(sql`insert into auth.users (id, is_anonymous, created_at)
      values (${id}, ${anonymous}, now() - make_interval(days => ${joinedDaysAgo}))`);
  const id = (n: number) => `00000000-0000-4000-8000-00000000001${n}`;
  const playedDaysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  const [stopped, active, recent, account] = [id(1), id(2), id(3), id(4)];
  await guest(stopped, true, 200);
  await guest(active, true, 200);
  await guest(recent, true, 5);
  await guest(account, false, 200);
  await db.insert(dailyGames).values([
    { playerId: stopped, dailyNumber: 1, points: 500, startedAt: playedDaysAgo(150), finishedAt: playedDaysAgo(150) },
    { playerId: stopped, dailyNumber: 2, points: 100, startedAt: playedDaysAgo(149) },
    { playerId: active, dailyNumber: 1, startedAt: playedDaysAgo(150) },
    { playerId: active, dailyNumber: 99, startedAt: playedDaysAgo(3) },
  ]);

  for (const statement of job.split(";").filter((part) => part.trim())) {
    await db.execute(sql.raw(statement));
  }

  const { rows } = (await db.execute(sql`select id from auth.users order by id`)) as unknown as {
    rows: { id: string }[];
  };
  expect(rows.map((row) => row.id)).toEqual([active, recent, account]);
  // The finished game keeps its points; the unfinished one means nothing now.
  const orphans = await db.select().from(dailyGames).where(sql`${dailyGames.playerId} is null`);
  expect(orphans).toMatchObject([{ dailyNumber: 1, points: 500 }]);
  expect(await db.select().from(dailyGames).where(eq(dailyGames.playerId, active))).toHaveLength(2);
});

test("deleting an Account removes its Username and friendships", async () => {
  await db.insert(usernames).values([
    { playerId: PLAYER, username: "amy", inviteCode: "a" },
    { playerId: OTHER, username: "ben", inviteCode: "b" },
  ]);
  await db.insert(friendships).values({ requesterId: PLAYER, addresseeId: OTHER, status: "accepted" });
  await expect(
    db.insert(friendships).values({ requesterId: OTHER, addresseeId: PLAYER, status: "pending" })
  ).rejects.toThrow(); // one row per pair, whoever asked
  await db.execute(sql`delete from auth.users where id = ${PLAYER}`);
  expect(await db.select().from(usernames)).toMatchObject([{ username: "ben", changedAt: null }]);
  expect(await db.select().from(friendships)).toEqual([]);
});

test("a local database from before Friends gets the new tables and keeps its games", async () => {
  const dir = mkdtempSync(`${tmpdir()}/aniblur-`);
  try {
    const old = await createLocalDb(dir);
    await old.insert(dailyGames).values({ playerId: PLAYER, dailyNumber: 1 });
    await old.execute(sql`drop table public.friendships, public.usernames`);
    await (old as unknown as { $client: { close(): Promise<void> } }).$client.close();
    const reopened = await createLocalDb(dir);
    await reopened.insert(usernames).values({ playerId: OTHER, username: "ben", inviteCode: "b" });
    expect(await reopened.select().from(dailyGames)).toHaveLength(1);
    await (reopened as unknown as { $client: { close(): Promise<void> } }).$client.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000); // written to disk, so slower than the others
