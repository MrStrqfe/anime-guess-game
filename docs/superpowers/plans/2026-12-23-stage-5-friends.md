# Stage 5: Friends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players with an Account choose a Username, become Friends by search or Invite Link, and compare Daily points by name.

**Architecture:** Two new tables hold Usernames and friendships, used only by new `/api/friends` routes. The browser refers to people by Username, never by id. One request returns everything the Friends screen needs. Ranking is a pure function in `src/game/`.

**Tech Stack:** As in stage 4. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-22-aniblur-platform-design.md`, "Decided for stage 5"

## Global Constraints

- Username: `^[A-Za-z0-9_]{3,20}$`, unique ignoring capitals. First change any time, then 30 days between changes.
- Search: 2 or more characters, at most 10 results.
- Friends' points are not sent to the browser until the player has finished that Daily.
- No email, real name or player id in any response. Never read `profiles`.
- Declining and removing are silent. The other person sees nothing that tells them.
- Everything needs an Account, except reading who an Invite Link belongs to.
- Database changes only add. New tables have row-level security on and no policies.
- `src/game/` keeps no React, Next.js, Supabase or browser imports.
- Tests and `npm run dev` never write to the live database.
- The user commits and pushes. Pushing `nextjs` deploys, and the live site needs the new tables first, so the user pushes only in Task 4.

## Review Focus

1. Two people request each other at the same moment: they become Friends once, with no error. (Task 1)
2. Someone who was declined or removed tries again by search, by link, or after cancelling: they see "Requested", and the other person sees nothing. (Task 1)
3. A Guest opens an Invite Link, then signs in with Google: the invitation is still there, and their Daily comes with them. (Task 3)
4. A Friend's points must not be in the response before the player has finished, even for This Week. (Task 1)
5. Two people pick the same Username at once: one gets it, the other is told it's taken. (Task 1)

---

### Task 1: Server

**Files:**
- Create: `supabase/friends.sql`, `src/game/leaderboard.ts`, `src/game/friendsView.ts`, `src/server/friendsService.ts`, `src/server/usernameService.ts`, and routes `src/app/api/friends/route.ts`, `friends/username/route.ts`, `friends/search/route.ts`, `friends/invite/route.ts`
- Modify: `src/server/schema.ts`, `src/server/localDb.ts` (also add the new tables to an existing `.data` database), `src/server/http.ts` (`requireAccount`), `src/app/api/stats/route.ts` (use it)
- Test: one beside each new service and `leaderboard.ts`, `src/app/api/friends/routes.test.ts`, `src/server/schema.test.ts`

**Tables:**

```sql
create table public.usernames (
  player_id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  invite_code text not null unique,
  changed_at timestamptz            -- null until the first change
);
create unique index usernames_name on public.usernames (lower(username));

