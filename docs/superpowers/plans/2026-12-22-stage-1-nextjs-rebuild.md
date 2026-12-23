# Stage 1: Next.js Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run today's AniBlur on Next.js and TypeScript, with tested rules and the same behaviour, on a preview address.

**Architecture:** Next.js replaces Vite in this repo on a `nextjs` branch, while `master` keeps deploying the old site. The game renders only in the browser for now, because it depends on local storage and local dates. Rules move into `src/game/`, which has no React or browser imports so the stage 2 server can use it.

**Tech Stack:** Next.js 16.5, React 19, TypeScript 5, Tailwind 4, Vitest, Supabase.

**Spec:** `docs/superpowers/specs/2026-12-22-aniblur-platform-design.md`

## Global Constraints

- The Daily stays at **three** anime in this stage; `record_daily` rejects anything else.
- No database changes. No visual redesign.
- `src/game/` imports nothing from React, Next.js, Supabase or browser globals.
- The pool contents, shuffle seed `0x41b1` and launch date 2026-11-08 do not change.
- Do not edit `.github/workflows/deploy.yml`; it deploys only from `master`. Do not merge this branch into `master` before stage 3.
- `git add`, `git commit` and `git push` are blocked for Claude. At each **Checkpoint**, stop and give the user the suggested commit message.

## Review Focus

1. Google/Discord sign-in returning to the site in a fresh browser: the player ends up signed in. (Task 4)
2. Local storage blocked: the game still loads and plays. (Task 4)
3. Refreshing partway through an anime: spent guesses stay spent. (Task 3)
4. Daily pool fails to load: the player lands in Practice with a message. (Task 5)
5. Crossing local midnight or a clock change: the Daily number advances by exactly one. (Task 2)

## File Structure

| Path | Responsibility |
|---|---|
| `src/app/layout.tsx`, `page.tsx` | Page shell, metadata, fonts |
| `src/components/GameLoader.tsx` | Loads the game in the browser only |
| `src/components/Game.tsx` | Composes the screen (was `src/App.jsx`) |
| `src/game/titles.ts` | Title variants and guess matching |
| `src/game/daily.ts` | Daily number, picks, stages, points, title search |
| `src/game/reducer.ts` | Game state machine |
| `src/hooks/` | `useGameState`, `useDaily`, `useVideoPlayback`, `useKeyboardShortcuts` |
| `src/lib/` | Storage, pool loading, Daily progress, Supabase client |
| `public/data/dailyPool.json` | Daily pool, moved from `src/data/` |

---

### Task 1: Run the existing game under Next.js

**Files:**
- Create: `next.config.ts`, `tsconfig.json`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/GameLoader.tsx`
- Move: `src/App.jsx` to `src/components/Game.jsx`; `src/styles.css` to `src/app/globals.css`; `src/data/dailyPool.json` to `public/data/dailyPool.json`
- Modify: `package.json`, `.gitignore`, `.env.example`, `src/lib/dailyPoolLoader.js`, `src/lib/supabaseClient.js`, `src/lib/daily.js`, `src/data/fallbackClips.js`, `scripts/build-daily-pool.mjs`
- Delete: `vite.config.js`, `index.html`, `src/main.jsx`

**Interfaces:**
- Produces: `GameLoader` (default export, no props); scripts `dev`, `build`, `start`, `typecheck`, `test`.

`App.jsx` must move: `src/App` and `src/app` clash on macOS's case-insensitive filesystem.

- [ ] **Step 1:** Run `git switch -c nextjs`, then `npm ci && npm run dev`. Screenshot the intro, Daily, Practice and results screens as the baseline.
- [ ] **Step 2:** Remove `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` and `vite-plugin-pwa`. Install `next@16.5.3 react@19 react-dom@19`, and as dev dependencies `typescript@5 @types/node @types/react@19 @types/react-dom@19 tailwindcss@4 @tailwindcss/turbopack@4 vitest`. Set `dev: next dev`, `build: next build`, `start: next start`, `typecheck: tsc --noEmit`, `test: vitest run`; remove `preview`.
- [ ] **Step 3:** Add `next.config.ts` with the Tailwind rule:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
```

