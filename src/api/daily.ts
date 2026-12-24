import type { Distributions } from "../game/distribution";
import type { DailyStats, DailyView, GuessInput, GuessResult } from "../game/dailyView";
import { request, withRetries } from "./request";

export { ApiError } from "./request";

export function fetchDaily(dailyNumber: number, token: string | null): Promise<DailyView> {
  return withRetries(() => request(`/api/daily?number=${dailyNumber}`, token));
}

// Not repeated automatically: the player decides whether to send it again.
export function sendGuess(input: GuessInput, token: string): Promise<GuessResult> {
  return request("/api/daily/guess", token, input);
}

// Moves a Guest's games to the Account that `token` belongs to.
export async function claimGuest(guestToken: string, token: string): Promise<void> {
  await withRetries(() => request("/api/daily/claim", token, { guestToken }));
}

export function fetchStats(dailyNumber: number, token: string): Promise<DailyStats> {
  return request(`/api/stats?number=${dailyNumber}`, token);
}

export function fetchDistributions(dailyNumber: number, token: string): Promise<Distributions> {
  return withRetries(() => request(`/api/distribution?number=${dailyNumber}`, token));
}
