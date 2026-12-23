-- One row per player per Daily, written only by the Next.js server.
-- Run once in the Supabase SQL Editor. It only adds; nothing existing changes.

create table public.daily_games (
  id bigint generated always as identity primary key,
  -- Guests are Supabase anonymous users, so they are in auth.users too. When a
  -- player is deleted their row stays, without a name, for the Distribution.
  player_id uuid references auth.users(id) on delete set null,
  daily_number int not null,
  attempts smallint[] not null default '{}',   -- per anime: 1-3, or 0 for a miss
  remaining_guesses smallint not null default 3 check (remaining_guesses between 1 and 3),
  points smallint not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,                      -- set only by the tenth anime
  unique (player_id, daily_number)
);

create index daily_games_finished on public.daily_games (daily_number)
  where finished_at is not null;

-- No policies on purpose: browsers can't read or write this table at all.
alter table public.daily_games enable row level security;
revoke all on public.daily_games from anon, authenticated;