- [ ] **Step 4:** Add `tsconfig.json` with `strict`, `allowJs`, `noEmit`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `allowImportingTsExtensions`, the `next` plugin and the path `@/*` to `./src/*`. Add `.next` and `next-env.d.ts` to `.gitignore`.
- [ ] **Step 5:** Create the page shell. `layout.tsx` imports `globals.css`, sets the title `AniBlur` and icon `/images/AniBlur.avif`, and carries over the Inter links from `index.html`. `GameLoader.tsx` starts with `"use client"` and loads `Game` through `next/dynamic` with `ssr: false`, wrapped in `AuthProvider`. `page.tsx` renders it.
- [ ] **Step 6:** Replace the Vite-only code:
  - Fetch the pool from `/data/dailyPool.json`, and point the build script's `OUTPUT` and messages there.
  - Prefix every `fallbackClips` key with `/`.
  - Read `process.env.NEXT_PUBLIC_SUPABASE_URL` and `process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY` by their full names, and rename them in `.env.example`. The user renames them in `.env.local`.
  - Allow `?day=N` only when `process.env.NODE_ENV !== "production"`.
- [ ] **Step 7:** Run `npm run typecheck` and `npm run build`. Expected: both exit 0.
- [ ] **Step 8:** Run `npm run dev` and compare with the baseline. Expected: same screens, Daily and Practice clips play, no console errors.
- [ ] **Checkpoint:** `feat: run the game on Next.js`

### Task 2: Typed, tested rules

**Files:**
- Create: `src/game/titles.ts`, `src/game/daily.ts`
- Test: `src/game/titles.test.ts`, `src/game/daily.test.ts`
- Modify: `src/api/animeThemes.js`, `src/hooks/useGameState.js`, `scripts/build-daily-pool.mjs`, and importers of `lib/daily`
- Delete: `src/lib/daily.js`

**Interfaces:**
- Produces, in `titles.ts`: `getTitleVariants(title: string): string[]`, `normalizeTitle(text: string): string`, `isCorrectGuess(guess: string, answers: string[]): boolean`
- Produces, in `daily.ts`:
  - `type Attempt = 0 | 1 | 2 | 3`
  - `interface PoolAnime { anilistId: number; malId: number | null; title: string; answers: string[]; hints: string[]; videoUrl: string }`
  - `MAX_GUESSES = 3`, `DAILY_ROUNDS = 3`, `STAGE_SECONDS`, `STAGE_POINTS`, `MAX_DAILY_POINTS`
  - `getPuzzleNumber(date: Date): number`, `getDailyAnime(pool: PoolAnime[], puzzleNumber: number): PoolAnime[]`, `pointsFor(attempts: Attempt[]): number`, `stageIndex(remaining: number): number`, `stageLimit(remaining: number): number`, `searchPool(pool: PoolAnime[], query: string, limit?: number)`, `msUntilNextPuzzle(now?: Date): number`

`getPuzzleNumber` loses its hidden `?day=N` override. That and `DAILY_STORAGE_PREFIX` move to `src/lib/dayOverride.ts` as `currentPuzzleNumber(): number` and `DAILY_STORAGE_PREFIX: string`.

- [ ] **Step 1:** Write the failing tests. The expected picks below came from the current code and pool.

```ts
// daily.test.ts: load public/data/dailyPool.json from disk
const titles = (n: number) => getDailyAnime(pool, n).map((a) => a.title);

test("picks match the live site", () => {
  expect(titles(1)).toEqual(["BLUE LOCK", "Kabaneri of the Iron Fortress", "Wistoria: Wand and Sword"]);
  expect(titles(45)).toEqual(["Akashic Records of Bastard Magic Instructor", "Monster", "Attack on Titan"]);
  expect(titles(111)).toEqual(["DRIFTERS", "Fullmetal Alchemist", "BLUE LOCK"]); // pool wraps round
});
test("the number follows the local calendar date", () => {
  expect(getPuzzleNumber(new Date(2026, 10, 8, 0, 0))).toBe(1);
  expect(getPuzzleNumber(new Date(2026, 11, 22, 23, 59))).toBe(45);
  expect(getPuzzleNumber(new Date(2026, 11, 23, 0, 0))).toBe(46);
});
test("clock changes never skip or repeat a day", () => {
  const n = (day: number) => getPuzzleNumber(new Date(2027, 2, day, 12));
  for (let day = 2; day <= 31; day++) expect(n(day) - n(day - 1)).toBe(1);
});
test("points and stages", () => {
  expect(pointsFor([1, 2, 3])).toBe(190);
  expect(pointsFor([0, 0, 0])).toBe(0);
  expect(MAX_DAILY_POINTS).toBe(300);
  expect([3, 2, 1].map(stageLimit)).toEqual([8, 30, 60]);
});

// titles.test.ts
test("matching ignores case and punctuation", () => {
  expect(isCorrectGuess("hells paradise", ["Hell's Paradise"])).toBe(true);
  expect(isCorrectGuess("steins gate", ["Steins;Gate"])).toBe(true);
  expect(isCorrectGuess("naruto", ["Bleach"])).toBe(false);
  expect(isCorrectGuess("!!!", ["Bleach"])).toBe(false);
});
test("title variants", () => {
  expect(getTitleVariants("Attack on Titan")).toContain("AoT");
  expect(getTitleVariants("Haikyuu!!")).toContain("Haikyuu");
});
```

