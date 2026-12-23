import "server-only";
import { and, eq, isNotNull, lte } from "drizzle-orm";
import {
  DAILY_ROUNDS,
  getDailyAnime,
  getDailyNumber,
  MAX_GUESSES,
  pointsFor,
  type Attempt,
  type PoolAnime,
} from "../game/daily";
import type { DailyView, GuessInput, GuessResult } from "../game/dailyView";
import { getStreak } from "../game/streak";
import { isCorrectGuess } from "../game/titles";
import poolJson from "./dailyPool.json";
import type { Db } from "./db";
import { dailyGames } from "./schema";

const pool: PoolAnime[] = poolJson;

interface Progress {
  attempts: Attempt[];
  remainingGuesses: number;
}
const NOT_STARTED: Progress = { attempts: [], remainingGuesses: MAX_GUESSES };

const gameOf = (playerId: string, dailyNumber: number) =>
  and(eq(dailyGames.playerId, playerId), eq(dailyGames.dailyNumber, dailyNumber));

// Players are on their own local date, which is at most a day away from the
// date in UTC. That also leaves time to finish a page left open past midnight.
export function isOpenDaily(dailyNumber: number, now: Date): boolean {
  const utcDate = new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return dailyNumber >= 1 && Math.abs(dailyNumber - getDailyNumber(utcDate)) <= 1;
}

async function buildView(
  db: Db,
  playerId: string | null,
  dailyNumber: number,
  { attempts, remainingGuesses }: Progress
): Promise<DailyView> {
  const anime = getDailyAnime(pool, dailyNumber);
  const current = anime[attempts.length]; // undefined once finished
  const finishedGames = playerId
    ? await db
        .select({ dailyNumber: dailyGames.dailyNumber })
        .from(dailyGames)
        .where(
          and(
            eq(dailyGames.playerId, playerId),
            isNotNull(dailyGames.finishedAt),
            lte(dailyGames.dailyNumber, dailyNumber)
          )
        )
    : [];

  return {
    dailyNumber,
    attempts,
    titles: anime.slice(0, attempts.length).map(({ title }) => title),
    points: pointsFor(attempts),
    finished: !current,
    current: current
      ? {
          clipUrl: current.videoUrl,
          hints: current.hints.slice(0, MAX_GUESSES - remainingGuesses),
          remainingGuesses,
        }
      : null,
    streak: getStreak(
      finishedGames.map((game) => game.dailyNumber),
      dailyNumber
    ),
  };
}

export async function getDailyView(
  db: Db,
  playerId: string | null,
  dailyNumber: number
): Promise<DailyView> {
  const [game] = playerId
    ? await db.select().from(dailyGames).where(gameOf(playerId, dailyNumber))
    : [];
  return buildView(db, playerId, dailyNumber, game ?? NOT_STARTED);
}

// Judges one guess and saves the result. The row is locked while judging, so
// two guesses arriving together are handled one after the other, and the
// second no longer matches the turn it was sent for.
export async function submitGuess(
  db: Db,
  playerId: string,
  { dailyNumber, round, remainingGuesses, guess }: GuessInput
): Promise<GuessResult> {
  return db.transaction(async (tx) => {
    await tx.insert(dailyGames).values({ playerId, dailyNumber }).onConflictDoNothing();
    const [game] = await tx
      .select()
      .from(dailyGames)
      .where(gameOf(playerId, dailyNumber))
      .for("update");

    const isCurrentTurn =
      !game.finishedAt && game.attempts.length === round && game.remainingGuesses === remainingGuesses;
    if (!isCurrentTurn) {
      return { status: "stale", view: await buildView(tx, playerId, dailyNumber, game) };
    }

    const { answers, title } = getDailyAnime(pool, dailyNumber)[round];
    const correct = guess !== null && isCorrectGuess(guess, [title, ...answers]);
    const roundOver = correct || remainingGuesses === 1;
    const attempt = (correct ? MAX_GUESSES - remainingGuesses + 1 : 0) as Attempt;
    const next: Progress = roundOver
      ? { attempts: [...game.attempts, attempt], remainingGuesses: MAX_GUESSES }
      : { attempts: game.attempts, remainingGuesses: remainingGuesses - 1 };

    await tx
      .update(dailyGames)
      .set({
        ...next,
        points: pointsFor(next.attempts),
        finishedAt: next.attempts.length === DAILY_ROUNDS ? new Date() : null,
      })
      .where(eq(dailyGames.id, game.id));

    return {
      status: correct ? "correct" : roundOver ? "revealed" : "miss",
      view: await buildView(tx, playerId, dailyNumber, next),
    };
  });
}
