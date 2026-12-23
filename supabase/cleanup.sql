-- Deletes Guests who haven't played for 90 days, once a day at 09:00 UTC.
-- Run once in the Supabase SQL Editor, after daily_games.sql. Running it again
-- replaces the job.

create extension if not exists pg_cron;

select cron.schedule('delete-inactive-guests', '0 9 * * *', $$
  delete from auth.users u
  where u.is_anonymous
    and u.created_at < now() - interval '90 days'
    and not exists (
      select 1 from public.daily_games g
      where g.player_id = u.id and g.started_at > now() - interval '90 days'
    );
  delete from public.daily_games where player_id is null and finished_at is null;
$$);