- [ ] **Step 2:** Run `TZ=America/Edmonton npm test`. Expected: FAIL, modules not found. The time zone makes the clock-change test meaningful.
- [ ] **Step 3:** Move the existing logic into the two modules with the signatures above. The first matching example fails today because an apostrophe becomes a space ("hell s paradise"), although the README promises it works. Fix it in `normalizeTitle` by removing `'` and `’` before collapsing punctuation.
- [ ] **Step 4:** Update importers. The pool script imports `../src/game/titles.ts`; Node 22.18 or later runs it directly. Check without rebuilding the pool: `node -e "import('./scripts/build-daily-pool.mjs').then(() => console.log('ok'))"`. Expected: `ok`.
- [ ] **Step 5:** Run `TZ=America/Edmonton npm test`, `TZ=Pacific/Auckland npm test` and `npm run typecheck`. Expected: all pass.
- [ ] **Checkpoint:** `refactor: move game rules into tested TypeScript modules`

### Task 3: Typed, tested game state

**Files:**
- Create: `src/game/reducer.ts`, `src/hooks/useGameState.ts`, `src/data/fallbackClips.ts`
- Test: `src/game/reducer.test.ts`
- Delete: `src/hooks/useGameState.js`, `src/data/fallbackClips.js`

**Interfaces:**
- Consumes: everything Task 2 produces.
- Produces: `interface Clip { answers: string[]; hints?: string[]; quality?: string; year?: number | null }`, `type ClipMap = Record<string, Clip>`, `GameState`, `GameAction` (a union on `type`), `initialState`, `reducer(state: GameState, action: GameAction): GameState`, `useGameState(): { state: GameState; actions: GameActions }`.

Action names and state fields stay as they are, except that `START_GAME` gains `videoClips: ClipMap`, so the reducer does not import the bundled clips.

- [ ] **Step 1:** Write the failing tests, using a three-clip map with keys `a`, `b`, `c`:
  - `solving on each stage scores 100, 60 and 30`: score is 100, then 160, then 190; `roundAttempts` is `[1, 2, 3]`.
  - `three misses reveal the answer and record 0`: `revealed` is true, `remainingGuesses` is 0, `roundAttempts` is `[0]`.
  - `resuming keeps spent guesses`: `START_DAILY` with `attempts: [1]`, `remainingGuesses: 1` gives clip `b`, `remainingGuesses` 1, score 100.
  - `resuming a finished Daily opens the results`: `attempts: [1, 0, 2]` gives phase `gameOver` and score 160.
  - `Daily clips keep their order`: continuing through the game plays `a`, `b`, `c`.
  - `Practice scores one point a round and never repeats a clip`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3:** Move the reducer into `reducer.ts` and leave the hook holding only `useReducer` and the action callbacks.
- [ ] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Checkpoint:** `refactor: type and test the game state machine`

### Task 4: Typed storage, sign-in and data access

**Files:**
- Create: `src/lib/storage.ts`
- Convert to TypeScript: `src/lib/dailyProgress`, `dailyPoolLoader`, `supabaseClient`; `src/api/animeThemes`, `jikan`, `stats`; `src/context/AuthContext`
- Test: `src/lib/storage.test.ts`, `src/lib/dailyProgress.test.ts`, `src/lib/supabaseClient.test.ts`

**Interfaces:**
- Consumes: `Attempt`, `PoolAnime`, `ClipMap`, `DAILY_STORAGE_PREFIX`.
- Produces: `readItem(key: string): string | null`, `writeItem(key: string, value: string): void` (neither ever throws); `loadDailyPool(): Promise<PoolAnime[]>`; `mightHaveSession(): boolean`; `interface ProfileStats` matching the `profiles` columns in `supabase/*.sql`. Other exported names are unchanged.

**Sign-in fix.** Supabase's default flow returns from Google or Discord with `#access_token=...`, but `mightHaveSession()` looks only for `?code=`. In a fresh browser the Supabase library therefore never loads to finish signing in. Creating the client with `flowType: "pkce"` makes the return address use `?code=`.

