import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getDailyNumber } from "../../../game/daily";
import type { Db } from "../../../server/db";
import { createLocalDb } from "../../../server/localDb";
import { dailyGames } from "../../../server/schema";
import { GET as getDistribution } from "../distribution/route";
import { GET as getStatsRoute } from "../stats/route";
import { POST as postClaim } from "./claim/route";
import { POST as postGuess } from "./guess/route";
import { GET as getDaily } from "./route";

const GUEST = { id: "00000000-0000-4000-8000-000000000001", isGuest: true };
const ACCOUNT = { id: "00000000-0000-4000-8000-000000000002", isGuest: false };

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../server/db", () => ({ getDb: mocks.getDb }));
vi.mock("../../../server/auth", () => {
  const playerFromToken = async (token: string) =>
    ({ guest: GUEST, account: ACCOUNT })[token] ?? null;
  return {
    playerFromToken,
    getPlayer: async (request: Request) =>
      playerFromToken(request.headers.get("authorization")?.replace("Bearer ", "") ?? ""),
  };
});

const now = new Date();
const today = getDailyNumber(new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users, daily_games restart identity cascade`);
  mocks.getDb.mockResolvedValue(db);
});

const get = (path: string, token?: string) =>
  new Request(`http://test${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
const post = (body: unknown, token?: string) =>
  new Request("http://test/", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const guess = { dailyNumber: today, round: 0, remainingGuesses: 3, guess: "not an anime" };

test("anyone can see today's Daily without signing in", async () => {
  const response = await getDaily(get(`/api/daily?number=${today}`));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ dailyNumber: today, attempts: [] });
});

test.each(["", "?number=abc", "?number=1.5", "?number=0", `?number=${today + 2}`])(
  "the Daily refuses %j",
  async (query) => {
    expect((await getDaily(get(`/api/daily${query}`))).status).toBe(400);
  }
);

test("a bad token is refused rather than treated as a new player", async () => {
  expect((await getDaily(get(`/api/daily?number=${today}`, "expired"))).status).toBe(401);
});

test("a valid guess returns a view", async () => {
  const response = await postGuess(post(guess, "guest"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    status: "miss",
    view: { dailyNumber: today, current: { remainingGuesses: 2 } },
  });
  const saved = await (await getDaily(get(`/api/daily?number=${today}`, "guest"))).json();
  expect(saved.current.remainingGuesses).toBe(2);
});

test("a guess needs a player", async () => {
  expect((await postGuess(post(guess))).status).toBe(401);
  expect(await db.select().from(dailyGames)).toEqual([]);
});

test.each([
  ["not JSON", "{"],
  ["null", "null"],
  ["a closed Daily", { ...guess, dailyNumber: today + 2 }],
  ["a round that doesn't exist", { ...guess, round: 10 }],
  ["too many guesses left", { ...guess, remainingGuesses: 4 }],
  ["a guess that isn't text", { ...guess, guess: 5 }],
  ["a missing guess", { ...guess, guess: undefined }],
  ["a very long guess", { ...guess, guess: "a".repeat(201) }],
])("a guess is refused with %s", async (_name, body) => {
  expect((await postGuess(post(body, "guest"))).status).toBe(400);
  expect(await db.select().from(dailyGames)).toEqual([]);
});

test("signing in moves the Guest's games to the Account", async () => {
  await postGuess(post(guess, "guest"));
  const response = await postClaim(post({ guestToken: "guest" }, "account"));
  expect(response.status).toBe(200);
  expect(await db.select().from(dailyGames)).toMatchObject([{ playerId: ACCOUNT.id }]);
});

test("only a Guest's games can be claimed, and only by an Account", async () => {
  expect((await postClaim(post({ guestToken: "account" }, "account"))).status).toBe(400);
  expect((await postClaim(post({ guestToken: "expired" }, "account"))).status).toBe(400);
  expect((await postClaim(post({}, "account"))).status).toBe(400);
  expect((await postClaim(post({ guestToken: "guest" }))).status).toBe(401);
  expect((await postClaim(post({ guestToken: "guest" }, "guest"))).status).toBe(401);
});

test("stats are for Accounts only", async () => {
  expect((await getStatsRoute(get(`/api/stats?number=${today}`))).status).toBe(401);
  expect((await getStatsRoute(get(`/api/stats?number=${today}`, "guest"))).status).toBe(401);
  expect((await getStatsRoute(get("/api/stats", "account"))).status).toBe(400);
  const response = await getStatsRoute(get(`/api/stats?number=${today}`, "account"));
  expect(await response.json()).toMatchObject({ played: 0 });
});

test("the Distribution is for players who finished that Daily, Guests included", async () => {
  const path = `/api/distribution?number=${today}`;
  expect((await getDistribution(get(path))).status).toBe(401);
  expect((await getDistribution(get("/api/distribution", "guest"))).status).toBe(400);
  await postGuess(post(guess, "guest"));
  expect((await getDistribution(get(path, "guest"))).status).toBe(409);
  await db.update(dailyGames).set({ points: 640, finishedAt: new Date() });
  const response = await getDistribution(get(path, "guest"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    today: { players: 1, score: 640 },
    week: { players: 1, score: 640 },
  });
});

test("an unexpected error gives nothing away", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getDb.mockRejectedValue(new Error("password=hunter2"));
  const response = await getDaily(get(`/api/daily?number=${today}`, "guest"));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("hunter2");
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
