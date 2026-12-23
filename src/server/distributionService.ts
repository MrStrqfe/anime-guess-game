import "server-only";
import { and, between, eq, isNotNull, sum } from "drizzle-orm";
import { getWeekStart, MAX_DAILY_POINTS } from "../game/daily";
import { summarize, type Distributions } from "../game/distribution";
import type { Db } from "./db";
import { dailyGames } from "./schema";

// Everyone's points for one Daily, and for its week up to that Daily, as this
// player sees them. Null if they haven't finished it.
export async function getDistributions(
  db: Db,
  playerId: string,
  dailyNumber: number
): Promise<Distributions | null> {
  const today = await db
    .select({ playerId: dailyGames.playerId, points: dailyGames.points })
    .from(dailyGames)
    .where(and(eq(dailyGames.dailyNumber, dailyNumber), isNotNull(dailyGames.finishedAt)));
  const myGame = today.find((game) => game.playerId === playerId);
  if (!myGame) return null;

  // Deleted Guests can't be told apart, so they have no weekly total. They
  // had been inactive for 90 days, so they were never part of this week.
  const weekStart = getWeekStart(dailyNumber);
  const week = await db
    .select({ playerId: dailyGames.playerId, points: sum(dailyGames.points).mapWith(Number) })
    .from(dailyGames)
    .where(
      and(
        between(dailyGames.dailyNumber, weekStart, dailyNumber),
        isNotNull(dailyGames.finishedAt),
        isNotNull(dailyGames.playerId)
      )
    )
    .groupBy(dailyGames.playerId);
  const myWeek = week.find((total) => total.playerId === playerId);
  const daysSoFar = dailyNumber - weekStart + 1;

  return {
    today: summarize(
      today.map((game) => game.points),
      myGame.points,
      MAX_DAILY_POINTS
    ),
    week: summarize(
      week.map((total) => total.points),
      myWeek?.points ?? myGame.points,
      daysSoFar * MAX_DAILY_POINTS
    ),
  };
}