create table public.friendships (
  id bigint generated always as identity primary key,
  requester_id uuid not null references public.usernames(player_id) on delete cascade,
  addressee_id uuid not null references public.usernames(player_id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined', 'removed')),
  check (requester_id <> addressee_id)
);
-- One row per pair, whoever asked.
create unique index friendships_pair on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee on public.friendships (addressee_id);
-- Both: enable row level security, and revoke all from anon, authenticated.
```

**What each status means.** In `declined` and `removed`, the addressee is the one who doesn't want the friendship.

| Status | Requester sees | Addressee sees | Requester adds | Addressee adds |
|---|---|---|---|---|
| no row | nothing | nothing | `pending` | `pending`, as requester |
| `pending` | Requested | a request | no change | `accepted` |
| `accepted` | Friends | Friends | no change | no change |
| `declined` | Requested | nothing | no change | `accepted` |
| `removed` | nothing | nothing | `declined` | `pending`, as requester |

Decline: `pending` to `declined`. Remove: `removed`, with the remover as addressee. Cancel: `pending` deletes the row, `declined` becomes `removed`. An Invite Link counts as the owner adding first, unless the owner is the addressee of a `declined` or `removed` row; then it behaves like a normal request.

**Interfaces:**

```ts
// src/game/leaderboard.ts
interface Standing { username: string; me: boolean; finished: boolean; points: number | null; rank: number | null }
rankPlayers(players: { username: string; me: boolean; points: number | null }[]): Standing[]
// highest first, ties share a rank (1, 1, 3), points null = not finished, last, by name

// src/game/friendsView.ts
type Relation = "none" | "requested" | "incoming" | "friend"
interface FriendsView {
  username: string | null;            // null: hasn't chosen one, and everything below is empty
  inviteCode: string | null;
  canRenameAt: string | null;         // ISO time, null = now
  incoming: string[]; requested: string[]; friends: string[];
  locked: boolean;                    // finish today's Daily first; every points and rank is null
  today: Standing[]; week: Standing[];
}
interface FoundPlayer { username: string; relation: Relation }

// src/server/usernameService.ts
setUsername(db, playerId, username, now): Promise<"ok" | "invalid" | "taken" | "too-soon">
newInviteCode(db, playerId): Promise<string>
searchPlayers(db, playerId, query): Promise<FoundPlayer[]>

// src/server/friendsService.ts
getFriendsView(db, playerId, dailyNumber): Promise<FriendsView>
addFriend(db, playerId, username): Promise<"friends" | "requested" | "unknown" | "too-many">
endFriendship(db, playerId, username, action: "decline" | "cancel" | "remove"): Promise<void>
inviteOwner(db, code): Promise<string | null>
acceptInvite(db, playerId, code): Promise<"friends" | "requested" | "unknown" | "self">
```

| Route | Does | Errors |
|---|---|---|
| `GET /api/friends?number=N` | `FriendsView` | 401 no Account |
| `POST /api/friends` `{action, username}` | `add`, `decline`, `cancel`, `remove` | 404 unknown, 409 no Username yet, 429 too many |
| `POST /api/friends/username` `{username}` | choose or change | 400 invalid, 409 taken, 403 too soon |
| `GET /api/friends/search?q=` | up to 10 `FoundPlayer` | 400 too short |
| `GET /api/friends/invite?code=` | `{username}` of the owner, no Account needed | 404 |
| `POST /api/friends/invite` `{code}` | accept; without a code, make a New link | 404, 409 own link or no Username yet |

- [ ] **Step 1: Write failing tests** for: every cell of the status table, decline, remove and cancel; both people adding at once; every Username rule, including changing only capitals, exactly 30 days, and a freed name being taken; search order (exact, starts with, contains), 10 at most, `_` treated as a plain letter, the player themselves left out, and declined people still shown as Requested; ranking with ties and unfinished players; `locked` hiding points in both lists; a Friend's later Daily not counting; at most 50 waiting requests per player; the errors above; no id or email in any response.
- [ ] **Step 2:** Run `npm test`. Expected: only the new tests fail.
- [ ] **Step 3:** Implement. Lock the pair's row while changing it. Invite codes are 16 random URL-safe characters from `crypto`.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Checkpoint:** `feat: add Usernames, friendships and the Friends Leaderboard`

### Task 2: Friends screen

**Files:**
- Create: `src/api/friends.ts`, `src/hooks/useFriends.ts`, `src/components/FriendsPopup.tsx`, `UsernameForm.tsx`, `FriendsLeaderboard.tsx`, `AddFriends.tsx`
- Modify: `src/components/UserMenu.tsx`, `DailyResultPopup.tsx`, `Game.tsx`
- Test: `src/components/FriendsPopup.test.tsx`

**Interfaces:**
- Consumes: Task 1's routes and types.
- Produces: `useFriends(open: boolean): { view, failed, reload, act }`, where `act` sends a change and reloads. It loads once after sign-in, for the dot, and every time the screen opens.

**What it shows:**
- No Username yet: "Choose a username", with "Other players can find you by this name, so don't use your real name."
- Two tabs. **Leaderboard:** Today or This Week, own row highlighted, `Not finished yet` last. While locked: "Finish today's Daily to see everyone's points." With no Friends: "Add a friend to get started" and a button to the other tab. **Friends:** waiting requests with Accept and Decline, search, Invite Link with Copy and New link, sent requests with Cancel, and Friends with Remove.
- Remove and New link ask once more before acting. Changing the Username is a small link that says when it is next possible.
- Results screen: a "Friends" link beside "Play Practice". A signed-out player gets the sign-in sheet.
- Account button: a dot, and "Account, 2 friend requests" for screen readers.

- [ ] **Step 1: Write failing tests** for each state above, a taken Username, search results changing to Requested after Add, a failed load with Try again, a failed action keeping the screen as it was, and the dot.
- [ ] **Step 2:** Run `npm test`. Expected: only the new tests fail.
- [ ] **Step 3:** Implement, waiting 300 ms after typing before searching and ignoring late answers.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** In a real browser with a stand-in for Supabase sign-in and a local database: two Accounts add each other, play and compare. Check desktop, 390 x 844 and 360 x 640.
- [ ] **Checkpoint:** `feat: add the Friends screen`

### Task 3: Invite Links

**Files:**
- Create: `src/lib/invite.ts`, `src/components/InvitePopup.tsx`
- Modify: `src/components/Game.tsx`
- Test: `src/components/InvitePopup.test.tsx`, `src/lib/invite.test.ts`

**Interfaces:**
- Consumes: `GET` and `POST /api/friends/invite`, `UsernameForm`.
- Produces: links of the form `https://<site>/?invite=<code>`; `takeInvite(): string | null` moves the code from the address into browser storage, so it survives the trip to Google.

- [ ] **Step 1: Write failing tests** for: "**Name** invited you to be friends" with Add friend; a signed-out player signs in, then returns to it; no Username yet, so choose one and carry on; "You're now friends", "Request sent", own link and expired link messages; Not now forgets it; the code leaves the address bar; Supabase's own `?code=` is untouched; How to Play still opens for new players, after the invitation.
- [ ] **Step 2:** Run `npm test`. Expected: only the new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** In a real browser, open a link as a new player, sign in through the stand-in, and end up as Friends with that day's Daily intact.
- [ ] **Checkpoint:** `feat: add friends with an invite link`

### Task 4: Review and release

- [ ] **Step 1:** One independent review of Tasks 1 to 3, then fix what matters, test first.
- [ ] **Step 2:** Run every check, and update the README, including the new SQL file.
- [ ] **Step 3 (user, Supabase):** Run `supabase/friends.sql` once in the SQL Editor. It only adds two tables, so the live site keeps working.
- [ ] **Step 4 (user):** Commit and push.
- [ ] **Step 5:** Check the live site without writing to it, and that the publishable key can't read either table. The user adds a real friend, by search and by link.
- [ ] **Checkpoint:** `docs: describe Friends`
