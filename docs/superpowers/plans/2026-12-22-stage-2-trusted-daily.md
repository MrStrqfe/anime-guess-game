# Stage 2: Trusted Daily Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ten-anime Daily judged and saved by the server, playable by Guests, then launched as the main site.

**Architecture:** The browser sends each guess to Next.js route handlers, which own the answers, judge the guess with the existing rules, and save progress in Postgres. Every response is a `DailyView`: only what the player is allowed to see. Guests are Supabase anonymous users created on their first guess.

**Tech Stack:** Next.js 16.5, TypeScript, Drizzle ORM 0.45, postgres.js 4, PGlite (tests and local development), Supabase Auth, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-aniblur-platform-design.md`

## Global Constraints

- Ten anime a day: 4 very popular, 4 fairly popular, 2 lesser known, played most popular first. Points 100 / 60 / 30 / 0, maximum 1000.
- `src/game/` keeps no React, Next.js, Supabase or browser imports.
- Answers, future picks and locked hints never reach the browser. Clip addresses do (ADR-0002).
- Database changes only add. Never alter or drop `profiles`, `daily_results`, `record_game` or `record_daily`.
- New tables have row-level security on and no policies.
- `DATABASE_URL` is a secret: never logged, committed or prefixed with `NEXT_PUBLIC_`.
- Tests and `npm run dev` never write to the live database.
- The user commits, pushes, and changes dashboards. At each **Checkpoint**, give them the commit message.

## Review Focus

1. The same guess sent twice (double-click, two tabs): it is judged once. (Task 3)
2. Connection drops while sending a guess: the guess stays in the box and is not spent. (Task 5)
3. Midnight passes mid-game: an open page finishes its Daily; a refresh gives the new one. (Tasks 3 and 5)
4. Guest signs in to an Account that already played today: the Account's Daily is untouched. (Task 4)
5. A clip fails to load: it retries, then offers "Try again", and costs no guess. (Task 6)

## File Structure

| Path | Responsibility |
|---|---|
| `src/game/daily.ts` | Daily rules (changed: ten anime, popularity groups) |
| `src/game/streak.ts` | Streak from a list of finished Daily numbers |
| `src/server/dailyPool.json` | Pool, now server-only |
| `public/data/titles.json` | Titles for suggestions; gives nothing away about any day |
| `supabase/daily_games.sql` | New table; the user runs it once |
| `supabase/cleanup.sql` | Scheduled deletion of inactive Guests |
| `src/server/schema.ts`, `db.ts` | Drizzle table and connection |
| `src/server/dailyService.ts` | Load, judge, claim and stats, given a database |
| `src/server/auth.ts` | Turns a request's token into a player |
| `src/app/api/daily/route.ts`, `guess/route.ts`, `claim/route.ts`, `src/app/api/stats/route.ts` | Thin HTTP layer |
| `src/api/daily.ts` | Browser calls to those routes |

---

### Task 1: Ten-anime rules and the new pool

**Files:**
- Modify: `src/game/daily.ts`, `src/game/daily.test.ts`, `scripts/build-daily-pool.mjs`, `package.json`
- Create: `src/game/streak.ts`, `src/game/streak.test.ts`, `src/server/dailyPool.json`, `public/data/titles.json`
- Delete (in Task 5, once unused): `public/data/dailyPool.json`

**Interfaces:**
- Produces, in `daily.ts`: `DAILY_ROUNDS = 10`, `MAX_DAILY_POINTS = 1000`, `getDailyAnime(pool: PoolAnime[], dailyNumber: number): PoolAnime[]`, `getDailyNumber(date: Date): number` (renamed from `getPuzzleNumber`), `interface TitleEntry { malId: number | null; title: string; answers: string[] }`, `searchTitles(titles: TitleEntry[], query: string, limit?: number)` (replaces `searchPool`)
- Produces, in `streak.ts`: `getStreak(finished: number[], today: number): { current: number; longest: number }`

The pool file stays in popularity order. The groups are its first 40%, next 40% and last 20%. Each group is shuffled once with its own fixed seed (`0x41b1`, `0x41b2`, `0x41b3`) and dealt 4, 4 and 2 a day, wrapping round when it runs out.

- [ ] **Step 1:** Write the failing tests:
  - `each day has 4, 4 and 2 from the three popularity groups`, for days 1 to 200.
  - `the most popular anime comes first`: pool positions rise through each day.
  - `no anime repeats within 70 days`, using the real pool.
  - `picks are the same every time`: days 1 and 50 match a snapshot written from the first passing run.
  - `searching ignores apostrophes and punctuation`: `hells paradise` finds `Hell’s Paradise`.
  - `getStreak`: `[]` gives 0 and 0; `[1,2,3]` on day 3 or 4 gives current 3; on day 5 gives current 0, longest 3; `[1,2,4]` on day 4 gives current 1, longest 2.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3:** In the pool script, set `POOL_SIZE = 1000`, write the pool to `src/server/dailyPool.json` and the titles, sorted alphabetically, to `public/data/titles.json`. Drop leftover sequels: titles with `Season 2` or higher, or ending in `II`, `III` or `IV`. Keep "Natsume's Book of Friends Season 1" and "Yakuza Fiancé: Raise wa Tanin ga Ii".
- [ ] **Step 4:** Run `npm run build:pool`. Expected: about 700 anime. Read the dropped list and a sample of each group, and show the user anything doubtful.
- [ ] **Step 5:** Implement the rules. `searchTitles` compares with `normalizeTitle`.
- [ ] **Step 6:** Set `test` to `TZ=America/Edmonton vitest run` and add `"engines": { "node": ">=22.18" }`. Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Checkpoint:** `feat: ten-anime Daily rules and a larger pool`

Pushing deploys the live preview, which needs the database set up first. **The user commits after each task but does not push until Task 7, Step 4.** The game is not playable between Tasks 1 and 5.

### Task 2: Database table and connection

**Files:**
- Create: `supabase/daily_games.sql`, `supabase/cleanup.sql`, `src/server/schema.ts`, `src/server/db.ts`, `src/server/localDb.ts`, `src/server/schema.test.ts`
- Modify: `.env.example`, `.gitignore`, `next.config.ts`

**Interfaces:**
- Produces: `dailyGames` (Drizzle table), `type Db`, `getDb(): Promise<Db>`, `createLocalDb(dataDir?: string): Promise<Db>`

```sql
create table public.daily_games (
  id bigint generated always as identity primary key,
  player_id uuid references auth.users(id) on delete set null,
  daily_number int not null,
  attempts smallint[] not null default '{}',   -- per anime: 1-3, or 0 for a miss
  remaining_guesses smallint not null default 3 check (remaining_guesses between 1 and 3),
  points smallint not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,                      -- set only by the tenth anime
  unique (player_id, daily_number)
);
create index daily_games_finished on public.daily_games (daily_number) where finished_at is not null;
alter table public.daily_games enable row level security;
revoke all on public.daily_games from anon, authenticated;
```

`player_id` becomes null when a Guest is deleted, so their points stay in the Distribution.

- [ ] **Step 1:** Install `drizzle-orm postgres server-only`, and `@electric-sql/pglite` as a dev dependency. Write failing tests: `the Drizzle table matches the SQL file` (insert and read a row through Drizzle), and `deleting a player keeps their points`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Write the SQL and schema. `createLocalDb` starts PGlite, creates a stand-in `auth.users` table and the `anon` and `authenticated` roles, and runs `daily_games.sql`. A trigger adds unknown players to the stand-in table.
- [ ] **Step 4:** Write `getDb`. With `DATABASE_URL` in production it uses postgres.js with `{ max: 1, prepare: false, ssl: "require" }`, as Supabase's transaction pooler needs. In development it always uses PGlite in `.data/` (git-ignored). In production without `DATABASE_URL` it throws `DATABASE_URL is not set`. Keep one connection per process.
- [ ] **Step 5:** Write `cleanup.sql`: a daily `pg_cron` job that deletes anonymous users created over 90 days ago with no `daily_games.started_at` in the last 90 days, then deletes unfinished games with no player.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck`, `npm run build`. Expected: PASS.
- [ ] **Checkpoint:** `feat: add the daily_games table and server database access`

