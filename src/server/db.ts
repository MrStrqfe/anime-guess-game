import "server-only";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

// Works for both the live database and the local one.
export type Db = PgDatabase<PgQueryResultHKT>;

const LOCAL_DATA_DIR = ".data/postgres";

async function connect(): Promise<Db> {
  // Outside production this never looks at DATABASE_URL, so development can't
  // write to real players' games by accident.
  if (process.env.NODE_ENV !== "production") {
    const { createLocalDb } = await import("./localDb");
    return createLocalDb(LOCAL_DATA_DIR);
  }

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);
  // Supabase's transaction pooler doesn't support prepared statements, and
  // each server instance only needs one connection.
  return drizzle(postgres(url, { max: 1, prepare: false, ssl: "require" }));
}

// One connection per process. It lives on globalThis because `next dev`
// reloads this module whenever the code changes.
const shared = globalThis as typeof globalThis & { __db?: Promise<Db> };

export function getDb(): Promise<Db> {
  shared.__db ??= connect().catch((error) => {
    shared.__db = undefined; // let the next request try again
    throw error;
  });
  return shared.__db;
}
