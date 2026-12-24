import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import { USERNAME_PATTERN } from "../game/friendsView";
import type { Db } from "./db";
import { usernames } from "./schema";

const DAYS_BETWEEN_CHANGES = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const createInviteCode = () => randomBytes(12).toString("base64url"); // 16 characters

export async function getUsername(db: Db, playerId: string) {
  const [row] = await db.select().from(usernames).where(eq(usernames.playerId, playerId));
  return row ?? null;
}

// When a Username changed at `changedAt` may change again. Null means now:
// the first change is free, in case of a typo.
export function renameAllowedAt(changedAt: Date | null, now: Date): Date | null {
  if (!changedAt) return null;
  const allowed = new Date(changedAt.getTime() + DAYS_BETWEEN_CHANGES * MS_PER_DAY);
  return allowed > now ? allowed : null;
}

// Postgres reports a broken "unique" rule as error 23505.
const isDuplicate = (error: unknown) =>
  error instanceof Error && (error.cause as { code?: string } | undefined)?.code === "23505";

// Chooses a Username, or changes it. The database decides who gets a name, so
// two people asking for the same one at once can't both have it.
export async function setUsername(
  db: Db,
  playerId: string,
  username: string,
  now: Date
): Promise<"ok" | "invalid" | "taken" | "too-soon"> {
  if (!USERNAME_PATTERN.test(username)) return "invalid";

  const current = await getUsername(db, playerId);
  if (!current) {
    await db
      .insert(usernames)
      .values({ playerId, username, inviteCode: createInviteCode() })
      .onConflictDoNothing();
    return (await getUsername(db, playerId))?.username === username ? "ok" : "taken";
  }

  if (current.username === username) return "ok";
  const lastAllowedChange = new Date(now.getTime() - DAYS_BETWEEN_CHANGES * MS_PER_DAY);
  try {
    const changed = await db
      .update(usernames)
      .set({ username, changedAt: now })
      .where(
        and(
          eq(usernames.playerId, playerId),
          or(isNull(usernames.changedAt), lte(usernames.changedAt, lastAllowedChange))
        )
      )
      .returning();
    return changed.length > 0 ? "ok" : "too-soon";
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
}

// Makes a new Invite Link, which turns the old one off. Null without a Username.
export async function newInviteCode(db: Db, playerId: string): Promise<string | null> {
  const [row] = await db
    .update(usernames)
    .set({ inviteCode: createInviteCode() })
    .where(eq(usernames.playerId, playerId))
    .returning();
  return row?.inviteCode ?? null;
}
