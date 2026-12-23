import type { DailyStats, DailyView, GuessInput, GuessResult } from "../game/dailyView";

const TIMEOUT_MS = 15_000;

// The server answered, but refused. Anything else thrown here means it
// couldn't be reached.
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`The server answered with status ${status}`);
  }
}

async function request<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export function fetchDaily(dailyNumber: number, token: string | null): Promise<DailyView> {
  return request(`/api/daily?number=${dailyNumber}`, token);
}

export function sendGuess(input: GuessInput, token: string): Promise<GuessResult> {
  return request("/api/daily/guess", token, input);
}

// Moves a Guest's games to the Account that `token` belongs to.
export async function claimGuest(guestToken: string, token: string): Promise<void> {
  await request("/api/daily/claim", token, { guestToken });
}

export function fetchStats(dailyNumber: number, token: string): Promise<DailyStats> {
  return request(`/api/stats?number=${dailyNumber}`, token);
}