### Task 3: Judge the Daily on the server

**Files:**
- Create: `src/server/dailyService.ts`, `src/server/dailyService.test.ts`

**Interfaces:**
- Consumes: Task 1's rules, `isCorrectGuess`, `Db`, `createLocalDb`.
- Produces:

```ts
interface DailyView {
  dailyNumber: number;
  attempts: Attempt[];          // finished anime so far
  titles: string[];             // their answers, same order
  points: number;
  finished: boolean;
  current: { clipUrl: string; hints: string[]; remainingGuesses: number } | null; // unlocked hints only
  streak: { current: number; longest: number };
}
interface GuessInput { dailyNumber: number; round: number; remainingGuesses: number; guess: string | null } // null = Skip
type GuessResult =
  | { status: "correct" | "miss" | "revealed"; view: DailyView }  // revealed = last guess missed
  | { status: "stale"; view: DailyView };                         // not the turn the player was on

isOpenDaily(dailyNumber: number, now: Date): boolean
getDailyView(db: Db, playerId: string | null, dailyNumber: number): Promise<DailyView>
submitGuess(db: Db, playerId: string, input: GuessInput): Promise<GuessResult>
```

`isOpenDaily` allows the UTC date's Daily and one either side, never below 1. That covers every time zone, and pages left open past midnight.

