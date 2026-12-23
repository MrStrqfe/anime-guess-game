import "server-only";
import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import {
  DAILY_ROUNDS,
  getDailyAnime,
  getDailyNumber,
  MAX_DAILY_POINTS,
  MAX_GUESSES,
  pointsFor,
  type Attempt,
  type PoolAnime,
} from "../game/daily";
import type { DailyStats, DailyView, GuessInput, GuessResult } from "../game/dailyView";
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

// Every Finished Daily up to and including `upTo`.
function finishedGames(db: Db, playerId: string, upTo: number) {
  return db
    .select({ dailyNumber: dailyGames.dailyNumber, points: dailyGames.points })
    .from(dailyGames)
    .where(
      and(
        eq(dailyGames.playerId, playerId),
        isNotNull(dailyGames.finishedAt),
        lte(dailyGames.dailyNumber, upTo)
      )
    );
}

async function buildView(
  db: Db,
  playerId: string | null,
  dailyNumber: number,
  { attempts, remainingGuesses }: Progress
): Promise<DailyView> {
  const anime = getDailyAnime(pool, dailyNumber);
  const current = anime[attempts.length]; // undefined once finished
  const finished = playerId ? await finishedGames(db, playerId, dailyNumber) : [];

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
      finished.map((game) => game.dailyNumber),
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
    // Only a first turn starts a game. One sent for any other turn isn't judged,
    // and must not leave an empty game that stops a Guest's from moving here.
    if (round === 0 && remainingGuesses === MAX_GUESSES) {
      await tx.insert(dailyGames).values({ playerId, dailyNumber }).onConflictDoNothing();
    }
    const [game] = await tx
      .select()
      .from(dailyGames)
      .where(gameOf(playerId, dailyNumber))
      .for("update");

    if (!game) {
      return { status: "stale", view: await buildView(tx, playerId, dailyNumber, NOT_STARTED) };
    }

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

// Moves a Guest's games to the Account they just signed in to. A new Account
// gets everything. One with its own history only gets a Daily that is still
// open, and only if it hasn't started that one, so nobody plays a day twice.
// The Guest's copy of a Daily the Account already has is removed, so that one
// person isn't in the Distribution twice.
export async function claimGuestGames(
  db: Db,
  guestId: string,
  accountId: string,
  now: Date
): Promise<void> {
  await db.transaction(async (tx) => {
    const numbersOf = async (playerId: string) => {
      const games = await tx
        .select({ dailyNumber: dailyGames.dailyNumber })
        .from(dailyGames)
        .where(eq(dailyGames.playerId, playerId));
      return games.map((game) => game.dailyNumber);
    };
    const accountGames = await numbersOf(accountId);
    const guestGames = await numbersOf(guestId);
    const moving = accountGames.length
      ? guestGames.filter((n) => isOpenDaily(n, now) && !accountGames.includes(n))
      : guestGames;
    const duplicates = guestGames.filter((n) => accountGames.includes(n));
    const guestGamesIn = (numbers: number[]) =>
      and(eq(dailyGames.playerId, guestId), inArray(dailyGames.dailyNumber, numbers));
    if (duplicates.length > 0) await tx.delete(dailyGames).where(guestGamesIn(duplicates));
    if (moving.length > 0) {
      await tx.update(dailyGames).set({ playerId: accountId }).where(guestGamesIn(moving));
    }
  });
}

export async function getStats(db: Db, playerId: string, dailyNumber: number): Promise<DailyStats> {
  const games = await finishedGames(db, playerId, dailyNumber);
  const points = games.map((game) => game.points);
  const total = points.reduce((sum, value) => sum + value, 0);
  return {
    played: games.length,
    best: Math.max(0, ...points),
    average: games.length ? Math.round(total / games.length) : 0,
    perfect: points.filter((value) => value === MAX_DAILY_POINTS).length,
    streak: getStreak(
      games.map((game) => game.dailyNumber),
      dailyNumber
    ),
  };
}
