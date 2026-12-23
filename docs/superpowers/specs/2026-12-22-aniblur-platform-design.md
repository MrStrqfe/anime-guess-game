# AniBlur platform design

Agreed 2026-12-22. Terms are defined in `GLOSSARY.md`; the reasons behind the two least obvious choices are in `docs/adr/`.

## Goal

Rebuild AniBlur on Next.js, TypeScript and PostgreSQL, then add ways for players to compare results. It is a free, non-commercial portfolio project that should also be a good game. Design for about 100 regular players.

## The game

- **Daily:** ten anime, the same for everyone on a calendar date, changing at each player's local midnight. Each anime has three stages (8s, 30s, 60s) worth 100, 60 and 30 points, with 0 for a miss. Maximum 1000. One play per player.
- **Practice:** casual ten-round game, judged in the browser. No Streak and no effect on comparisons.
- **Distribution:** anonymous chart of Daily points, including Guests, for Today and This Week. Today groups by Daily number; weeks run Monday to Sunday. "You beat X%" appears only once there are at least 20 results.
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
| Guests | Supabase anonymous sign-in, created on the first Daily guess, protected by rate limits and Turnstile |
| Clips | Linked directly from AnimeThemes; bundled clips for Practice |
| Hosting | Vercel Hobby on a `.vercel.app` address |

Guests inactive for 90 days are deleted, but their anonymous points stay in the Distribution. Creating an Account converts the Guest, keeping their history.

## Database rules

- Until launch the old site uses the same database, so changes only add to it.
- `record_daily` accepts exactly three attempts, so ten-anime results need their own table.
- Every new table in the `public` schema has row-level security enabled with no browser policies, because Supabase exposes that schema to browsers.

## Stages

Each stage gets its own plan.

1. **Rebuild:** today's game in Next.js and TypeScript, still with three anime, on a preview address.
2. **Trusted Daily:** ten anime, Guest identities, server-judged guesses, resumable progress.
3. **Launch:** new site goes live, old site shows a notice. Guest Streaks restart. Old Practice streak data can then be removed.
4. **Distribution.**
5. **Friends.**

Ten anime arrives in stage 2, not stage 1, because stage 1 still records through `record_daily`.

## Decide before stage 2

- **Repeats.** The pool has 332 anime. At ten a day it repeats after about 33 days, down from about 110. Proposed: build a larger pool.
- **Existing Daily stats.** Old results are out of 300. Proposed: signed-in players keep their Streak, and points stats start fresh.

## Watch

- Ask Vercel whether a Buy Me a Coffee link is allowed on Hobby before adding one.
- Free Supabase projects pause after a week of inactivity.
- Moving to a custom domain later signs everyone out and resets Guest progress.
