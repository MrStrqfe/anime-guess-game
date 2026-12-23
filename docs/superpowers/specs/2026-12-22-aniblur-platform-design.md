# AniBlur platform design

Agreed 2026-12-22. Terms are defined in `GLOSSARY.md`; the reasons behind the two least obvious choices are in `docs/adr/`.

## Goal

Rebuild AniBlur on Next.js, TypeScript and PostgreSQL, then add ways for players to compare results. It is a free, non-commercial portfolio project that should also be a good game. Design for about 100 regular players.

## The game

- **Daily:** ten anime, the same for everyone on a calendar date, changing at each player's local midnight. Each anime has three stages (8s, 30s, 60s) worth 100, 60 and 30 points, with 0 for a miss. Maximum 1000. One play per player. Each day has 4 very popular, 4 fairly popular and 2 lesser-known anime, most popular first. Leaving partway resumes at the same point that day; only a Finished Daily counts.
- **Practice:** casual ten-round game, judged in the browser. No stats, no Streak and no effect on comparisons.
- **Distribution:** anonymous chart of Daily points, including Guests, for Today and This Week. Today groups by Daily number; weeks run Monday to Sunday. The chart shows from the first result; "You beat X%" appears only once there are at least 20.
- **Friends:** mutual (request and accept), added by username or invite link. Both people need an Account and a unique username, chosen when they first open Friends.
- **Friends Leaderboard:** Today and This Week, by total Daily points. Ties share a rank, with no speed tiebreaker.
- **Out of scope:** public named leaderboard, chat, activity feed, payments.

## Technology

| Part | Choice |
|---|---|
| Frontend and backend | Next.js App Router, TypeScript |
| Database and login | Existing Supabase project |
| Database access | Drizzle, server only |
| Rules | One TypeScript module with no browser or framework imports |
| Guests | Supabase anonymous sign-in, created on the first Daily guess, protected by Supabase's rate limits. Turnstile only if bots become a problem |
| Clips | Linked directly from AnimeThemes; bundled clips for Practice |
| Hosting | Vercel Hobby on a `.vercel.app` address |

Guests inactive for 90 days are deleted, but their anonymous points stay in the Distribution. A Guest who creates an Account keeps their history. One who signs in to an Account that already has history brings only today's Daily, and only if that Account has not started it.

## Database rules

- Until launch the old site uses the same database, so changes only add to it.
- Ten-anime results get their own table, `daily_games`.
- Every new table in the `public` schema has row-level security enabled with no browser policies, because Supabase exposes that schema to browsers.

## Stages

Each stage gets its own plan.

1. **Rebuild:** today's game in Next.js and TypeScript, still with three anime, on a preview address.
2. **Trusted Daily:** ten anime, Guest identities, server-judged guesses, resumable progress.
3. **Launch:** as soon as stage 2 is tested. New site goes live, old site shows a notice. Guest Streaks restart. Old Practice streak data can then be removed.
4. **Distribution.**
5. **Friends.**

Ten anime arrives in stage 2, not stage 1, because stage 1 still records through `record_daily`.

## Decided for stage 2

- **Pool:** built from the 1000 most popular TV anime, which gives 698 anime and 69 days without repeats.
- **Nothing old is carried over.** Accounts still work, but Streaks and stats start from zero. Old tables are left alone, unused.
- **Numbering** restarts at Daily #1 on launch day.
- **Midnight:** a page left open can finish the Daily it started. Opening or refreshing the page gives the new one.
- **Testing:** no second Supabase project. Automated tests use a throwaway local database.

## Decided for stage 4

- **This Week** compares each player's total points since Monday, as the Friends Leaderboard will.
- **"You beat X%"** counts only players who scored lower, out of everyone else, rounded down. It is hidden at 0%.
- **Placement:** the results screen gets three tabs, My anime, Today and This Week. The percentage for Today sits under the score.
- **Access:** only after finishing that Daily.
- **Sharing:** the percentage is not in the share text, because it keeps changing.
- **One person, one result:** when a Guest signs in to an Account that has already started the same Daily, the Guest's copy is removed.

## Watch

- Ask Vercel whether a Buy Me a Coffee link is allowed on Hobby before adding one.
- Free Supabase projects pause after a week of inactivity.
- Moving to a custom domain later signs everyone out and resets Guest progress.
