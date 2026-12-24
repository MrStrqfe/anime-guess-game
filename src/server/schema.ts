import { bigint, integer, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { Attempt } from "../game/daily";

// Describes the tables created by supabase/daily_games.sql and friends.sql,
// which are what actually set them up. Change both together.
export const dailyGames = pgTable(
  "daily_games",
  {
    id: bigint({ mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    playerId: uuid("player_id"), // null once the player has been deleted
    dailyNumber: integer("daily_number").notNull(),
    attempts: smallint().array().$type<Attempt[]>().notNull().default([]),
    remainingGuesses: smallint("remaining_guesses").notNull().default(3),
    points: smallint().notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [unique().on(table.playerId, table.dailyNumber)]
);

export const usernames = pgTable("usernames", {
  playerId: uuid("player_id").primaryKey(),
  username: text().notNull(), // unique whatever the capitals
  inviteCode: text("invite_code").notNull().unique(),
  changedAt: timestamp("changed_at", { withTimezone: true }), // null until the first change
});

// One row per pair of players. In "declined" and "removed", the addressee is
// the one who doesn't want the friendship.
export const friendships = pgTable("friendships", {
  id: bigint({ mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  requesterId: uuid("requester_id").notNull(),
  addresseeId: uuid("addressee_id").notNull(),
  status: text().$type<"pending" | "accepted" | "declined" | "removed">().notNull(),
});
