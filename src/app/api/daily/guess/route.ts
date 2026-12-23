import { DAILY_ROUNDS, MAX_GUESSES } from "../../../../game/daily";
import type { GuessInput } from "../../../../game/dailyView";
import { getPlayer } from "../../../../server/auth";
import { submitGuess } from "../../../../server/dailyService";
import { getDb } from "../../../../server/db";
import { HttpError, readBody, requireOpenDaily, route } from "../../../../server/http";

const MAX_GUESS_LENGTH = 200;

function requireWholeNumber(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, "Invalid guess");
  }
  return value;
}

function parseGuess(body: Record<string, unknown>): GuessInput {
  const { guess } = body;
  const isValid = guess === null || (typeof guess === "string" && guess.length <= MAX_GUESS_LENGTH);
  if (!isValid) throw new HttpError(400, "Invalid guess");
  return {
    dailyNumber: requireOpenDaily(body.dailyNumber),
    round: requireWholeNumber(body.round, 0, DAILY_ROUNDS - 1),
    remainingGuesses: requireWholeNumber(body.remainingGuesses, 1, MAX_GUESSES),
    guess,
  };
}

export const POST = route(async (request) => {
  const player = await getPlayer(request);
  if (!player) throw new HttpError(401, "Unknown player");
  const input = parseGuess(await readBody(request));
  return submitGuess(await getDb(), player.id, input);
});
