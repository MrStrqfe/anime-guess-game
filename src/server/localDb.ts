import { mkdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { Db } from "./db";

// What daily_games.sql expects to find in a Supabase database. Real players
// are created by Supabase; here, any id that plays is added automatically.
const SUPABASE_STAND_IN = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    is_anonymous boolean not null default true,
    created_at timestamptz not null default now()
  );
`;
const ADD_UNKNOWN_PLAYERS = `
  create function auth.add_unknown_player() returns trigger language plpgsql as $$
  begin
    if new.player_id is not null then
      insert into auth.users (id) values (new.player_id) on conflict do nothing;
    end if;
    return new;
  end $$;
  create trigger add_unknown_player before insert or update on public.daily_games
    for each row execute function auth.add_unknown_player();
`;

// Postgres running inside Node, for tests and `npm run dev`, so neither ever
// touches the live database. Kept in memory unless given a folder.
export async function createLocalDb(dataDir?: string): Promise<Db> {
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client);
  const { rows } = await db.execute<{ found: boolean }>(
    sql`select to_regclass('public.daily_games') is not null as found`
  );
  if (!rows[0].found) {
    const table = readFileSync("supabase/daily_games.sql", "utf8");
    await client.exec(`begin; ${SUPABASE_STAND_IN} ${table} ${ADD_UNKNOWN_PLAYERS} commit;`);
  }
  return db;
}
