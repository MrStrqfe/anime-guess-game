import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "./db";
import { addFriend, endFriendship, searchPlayers } from "./friendsService";
import { createLocalDb } from "./localDb";
import { usernames } from "./schema";
import { newInviteCode, setUsername } from "./usernameService";

vi.mock("server-only", () => ({}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ME, OTHER] = [id(1), id(2)];
const NOW = new Date("2027-01-01T12:00:00Z");
const later = (days: number, ms = 0) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000 + ms);

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users cascade`); // and so every table
});
const names = async () => (await db.select().from(usernames)).map((row) => row.username).sort();

test.each(["ab", "a".repeat(21), "has space", "dash-ed", "émile", "", " jensen"])(
  "%j is not a valid Username",
  async (name) => {
    expect(await setUsername(db, ME, name, NOW)).toBe("invalid");
    expect(await names()).toEqual([]);
  }
);

test("a Username is unique whatever the capitals", async () => {
  expect(await setUsername(db, ME, "Jen_1", NOW)).toBe("ok");
  expect(await setUsername(db, ME, "Jen_1", NOW)).toBe("ok"); // sent twice
  expect(await setUsername(db, OTHER, "jEN_1", NOW)).toBe("taken");
  expect(await setUsername(db, OTHER, "other", NOW)).toBe("ok");
  expect(await setUsername(db, OTHER, "JEN_1", NOW)).toBe("taken");
  expect(await names()).toEqual(["Jen_1", "other"]);
});

test("two people choosing the same Username at once: one gets it", async () => {
  const results = await Promise.all([setUsername(db, ME, "same", NOW), setUsername(db, OTHER, "Same", NOW)]);
  expect(results.sort()).toEqual(["ok", "taken"]);
});

test("the first change is free, then one every 30 days", async () => {
  await setUsername(db, ME, "first", NOW);
  expect(await setUsername(db, ME, "second", NOW)).toBe("ok");
  expect(await setUsername(db, ME, "third", later(30, -1))).toBe("too-soon");
  expect(await setUsername(db, ME, "third", later(30))).toBe("ok");
  expect(await setUsername(db, OTHER, "Second", NOW)).toBe("ok"); // freed
  expect(await names()).toEqual(["Second", "third"]);
});

test("a taken name doesn't use up the change", async () => {
  await setUsername(db, ME, "first", NOW);
  await setUsername(db, OTHER, "other", NOW);
  expect(await setUsername(db, ME, "Other", NOW)).toBe("taken");
  expect(await setUsername(db, ME, "First", NOW)).toBe("ok"); // only the capitals
});

test("invite codes are long, different, and can be replaced", async () => {
  await setUsername(db, ME, "first", NOW);
  await setUsername(db, OTHER, "other", NOW);
  const codes = (await db.select().from(usernames)).map((row) => row.inviteCode);
  const replaced = await newInviteCode(db, ME);
  expect(new Set([...codes, replaced]).size).toBe(3);
  for (const code of [...codes, replaced]) expect(code).toMatch(/^[\w-]{16}$/);
  expect(await newInviteCode(db, id(9))).toBeNull();
});

test("search puts the exact name first, then names that start with it, then the rest", async () => {
  await setUsername(db, ME, "me_ann", NOW);
  for (const [i, name] of ["joann", "Annie", "bob", "ann", "Anna"].entries()) {
    await setUsername(db, id(10 + i), name, NOW);
  }
  expect((await searchPlayers(db, ME, " ANN ")).map((found) => found.username)).toEqual([
    "ann",
    "Anna",
    "Annie",
    "joann",
  ]);
});

test("search returns at most 10, and treats _ and % as plain characters", async () => {
  await setUsername(db, ME, "me", NOW);
  await setUsername(db, ME, "searcher", NOW);
  for (let i = 10; i < 22; i++) await setUsername(db, id(i), `user${i}`, NOW);
  await setUsername(db, id(30), "user_x", NOW);
  expect(await searchPlayers(db, ME, "user")).toHaveLength(10);
  expect((await searchPlayers(db, ME, "r_")).map((found) => found.username)).toEqual(["user_x"]);
  expect(await searchPlayers(db, ME, "%%")).toEqual([]);
});

test("search says how each person is related, without revealing a refusal", async () => {
  for (const [i, name] of ["me_x", "friend_x", "asked_x", "asker_x", "refused_x", "removed_x"].entries()) {
    await setUsername(db, id(i + 1), name, NOW);
  }
  const [, friend, , asker, refused, removed] = [1, 2, 3, 4, 5, 6].map(id);
  await addFriend(db, ME, "friend_x");
  await addFriend(db, friend, "me_x");
  await addFriend(db, ME, "asked_x");
  await addFriend(db, asker, "me_x");
  await addFriend(db, ME, "refused_x");
  await endFriendship(db, refused, "me_x", "decline");
  await addFriend(db, ME, "removed_x");
  await addFriend(db, removed, "me_x");
  await endFriendship(db, removed, "me_x", "remove");
  const relations = Object.fromEntries((await searchPlayers(db, ME, "_x")).map((f) => [f.username, f.relation]));
  expect(relations).toEqual({
    friend_x: "friend",
    asked_x: "requested",
    asker_x: "incoming",
    refused_x: "requested",
    removed_x: "none",
  });
});