- [ ] **Step 1:** Install `jsdom` as a dev dependency and put `// @vitest-environment jsdom` at the top of these test files.
- [ ] **Step 2:** Write the failing tests:
  - `blocked storage returns null and does not throw`: stub `localStorage` so `getItem` and `setItem` throw.
  - `finishing consecutive Dailies extends the Streak`: record 5 then 6; current is 2, longest is 2.
  - `missing a day restarts the Streak`: record 5 then 7; current is 1.
  - `recording the same Daily twice counts once`: played is 1.
  - `a sign-in return address counts as a possible session`: `?code=abc` gives true; no code and empty storage gives false.
  - `the client uses the PKCE flow`: mock `@supabase/supabase-js` and expect `createClient` to receive `{ auth: { flowType: "pkce" } }`.
- [ ] **Step 3:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 4:** Convert the files and implement. `redirectTo` becomes `window.location.origin`. Replace every direct `localStorage` call in `Game.jsx` with the storage helpers.
- [ ] **Step 5:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Checkpoint:** `refactor: type data access and fix provider sign-in`

### Task 5: Split the main component and convert the UI

**Files:**
- Create: `src/hooks/useVideoPlayback.ts`, `useKeyboardShortcuts.ts`, `useDaily.ts`
- Convert to `.tsx`: `Game` and every file in `src/components/`
- Test: `src/components/Game.test.tsx`

**Interfaces:**
- Consumes: Tasks 2 to 4.
- Produces:
  - `useVideoPlayback(videoRef: RefObject<HTMLVideoElement | null>): { paused: boolean; muted: boolean; volume: number; togglePlay(): void; restart(): void; toggleMute(): void; changeVolume(value: number): void }`
  - `useKeyboardShortcuts(options: { inputRef: RefObject<HTMLInputElement | null>; playback: ReturnType<typeof useVideoPlayback>; onSubmit(): void; canSubmit: boolean }): void`
  - `useDaily(options: { state: GameState; actions: GameActions; userId: string | null; onPoolError(): void }): { puzzleNumber: number; anime: PoolAnime[]; streak: { current: number; longest: number }; search(query: string): { mal_id: number | null; title: string }[]; start(): void; cancelStart(): void }`

`useDaily` owns pool loading, starting and resuming, saving progress, and recording results.

- [ ] **Step 1:** Install `@testing-library/react` as a dev dependency. Write the failing test `falls back to Practice when the pool cannot load`: set `intro-seen` to `"true"`, mock `loadDailyPool` to reject, stub media `play`/`pause` and `matchMedia`, render `Game`, and expect the text "Couldn't load today's daily, so here's Practice instead".
- [ ] **Step 2:** Run `npm test`. Fix the test setup until any failure is about behaviour. This behaviour already exists, so the test may pass; it then protects the refactor.
- [ ] **Step 3:** Extract the three hooks one at a time, running `npm test` after each. `Game.tsx` keeps layout, animations and popup state.
- [ ] **Step 4:** Convert the remaining components to `.tsx` with explicit prop types. Set `allowJs: false`.
- [ ] **Step 5:** Two small content changes:
  - `IntroPopup` gets its anime count and maximum points from `DAILY_ROUNDS` and `MAX_DAILY_POINTS`, so stage 2 changes one number. `StatsPopup`'s comment stops naming 300.
  - `StatsPopup` drops the Practice tiles "Current Streak" and "Longest Streak", as the glossary requires.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck`, `npm run build` and `find src -name "*.js" -o -name "*.jsx"`. Expected: checks pass and `find` prints nothing.
- [ ] **Checkpoint:** `refactor: split the game screen and finish the TypeScript move`

### Task 6: Preview address and final check

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the finished app. Produces: a preview address for stage 2.

- [ ] **Step 1:** Update the README's structure, technologies, commands, pool path, environment variable names and Practice streak text. State that `master` still serves the old site.
- [ ] **Step 2 (user):** Push the `nextjs` branch. Import the repo in Vercel, choose the Next.js preset, set the Production Branch to `nextjs`, and add the two `NEXT_PUBLIC_SUPABASE_*` variables.
- [ ] **Step 3 (user):** In Supabase, under Authentication then URL Configuration, **add** `https://<project>.vercel.app/**` and `http://localhost:3000/**`. Leave the Site URL and existing entries alone, because the old site needs them.
- [ ] **Step 4:** Check the Vercel address on a desktop and a phone:
  - Today's three anime match the old site.
  - Skip and wrong guesses unlock 30s, then 60s, with hints and less blur.
  - Refreshing partway through keeps spent guesses.
  - Results, sharing and the countdown work.
  - Practice works with bundled clips, online clips and a year filter.
  - Every keyboard shortcut works.
  - Email, Google and Discord sign-in each work in a private window.
  - A finished Daily appears in My Stats.
- [ ] **Step 5:** Open the old site and confirm that it still plays and signs in.
- [ ] **Checkpoint:** `docs: describe the Next.js setup`