- [ ] **Step 1:** Write the failing tests against `createLocalDb()`:
  - `a new player sees the first clip, no answers and no hints`.
  - `the view never contains the current title, future titles or locked hints`: search the JSON for them.
  - `solving on each stage scores 100, 60 and 30`.
  - `a miss or a Skip unlocks one hint and costs one guess`.
  - `a third miss reveals the title and moves on with 0 points`.
  - `leaving after six anime resumes at the seventh`.
  - `the same guess sent twice is judged once`: two `submitGuess` calls in parallel with the same input give one judged result and one `stale`.
  - `the tenth anime finishes the Daily and extends the Streak`; `nine do not`.
  - `a finished Daily cannot be changed`.
  - `isOpenDaily` accepts yesterday, today and tomorrow, and refuses two days away and 0.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `submitGuess` runs in one transaction: insert the row if missing (`on conflict do nothing`), `select … for update`, compare `round` and `remainingGuesses`, judge, update.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Checkpoint:** `feat: judge Daily guesses on the server`

### Task 4: Players, routes and signing in

**Files:**
- Create: `src/server/auth.ts`, the four route files, `src/api/daily.ts`, `src/server/claim.test.ts`, `src/app/api/daily/routes.test.ts`
- Modify: `src/server/dailyService.ts`, `src/context/AuthContext.tsx`, `src/context/AuthContext.test.tsx`

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - Server: `getPlayer(request: Request): Promise<{ id: string; isGuest: boolean } | null>`; `claimGuestGames(db: Db, guestId: string, accountId: string, now: Date): Promise<void>`; `getStats(db: Db, playerId: string, dailyNumber: number): Promise<DailyStats>`; `interface DailyStats { played: number; best: number; average: number; perfect: number; streak: { current: number; longest: number } }`
  - Browser: `fetchDaily(dailyNumber: number, token: string | null): Promise<DailyView>`, `sendGuess(input: GuessInput, token: string): Promise<GuessResult>`, `claimGuest(guestToken: string, token: string): Promise<void>`, `fetchStats(dailyNumber: number, token: string): Promise<DailyStats>`
  - `useAuth()`: `user` is null for Guests; adds `getToken(): Promise<string | null>` and `ensurePlayer(): Promise<string>`, which signs in anonymously when there is no session.

| Route | Body or query | Errors |
|---|---|---|
| `GET /api/daily?number=N` | token optional | 400 bad or closed number, 401 bad token |
| `POST /api/daily/guess` | `GuessInput`, guess up to 200 characters | 400, 401 |
| `POST /api/daily/claim` | `{ guestToken }` | 400 unless the token belongs to a Guest, 401 |
| `GET /api/stats?number=N` | token of an Account | 401 |

`getPlayer` checks the token with Supabase's `auth.getUser`. Responses use `Cache-Control: no-store`. Unexpected errors return 500 with no detail and are logged on the server without tokens. In development, any Daily number of 1 or more is open, so `?day=N` still works.

**Claim rule:** if the Account has no games, all the Guest's games move to it. Otherwise only an open Daily moves, and only if the Account has no game for that number.

- [ ] **Step 1:** Write failing claim tests: `a new Account receives all the Guest's games`; `an existing Account receives today's Daily if it has not started`; `an Account that already played today keeps its own`; `claiming twice changes nothing`.
- [ ] **Step 2:** Write failing route tests with `getPlayer` mocked: each error above, plus `a valid guess returns a view`.
- [ ] **Step 3:** Write failing `AuthContext` tests: `a Guest is not shown as signed in`; `ensurePlayer creates only one Guest when called twice at once`; `signing in from a Guest session claims their games`, including after returning from Google.
- [ ] **Step 4:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 5:** Implement. Before any sign-in or sign-up, save the Guest's token under `guest-token`; once an Account session appears, call `claimGuest` and remove it. If the claim fails, sign-in still succeeds.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck`, `npm run build`. Expected: PASS.
- [ ] **Checkpoint:** `feat: add Daily routes, Guest players and claiming`

### Task 5: Connect the game to the server

**Files:**
- Modify: `src/game/reducer.ts`, `src/hooks/useGameState.ts`, `src/hooks/useDaily.ts`, `src/components/Game.tsx`, `DailyResultPopup.tsx`, `StatsPopup.tsx`, `ScorePopup.tsx`, `src/lib/dayOverride.ts`, and their tests
- Delete: `src/lib/dailyProgress.ts` and its test, `src/lib/dailyPoolLoader.ts`, `src/api/stats.ts`, `public/data/dailyPool.json`

