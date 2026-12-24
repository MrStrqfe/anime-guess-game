-- Usernames and friendships, written only by the Next.js server.
-- Run once in the Supabase SQL Editor, after daily_games.sql. It only adds;
-- nothing existing changes.

create table public.usernames (
  player_id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  invite_code text not null unique,
  changed_at timestamptz                        -- null until the first change
);
-- "Jensen" and "jensen" are the same name.
create unique index usernames_name on public.usernames (lower(username));

create table public.friendships (
  id bigint generated always as identity primary key,
  requester_id uuid not null references public.usernames(player_id) on delete cascade,
  addressee_id uuid not null references public.usernames(player_id) on delete cascade,
  -- In 'declined' and 'removed' the addressee is the one who doesn't want it.
  status text not null check (status in ('pending', 'accepted', 'declined', 'removed')),
  check (requester_id <> addressee_id)
);
-- One row per pair, whoever asked.
create unique index friendships_pair on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_requester on public.friendships (requester_id);
create index friendships_addressee on public.friendships (addressee_id);

-- No policies on purpose: browsers can't read or write these tables at all.
alter table public.usernames enable row level security;
alter table public.friendships enable row level security;
revoke all on public.usernames, public.friendships from anon, authenticated;
