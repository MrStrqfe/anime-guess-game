import "server-only";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

// Works for both the live database and the local one.
export type Db = PgDatabase<PgQueryResultHKT>;

const LOCAL_DATA_DIR = ".data/postgres";

// postgres.js can misread an address with special characters in the password,
// and then puts part of the password in its error. So check it here first, and
// never repeat any of it.
function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  let isValid = false;
  try {
    const { protocol, hostname, username, password } = new URL(url);
    isValid =
      /^postgres(ql)?:$/.test(protocol) &&
      /\.supabase\.(com|co)$/.test(hostname) &&
      username !== "" &&
      password !== "" &&
      !url.includes("[YOUR-PASSWORD]");
  } catch {
    // Not an address at all.
  }
  if (!isValid) {
    throw new Error(
      "DATABASE_URL isn't valid. Copy Supabase's Transaction pooler address, put the password in, " +
        "and percent-encode any special characters in it"
    );
  }
  return url;
}

async function connect(): Promise<Db> {
  // Outside production this never looks at DATABASE_URL, so development can't
  // write to real players' games by accident.
  if (process.env.NODE_ENV !== "production") {
    const { createLocalDb } = await import("./localDb");
    return createLocalDb(LOCAL_DATA_DIR);
  }

  const url = requireDatabaseUrl();
  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);
  // Supabase's transaction pooler doesn't support prepared statements, and
  // each server instance only needs one connection. Vercel may pause an
  // instance for a while, so idle connections are closed rather than reused,
  // and connecting gives up before the browser does.
  return drizzle(
    postgres(url, { max: 1, prepare: false, ssl: "require", idle_timeout: 20, connect_timeout: 10 })
  );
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
