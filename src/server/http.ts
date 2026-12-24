import "server-only";
import { getPlayer, type Player } from "./auth";
import { isOpenDaily } from "./dailyService";
import type { Db } from "./db";
import { getUsername } from "./usernameService";

// Thrown by a route to answer with an error status.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

// Wraps a route: whatever it returns is sent as JSON, and errors become a
// status. Unexpected errors are logged here and never described to the caller.
export function route(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    const reply = (body: unknown, status: number) =>
      Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
    try {
      return reply(await handler(request), 200);
    } catch (error) {
      if (error instanceof HttpError) return reply({ error: error.message }, error.status);
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, error);
      return reply({ error: "Something went wrong" }, 500);
    }
  };
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) throw new HttpError(400, "Expected a JSON object");
  return body as Record<string, unknown>;
}

export async function requireAccount(request: Request): Promise<Player> {
  const player = await getPlayer(request);
  if (!player || player.isGuest) throw new HttpError(401, "Sign in first");
  return player;
}

export async function requireUsername(db: Db, playerId: string): Promise<void> {
  if (!(await getUsername(db, playerId))) throw new HttpError(409, "Choose a Username first");
}

const MAX_DAILY_NUMBER = 1_000_000;

// In development every Daily is open, so ?day=N can preview any of them.
export function requireOpenDaily(value: unknown): number {
  const isNumber = typeof value === "number" && Number.isInteger(value);
  const isOpen =
    isNumber &&
    (process.env.NODE_ENV === "development"
      ? value >= 1 && value <= MAX_DAILY_NUMBER
      : isOpenDaily(value, new Date()));
  if (!isOpen) throw new HttpError(400, "That Daily isn't open");
  return value;
}

export function dailyNumberFrom(request: Request): number {
  const value = new URL(request.url).searchParams.get("number");
  return requireOpenDaily(value ? Number(value) : null);
}
