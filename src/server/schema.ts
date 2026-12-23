import { bigint, integer, pgTable, smallint, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { Attempt } from "../game/daily";

// Describes the table created by supabase/daily_games.sql, which is what
// actually sets it up. Change both together.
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
