import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getWeekStart, type Attempt } from "../game/daily";
import type { Db } from "./db";
import { acceptInvite, addFriend, endFriendship, getFriendsView, inviteOwner } from "./friendsService";
import { createLocalDb } from "./localDb";
import { dailyGames, friendships } from "./schema";
import { newInviteCode, setUsername } from "./usernameService";

vi.mock("server-only", () => ({}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ASKER, OTHER, THIRD] = [id(1), id(2), id(3)];
const NOW = new Date("2027-01-01T12:00:00Z");
const MONDAY = getWeekStart(30);
const DAY = MONDAY + 2;

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users cascade`); // and so every table
  await setUsername(db, ASKER, "asker", NOW);
  await setUsername(db, OTHER, "other", NOW);
  await setUsername(db, THIRD, "third", NOW);
});

const view = (playerId: string, day = DAY) => getFriendsView(db, playerId, day, NOW);
// What each of the two sees of the other.
async function sides() {
  const sees = async (playerId: string) => {
    const { incoming, requested, friends } = await view(playerId);
    return incoming.length ? "incoming" : requested.length ? "requested" : friends.length ? "friend" : "nothing";
  };
  return [await sees(ASKER), await sees(OTHER)];
}
const inviteCode = async (playerId: string) => (await view(playerId)).inviteCode!;

// Ways to reach each status with `asker` as the requester.
const reach: Record<string, () => Promise<void>> = {
  none: async () => {},
  pending: async () => {
    await addFriend(db, ASKER, "other");
  },
  accepted: async () => {
    await addFriend(db, ASKER, "other");
    await addFriend(db, OTHER, "asker");
  },
  declined: async () => {
    await addFriend(db, ASKER, "other");
    await endFriendship(db, OTHER, "asker", "decline");
  },
  removed: async () => {
    await reach.accepted();
    await endFriendship(db, OTHER, "asker", "remove");
  },
};

test.each([
  ["none", ["nothing", "nothing"]],
  ["pending", ["requested", "incoming"]],
  ["accepted", ["friend", "friend"]],
  ["declined", ["requested", "nothing"]],
  ["removed", ["nothing", "nothing"]],
])("%s looks right to both", async (status, expected) => {
  await reach[status]();
  expect(await sides()).toEqual(expected);
});

test.each([
  ["none", "requested", ["requested", "incoming"]],
  ["pending", "requested", ["requested", "incoming"]],
  ["accepted", "friends", ["friend", "friend"]],
  ["declined", "requested", ["requested", "nothing"]],
  ["removed", "requested", ["requested", "nothing"]],
])("%s, then the requester adds", async (status, result, expected) => {
  await reach[status]();
  expect(await addFriend(db, ASKER, "OTHER")).toBe(result);
  expect(await sides()).toEqual(expected);
});

test.each([
  ["none", "requested", ["incoming", "requested"]],
  ["pending", "friends", ["friend", "friend"]],
  ["accepted", "friends", ["friend", "friend"]],
  ["declined", "friends", ["friend", "friend"]],
  ["removed", "requested", ["incoming", "requested"]],
])("%s, then the other person adds", async (status, result, expected) => {
  await reach[status]();
  expect(await addFriend(db, OTHER, "asker")).toBe(result);
  expect(await sides()).toEqual(expected);
});

test("asking each other at the same moment makes one friendship", async () => {
  await Promise.all([addFriend(db, ASKER, "other"), addFriend(db, OTHER, "asker")]);
  expect(await sides()).toEqual(["friend", "friend"]);
  expect(await db.select().from(friendships)).toHaveLength(1);
});

test("a cancelled request disappears, but cancelling doesn't get around a refusal", async () => {
  await reach.pending();
  await endFriendship(db, ASKER, "other", "cancel");
  expect(await db.select().from(friendships)).toEqual([]);

  await reach.declined();
  await endFriendship(db, ASKER, "other", "cancel");
  expect(await sides()).toEqual(["nothing", "nothing"]);
  await addFriend(db, ASKER, "other");
  expect(await sides()).toEqual(["requested", "nothing"]);
});

test("nobody can answer or cancel for the other person", async () => {
  await reach.pending();
  await endFriendship(db, ASKER, "other", "decline");
  await endFriendship(db, OTHER, "asker", "cancel");
  await endFriendship(db, OTHER, "asker", "remove");
  expect(await sides()).toEqual(["requested", "incoming"]);
});

test("either Friend can remove the other", async () => {
  await reach.accepted();
  await endFriendship(db, ASKER, "other", "remove");
  await addFriend(db, OTHER, "asker");
  expect(await sides()).toEqual(["nothing", "requested"]);
});

test("adding yourself or nobody is refused", async () => {
  expect(await addFriend(db, ASKER, "asker")).toBe("unknown");
  expect(await addFriend(db, ASKER, "nobody")).toBe("unknown");
});

test("at most 50 requests can wait at once", async () => {
  for (let i = 100; i < 151; i++) await setUsername(db, id(i), `user${i}`, NOW);
  for (let i = 100; i < 150; i++) expect(await addFriend(db, ASKER, `user${i}`)).toBe("requested");
  expect(await addFriend(db, ASKER, "user150")).toBe("too-many");
  expect((await view(ASKER)).requested).toHaveLength(50);
  await addFriend(db, OTHER, "asker");
  expect(await addFriend(db, ASKER, "other")).toBe("friends"); // accepting still works
}, 20_000);

test.each(["none", "pending", "accepted"])("%s, then an Invite Link makes them Friends", async (status) => {
  await reach[status]();
  expect(await acceptInvite(db, OTHER, await inviteCode(ASKER))).toBe("friends");
  expect(await sides()).toEqual(["friend", "friend"]);
});

test.each(["declined", "removed"])("%s: their own link can't be used to get around it", async (status) => {
  await reach[status]();
  expect(await acceptInvite(db, ASKER, await inviteCode(OTHER))).toBe("requested");
  expect(await sides()).toEqual(["requested", "nothing"]);
  // But whoever refused can change their mind through the other's link.
  expect(await acceptInvite(db, OTHER, await inviteCode(ASKER))).toBe("friends");
});

test("New link turns the old one off, and nobody can use their own", async () => {
  const old = await inviteCode(ASKER);
  expect(await inviteOwner(db, old)).toBe("asker");
  expect(await acceptInvite(db, ASKER, old)).toBe("self");
  const fresh = await newInviteCode(db, ASKER);
  expect(await inviteOwner(db, old)).toBeNull();
  expect(await acceptInvite(db, OTHER, old)).toBe("unknown");
  expect(await acceptInvite(db, OTHER, fresh!)).toBe("friends");
});

const addGame = (playerId: string, dailyNumber: number, points: number, finished = true) =>
  db.insert(dailyGames).values({
    playerId,
    dailyNumber,
    points,
    attempts: Array<Attempt>(finished ? 10 : 9).fill(1),
    finishedAt: finished ? NOW : null,
  });

test("the leaderboard has the player and their Friends, for the day and the week", async () => {
  await reach.accepted();
  await addFriend(db, THIRD, "asker"); // only a request
  await addGame(ASKER, DAY, 500);
  await addGame(OTHER, DAY, 700);
  await addGame(ASKER, MONDAY, 900);
  await addGame(OTHER, MONDAY - 1, 1000); // last week
  await addGame(OTHER, DAY + 1, 1000); // already on tomorrow's
  await addGame(THIRD, DAY, 1000);
  const { locked, today, week } = await view(ASKER);
  expect(locked).toBe(false);
  expect(today.map((s) => [s.username, s.points, s.rank])).toEqual([["other", 700, 1], ["asker", 500, 2]]);
  expect(week.map((s) => [s.username, s.points, s.rank])).toEqual([["asker", 1400, 1], ["other", 700, 2]]);
  expect(today[1].me).toBe(true);
});

test("points stay hidden until the player finishes, but who has finished doesn't", async () => {
  await reach.accepted();
  await addGame(ASKER, DAY, 123, false);
  await addGame(ASKER, MONDAY, 321);
  await addGame(OTHER, DAY, 777);
  await addGame(OTHER, MONDAY, 888);
  const locked = await view(ASKER);
  expect(locked.locked).toBe(true);
  expect(locked.today.map((s) => [s.username, s.finished])).toEqual([["other", true], ["asker", false]]);
  expect(JSON.stringify(locked)).not.toMatch(/777|888|1665|321/);
});

test("before choosing a Username there is nothing to see", async () => {
  expect(await view(id(9))).toEqual({
    username: null,
    inviteCode: null,
    canRenameAt: null,
    incoming: [],
    requested: [],
    friends: [],
    locked: true,
    today: [],
    week: [],
  });
});

test("the view says when the Username can change again", async () => {
  expect((await view(ASKER)).canRenameAt).toBeNull();
  await setUsername(db, ASKER, "renamed", NOW);
  expect((await view(ASKER)).canRenameAt).toBe("2027-01-31T12:00:00.000Z");
  const after = await getFriendsView(db, ASKER, DAY, new Date("2027-01-31T12:00:00Z"));
  expect(after.canRenameAt).toBeNull();
});
