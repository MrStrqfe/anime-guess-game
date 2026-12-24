import "server-only";
import { and, asc, between, count, desc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { getWeekStart } from "../game/daily";
import type { FoundPlayer, FriendAction, FriendsView, Relation } from "../game/friendsView";
import { rankPlayers } from "../game/leaderboard";
import type { Db } from "./db";
import { dailyGames, friendships, usernames } from "./schema";
import { getUsername, renameAllowedAt } from "./usernameService";

const MAX_WAITING_REQUESTS = 50;
const MAX_RESULTS = 10;

type Friendship = typeof friendships.$inferSelect;
type Pair = Pick<Friendship, "requesterId" | "addresseeId" | "status">;

// What `playerId` sees. A refusal is never shown to the person refused.
function relationFor(playerId: string, { requesterId, status }: Pair): Relation {
  const asked = requesterId === playerId;
  if (status === "accepted") return "friend";
  if (status === "pending") return asked ? "requested" : "incoming";
  if (status === "declined" && asked) return "requested";
  return "none";
}

// Everyone the player has asked, been asked by, or is Friends with, by name.
async function getRelations(db: Db, playerId: string) {
  const { requesterId, addresseeId } = friendships;
  const rows = await db
    .select({ playerId: usernames.playerId, username: usernames.username, friendship: friendships })
    .from(friendships)
    .innerJoin(
      usernames,
      or(
        and(eq(requesterId, playerId), eq(usernames.playerId, addresseeId)),
        and(eq(addresseeId, playerId), eq(usernames.playerId, requesterId))
      )
    )
    .orderBy(asc(sql`lower(${usernames.username})`));
  return rows.map((row) => ({
    playerId: row.playerId,
    username: row.username,
    relation: relationFor(playerId, row.friendship),
  }));
}

// Usernames containing `query`: the exact name first, then names that start
// with it, then the rest.
export async function searchPlayers(db: Db, playerId: string, query: string): Promise<FoundPlayer[]> {
  const text = sql`${query.trim().toLowerCase()}::text`;
  const name = sql`lower(${usernames.username})`;
  const found = await db
    .select({ playerId: usernames.playerId, username: usernames.username })
    .from(usernames)
    .where(and(sql`position(${text} in ${name}) > 0`, ne(usernames.playerId, playerId)))
    .orderBy(desc(sql`${name} = ${text}`), desc(sql`starts_with(${name}, ${text})`), asc(name))
    .limit(MAX_RESULTS);
  if (found.length === 0) return [];
  const relations = await getRelations(db, playerId);
  return found.map((player) => ({
    username: player.username,
    relation: relations.find((other) => other.playerId === player.playerId)?.relation ?? "none",
  }));
}

// Runs one change to the friendship between two people. Both are locked first,
// so changes to the same pair happen one after the other. `change` gets the
// current row and returns the new one, or null to delete it.
async function changePair(
  db: Db,
  one: string,
  other: string,
  change: (pair: Pair | null, tx: Db) => Promise<Pair | null> | Pair | null
): Promise<Pair | null> {
  return db.transaction(async (tx) => {
    await tx
      .select({ playerId: usernames.playerId })
      .from(usernames)
      .where(inArray(usernames.playerId, [one, other]))
      .orderBy(asc(usernames.playerId)) // always the same order, so two can't wait for each other
      .for("update");
    const { requesterId, addresseeId } = friendships;
    const [current] = await tx
      .select()
      .from(friendships)
      .where(
        or(
          and(eq(requesterId, one), eq(addresseeId, other)),
          and(eq(requesterId, other), eq(addresseeId, one))
        )
      );
    const next = await change(current ?? null, tx);
    if (next === current) return next;
    if (current) await tx.delete(friendships).where(eq(friendships.id, current.id));
    if (next) {
      await tx.insert(friendships).values({
        requesterId: next.requesterId,
        addresseeId: next.addresseeId,
        status: next.status,
      });
    }
    return next;
  });
}

async function findPlayer(db: Db, username: string): Promise<string | null> {
  const [row] = await db
    .select({ playerId: usernames.playerId })
    .from(usernames)
    .where(sql`lower(${usernames.username}) = ${username.toLowerCase()}::text`);
  return row?.playerId ?? null;
}

// The friendship after `playerId` adds `otherId`.
function afterAdding(pair: Pair | null, playerId: string, otherId: string): Pair {
  const request: Pair = { requesterId: playerId, addresseeId: otherId, status: "pending" };
  if (!pair) return request;
  const asked = pair.requesterId === playerId;
  switch (pair.status) {
    case "accepted":
      return pair;
    case "pending":
    case "declined":
      return asked ? pair : { ...pair, status: "accepted" };
    case "removed":
      // Someone who was removed can ask, but it goes no further.
      return asked ? { ...pair, status: "declined" } : request;
  }
}

const resultOf = (pair: Pair | null) => (pair?.status === "accepted" ? "friends" : "requested");

// Asks someone to be Friends, or accepts if they already asked.
export async function addFriend(
  db: Db,
  playerId: string,
  username: string
): Promise<"friends" | "requested" | "unknown" | "too-many"> {
  const otherId = await findPlayer(db, username);
  if (!otherId || otherId === playerId) return "unknown";
  let tooMany = false;
  const pair = await changePair(db, playerId, otherId, async (current, tx) => {
    const next = afterAdding(current, playerId, otherId);
    if (next === current || next.status !== "pending") return next;
    const [waiting] = await tx
      .select({ total: count() })
      .from(friendships)
      .where(
        and(eq(friendships.requesterId, playerId), inArray(friendships.status, ["pending", "declined"]))
      );
    tooMany = waiting.total >= MAX_WAITING_REQUESTS;
    return tooMany ? current : next;
  });
  return tooMany ? "too-many" : resultOf(pair);
}

// Declines a request, cancels one, or removes a Friend. Anything that no
// longer applies does nothing.
export async function endFriendship(
  db: Db,
  playerId: string,
  username: string,
  action: Exclude<FriendAction, "add">
): Promise<void> {
  const otherId = await findPlayer(db, username);
  if (!otherId || otherId === playerId) return;
  await changePair(db, playerId, otherId, (pair) => {
    if (!pair) return null;
    const relation = relationFor(playerId, pair);
    if (action === "decline" && relation === "incoming") return { ...pair, status: "declined" };
    if (action === "remove" && relation === "friend") {
      return { requesterId: otherId, addresseeId: playerId, status: "removed" };
    }
    if (action === "cancel" && relation === "requested") {
      // A declined request is hidden rather than forgotten, or cancelling and
      // asking again would get around the refusal.
      return pair.status === "declined" ? { ...pair, status: "removed" } : null;
    }
    return pair;
  });
}

async function findInvite(db: Db, code: string) {
  const [owner] = await db.select().from(usernames).where(eq(usernames.inviteCode, code));
  return owner ?? null;
}

export async function inviteOwner(db: Db, code: string): Promise<string | null> {
  return (await findInvite(db, code))?.username ?? null;
}

// Sharing the link was the owner's request, so accepting makes them Friends.
// Unless the owner has declined or removed this player: then the link is no
// better than an ordinary request.
export async function acceptInvite(
  db: Db,
  playerId: string,
  code: string
): Promise<"friends" | "requested" | "unknown" | "self"> {
  const owner = await findInvite(db, code);
  if (!owner) return "unknown";
  if (owner.playerId === playerId) return "self";
  const pair = await changePair(db, playerId, owner.playerId, (current) => {
    const isRefused =
      (current?.status === "declined" || current?.status === "removed") &&
      current.requesterId === playerId;
    if (isRefused) return afterAdding(current, playerId, owner.playerId);
    return { requesterId: owner.playerId, addresseeId: playerId, status: "accepted" };
  });
  return resultOf(pair);
}

const NO_USERNAME: FriendsView = {
  username: null,
  inviteCode: null,
  canRenameAt: null,
  incoming: [],
  requested: [],
  friends: [],
  locked: true,
  today: [],
  week: [],
};

// Everything the Friends screen shows.
export async function getFriendsView(
  db: Db,
  playerId: string,
  dailyNumber: number,
  now: Date
): Promise<FriendsView> {
  const me = await getUsername(db, playerId);
  if (!me) return NO_USERNAME;

  const relations = await getRelations(db, playerId);
  const namesOf = (relation: Relation) =>
    relations.filter((other) => other.relation === relation).map((other) => other.username);
  const players = [me, ...relations.filter((other) => other.relation === "friend")];

  const games = await db
    .select({ playerId: dailyGames.playerId, dailyNumber: dailyGames.dailyNumber, points: dailyGames.points })
    .from(dailyGames)
    .where(
      and(
        inArray(
          dailyGames.playerId,
          players.map((player) => player.playerId)
        ),
        between(dailyGames.dailyNumber, getWeekStart(dailyNumber), dailyNumber),
        isNotNull(dailyGames.finishedAt)
      )
    );
  const locked = !games.some((game) => game.playerId === playerId && game.dailyNumber === dailyNumber);

  // Each player's total over `counted` games, or null if they finished none.
  const rank = (counted: typeof games) =>
    rankPlayers(
      players.map((player) => {
        const own = counted.filter((game) => game.playerId === player.playerId);
        return {
          username: player.username,
          me: player.playerId === playerId,
          points: own.length ? own.reduce((sum, game) => sum + game.points, 0) : null,
        };
      }),
      locked
    );

  return {
    username: me.username,
    inviteCode: me.inviteCode,
    canRenameAt: renameAllowedAt(me.changedAt, now)?.toISOString() ?? null,
    incoming: namesOf("incoming"),
    requested: namesOf("requested"),
    friends: namesOf("friend"),
    locked,
    today: rank(games.filter((game) => game.dailyNumber === dailyNumber)),
    week: rank(games),
  };
}