**Interfaces:**
- Consumes: Task 4's browser functions, `ensurePlayer`, `getToken`.
- Produces: reducer actions `{ type: "DAILY_LOADED"; view: DailyView }`, `{ type: "DAILY_SENDING" }`, `{ type: "DAILY_JUDGED"; result: GuessResult; skipped: boolean }`, `{ type: "DAILY_SEND_FAILED" }`; state field `sending: boolean`. `DailyView` and `GuessResult` types move to `src/game/dailyView.ts` so both sides share them.

On a reveal the reducer shows the finished anime's title and keeps its clip until `CONTINUE`, which applies the stored view. `stale` applies the new view at once.

- [ ] **Step 1:** Write failing reducer tests: loading a view partway shows the right round and score; a reveal waits for `CONTINUE`; the tenth `CONTINUE` opens the results; `DAILY_SEND_FAILED` keeps the typed guess and remaining guesses.
- [ ] **Step 2:** Update `Game.test.tsx` with `src/api/daily` mocked. New failing tests: `a failed guess shows a message and can be sent again`; `Submit and Skip are disabled while a guess is sending`; `a page left open past midnight keeps playing its Daily`; `the Daily falls back to Practice when the server cannot be reached`.
- [ ] **Step 3:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 4:** Implement. The message for a failed guess is "Couldn't send your guess — try again". Suggestions in the Daily come from `/data/titles.json`.
- [ ] **Step 5:** Results sheet: ten rows must fit a 390 × 844 phone, scrolling inside the sheet if needed; share text has ten squares on one line. My Stats shows only Daily tiles from `fetchStats`. Practice records nothing, so `ScorePopup` loses its "saved" and "sign in" lines.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck`, `npm run build`. Then play a full Daily in a browser with `npm run dev`: leave at the seventh anime, reload, finish, and check desktop and phone screenshots.
- [ ] **Step 7:** Search the built browser files for a pool-only hint, such as `Main character: E. Yeager`. Expected: no match.
- [ ] **Checkpoint:** `feat: play the Daily through the server`

### Task 6: Clip retries and leftover fixes

**Files:**
- Modify: `src/components/VideoPlayer.tsx`, `src/hooks/useGameState.ts`, `src/game/reducer.ts`
- Test: `src/components/VideoPlayer.test.tsx`, `src/hooks/useGameState.test.ts`

- [ ] **Step 1:** Write failing tests:
  - `a clip that fails is retried after 1 and 3 seconds`.
  - `after two retries the player sees "Couldn't load this clip" and a Try again button`.
  - `a new clip starts with fresh retries`.
  - `a Library load that finishes after switching to the Daily is ignored`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Retry with `video.load()`. In `useGameState`, number each load request and ignore any that is no longer the latest.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`, `npm run build`. Expected: PASS.
- [ ] **Checkpoint:** `fix: retry failed clips and ignore late Library loads`

### Task 7: Go live

- [ ] **Step 1 (user, Supabase):** Run `daily_games.sql` in the SQL Editor. Turn on anonymous sign-ins under Authentication, and check that "Confirm email" is off. Turn on the `pg_cron` extension, then run `cleanup.sql`.
- [ ] **Step 2 (user, Vercel):** Add `DATABASE_URL`, type **Secret**, for Production and Preview: Supabase's Connect button, Transaction pooler, port 6543, with the database password filled in and any special characters percent-encoded. It must not be shared in chat. Set the function region (Settings, Functions) to the one nearest the Supabase project.
- [ ] **Step 3:** Run the independent review of the whole stage and fix what matters.
- [ ] **Step 4:** Set `LAUNCH_DATE` to the actual launch day, never a future one (that closes the Daily until then), run every check, update the README, and have the user push.
- [ ] **Step 5:** On the live address, check as a Guest: play all ten, leaving partway once. With the user: sign up from a Guest session and keep the result, sign in with Google, see My Stats, play on a phone, type an email address by hand, and sign out on one device while playing on another. Send the same guess twice at once and confirm it is judged once. Confirm that a browser using the publishable key cannot read `daily_games`.
- [ ] **Step 6 (user, Supabase):** Clear test results with `truncate public.daily_games;`. This deletes every row in that table, so do it only before announcing the site.
- [ ] **Step 7:** On `master`, replace the old game with a "We've moved" page linking to the new address. Keep its service worker plugin, so returning players' cached copies update. Check locally before the user pushes.
- [ ] **Step 8 (user, GitHub):** Make `nextjs` the default branch. `master` stays as the old site's notice, so the two never need merging. Then set Supabase's Site URL to the new address.
- [ ] **Checkpoint:** `chore: launch the new site`
