# Stage 4: Distribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After finishing the Daily, a player sees how their points compare with everyone else's, for Today and This Week.

**Architecture:** A pure module turns a list of scores into a chart and a percentage. One new route reads Finished Dailies from `daily_games` and returns both charts, with no player ids. The results screen loads it separately, so results never wait for it or break without it.

**Tech Stack:** As in stage 2. No new packages, tables or Supabase changes.

**Spec:** `docs/superpowers/specs/2026-12-22-aniblur-platform-design.md`

## Global Constraints

- Only Finished Dailies count. Guests count. Practice never does.
- Today groups by Daily number. Weeks run Monday to Sunday.
- The chart shows from the first result. "You beat X%" needs at least 20 results, counts only lower scores out of everyone else, rounds down, and is hidden at 0%.
- The share text does not change.
- `src/game/` keeps no React, Next.js, Supabase or browser imports.
- The response holds counts only: never player ids or a list of individual scores.
- Tests and `npm run dev` never write to the live database.
- The user commits and pushes. Pushing `nextjs` deploys the live site, so the user pushes only at the end of Task 3.

## Review Focus

1. Only one person has finished: they see a clear message with the chart, not a broken or empty one. (Task 2)
2. The comparison fails to load: score, anime list, Streak and Share still work, and the tab offers "Try again". (Task 2)
3. A player ahead in time zones has already started tomorrow's Daily: it does not count in this player's Today or This Week. (Task 1)
4. A Guest signs in to an Account that already has today's Daily: that person counts once. (Task 1)
5. Results left open for hours: opening a chart tab shows up-to-date numbers. (Task 2)

---

### Task 1: Calculate and serve the Distribution

**Files:**
- Create: `src/game/distribution.ts`, `src/server/distributionService.ts`, `src/app/api/distribution/route.ts`
- Modify: `src/game/daily.ts`, `src/server/dailyService.ts` (`claimGuestGames`), `src/api/daily.ts`
- Test: `src/game/distribution.test.ts`, `src/server/distributionService.test.ts`, `src/server/claim.test.ts`, `src/app/api/daily/routes.test.ts`

**Interfaces:**
- Consumes: `daily_games`, `getPlayer`, `route`, `dailyNumberFrom`, `HttpError`, `withRetries`.
- Produces:

```ts
// src/game/daily.ts
getWeekStart(dailyNumber: number): number // that week's Monday, but never before Daily #1

// src/game/distribution.ts
interface Distribution {
  players: number;
  bars: number[]; // 10 counts, lowest scores first
  score: number; // the player's own points
  mine: number; // index of the bar those points are in
  max: number; // points at the right-hand end
  beat: number | null; // percent, null when it shouldn't be shown
}
interface Distributions { today: Distribution; week: Distribution }
summarize(scores: number[], score: number, max: number): Distribution // scores include the player's own

// src/server/distributionService.ts
getDistributions(db: Db, playerId: string, dailyNumber: number): Promise<Distributions | null> // null: not finished

// src/api/daily.ts
fetchDistributions(dailyNumber: number, token: string): Promise<Distributions>
```

- [ ] **Step 1: Write failing tests for the rules**
  - `getWeekStart`: with launch on Tuesday 22 December 2026, Dailies 1 to 6 give 1, 7 to 13 give 7, and 14 gives 14. Work out the expected values from `LAUNCH_DATE`, so changing it does not break the test.
  - Bars for a maximum of 1000: 0 and 99 fall in bar 0, 100 in bar 1, 900 and 1000 in bar 9. Counts add up to `players`.
  - `beat`: 19 results give `null`. Of 20 results with 10 lower and 3 tied, it is `Math.floor(10 / 19 * 100)` = 52. Lowest of 20 gives `null`. Highest of 20, untied, gives 100.
- [ ] **Step 2: Write failing tests for the service**
  - `null` before the tenth anime.
  - Unfinished games and other days are not in Today. Rows with no `player_id` (deleted Guests) are.
  - This Week sums each player's points from Monday up to `dailyNumber`, with `max` of 1000 per day so far. A player who missed a day is included with a lower total. Tomorrow's Daily and last week's are not counted.
  - The result contains no player id.
- [ ] **Step 3: Write failing tests for signing in and the route**
  - `claimGuestGames`: when the Account already has a Daily the Guest also played, the Account's row is unchanged and the Guest's is deleted. Other days behave as before.
  - `GET /api/distribution?number=N`: 401 without a known player, 409 if they have not finished, 200 with both charts if they have, including for a Guest.
- [ ] **Step 4:** Run `npm test`. Expected: only the new tests fail.
- [ ] **Step 5:** Implement the interfaces above. Add the weekly totals in SQL, grouped by `player_id`.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Checkpoint:** `feat: compare Daily scores with everyone else's`

### Task 2: Show it on the results screen

**Files:**
- Create: `src/hooks/useDistributions.ts`, `src/components/DistributionChart.tsx`
- Modify: `src/components/DailyResultPopup.tsx`, `src/components/Game.tsx`, `src/app/globals.css` as needed
- Test: `src/components/DailyResultPopup.test.tsx`

**Interfaces:**
- Consumes: `fetchDistributions`, `Distributions`, `useAuth().getToken`.
- Produces:

```ts
useDistributions(dailyNumber: number | null, visible: boolean): {
  data: Distributions | null;
  failed: boolean;
  reload(): void; // keeps the previous numbers on screen meanwhile
}
DistributionChart({ distribution, label }: { distribution: Distribution; label: string })
```

**Exact copy:**

| Where | Text |
|---|---|
| Tabs | `My anime`, `Today`, `This Week` |
| Under the score | `You beat 72% of players today` |
| Under the Today chart | `You beat 72% of 25 players`, or `25 players so far` without a percentage |
| Under the This Week chart | the same, preceded by the player's total: `2,430 points this week` |
| Only one player | `You're the first to finish. Check back later!` |
| Failed | `Couldn't load the comparison.` with a `Try again` button |

- [ ] **Step 1: Write failing tests**
  - Opens on My anime with the list. Choosing Today or This Week swaps the list for that chart, and arrow keys move between tabs.
  - The percentage line appears with 20 results and not with 19.
  - One player shows the "first to finish" text and a chart.
  - A failed load leaves score, list, Streak and Share in place, and Try again loads the chart.
  - Choosing a chart tab asks the server again and keeps the old chart visible while waiting.
  - The share text is exactly what it was before.
- [ ] **Step 2:** Run `npm test`. Expected: only the new tests fail.
- [ ] **Step 3:** Implement. Ten vertical bars, the player's own in blue and marked `You`, the rest grey, with the lowest and highest points at the ends. Colour is not the only marker, and each chart has a text description for screen readers. The tab area keeps one height, so the sheet does not jump.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** In a real browser with a local database of 1, 12 and 25 players, check desktop and a 390 x 844 phone: nothing is cut off, and Share is visible without scrolling the page.
- [ ] **Checkpoint:** `feat: show the Distribution on the results screen`

### Task 3: Review and release

- [ ] **Step 1:** One independent review of both tasks, then fix what matters, test first.
- [ ] **Step 2:** Run every check, and add the Distribution to the README.
- [ ] **Step 3 (user):** Commit and push.
- [ ] **Step 4:** On the live site, finish the Daily as a Guest and check both charts. This adds one real result to that day's numbers, so ask the user first.
- [ ] **Checkpoint:** `docs: describe the Distribution`
