import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getDailyNumber } from "../../../game/daily";
import type { Db } from "../../../server/db";
import { createLocalDb } from "../../../server/localDb";
import { GET as getInvite, POST as postInvite } from "./invite/route";
import { GET as getFriends, POST as postFriends } from "./route";
import { GET as getSearch } from "./search/route";
import { POST as postUsername } from "./username/route";

const PLAYERS: Record<string, { id: string; isGuest: boolean }> = {
  guest: { id: "00000000-0000-4000-8000-000000000001", isGuest: true },
  amy: { id: "00000000-0000-4000-8000-000000000002", isGuest: false },
  ben: { id: "00000000-0000-4000-8000-000000000003", isGuest: false },
};
const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../server/db", () => ({ getDb: mocks.getDb }));
vi.mock("../../../server/auth", () => ({
  getPlayer: async (request: Request) =>
    PLAYERS[request.headers.get("authorization")?.replace("Bearer ", "") ?? ""] ?? null,
}));

const now = new Date();
const today = getDailyNumber(new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

let db: Db;
beforeAll(async () => {
  db = await createLocalDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate auth.users cascade`); // and so every table
  mocks.getDb.mockResolvedValue(db);
});

type Route = (request: Request) => Promise<Response>;
async function call(route: Route, token: string | null, { query = "", body }: { query?: string; body?: unknown } = {}) {
  const response = await route(
    new Request(`http://test/${query}`, {
      method: body === undefined ? "GET" : "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  );
  return { status: response.status, body: await response.json() };
}
const friends = (token: string) => call(getFriends, token, { query: `?number=${today}` });
const choose = (token: string, username: unknown) => call(postUsername, token, { body: { username } });

test("everything needs an Account", async () => {
  for (const token of [null, "guest"]) {
    expect((await call(getFriends, token, { query: `?number=${today}` })).status).toBe(401);
    expect((await call(getSearch, token, { query: "?q=amy" })).status).toBe(401);
    expect((await call(postFriends, token, { body: { action: "add", username: "amy" } })).status).toBe(401);
    expect((await call(postUsername, token, { body: { username: "amy" } })).status).toBe(401);
    expect((await call(postInvite, token, { body: {} })).status).toBe(401);
  }
});

test("two people meet, and no id ever leaves the server", async () => {
  expect((await friends("amy")).body.username).toBeNull();
  expect((await choose("amy", "Amy")).status).toBe(200);
  expect((await choose("ben", "Ben")).status).toBe(200);
  const found = await call(getSearch, "amy", { query: "?q=be" });
  expect(found.body).toEqual([{ username: "Ben", relation: "none" }]);
  const added = await call(postFriends, "amy", { body: { action: "add", username: "Ben" } });
  expect(added).toEqual({ status: 200, body: { result: "requested" } });
  expect((await friends("ben")).body.incoming).toEqual(["Amy"]);
  await call(postFriends, "ben", { body: { action: "add", username: "Amy" } });
  const view = await friends("amy");
  expect(view.body.friends).toEqual(["Ben"]);
  expect(JSON.stringify([view, found])).not.toContain("00000000-");
  await call(postFriends, "amy", { body: { action: "remove", username: "Ben" } });
  expect((await friends("ben")).body.friends).toEqual([]);
});

test("choosing a Username says why it was refused", async () => {
  expect((await choose("amy", "no spaces")).status).toBe(400);
  expect((await choose("amy", 5)).status).toBe(400);
  await choose("amy", "Amy");
  expect((await choose("ben", "AMY")).status).toBe(409);
  await choose("amy", "Amy2");
  expect((await choose("amy", "Amy3")).status).toBe(403);
});

test("changes are refused without a Username, for strangers, and when they make no sense", async () => {
  const change = (token: string, body: unknown) => call(postFriends, token, { body });
  expect((await change("amy", { action: "add", username: "Ben" })).status).toBe(409);
  expect((await call(postInvite, "amy", { body: {} })).status).toBe(409);
  expect((await call(getSearch, "amy", { query: "?q=ben" })).status).toBe(409);
  await choose("amy", "Amy");
  expect((await change("amy", { action: "add", username: "nobody" })).status).toBe(404);
  expect((await change("amy", { action: "explode", username: "Ben" })).status).toBe(400);
  expect((await change("amy", { action: "add" })).status).toBe(400);
  expect((await call(getSearch, "amy", { query: "?q=b" })).status).toBe(400);
  expect((await call(getSearch, "amy")).status).toBe(400);
});

test("an Invite Link shows who sent it to anyone, and needs an Account to accept", async () => {
  await choose("amy", "Amy");
  const code = (await friends("amy")).body.inviteCode;
  const query = `?code=${code}`;
  expect(await call(getInvite, null, { query })).toEqual({ status: 200, body: { username: "Amy" } });
  expect((await call(getInvite, null, { query: "?code=wrong" })).status).toBe(404);
  expect((await call(getInvite, null)).status).toBe(404);
  expect((await call(postInvite, "ben", { body: { code } })).status).toBe(409);
  await choose("ben", "Ben");
  expect((await call(postInvite, "ben", { body: { code: "wrong" } })).status).toBe(404);
  expect((await call(postInvite, "ben", { body: { code: 5 } })).status).toBe(400);
  expect((await call(postInvite, "ben", { body: { code } })).body).toEqual({ result: "friends" });
  expect((await call(postInvite, "amy", { body: { code } })).body).toEqual({ result: "self" });
  const renewed = await call(postInvite, "amy", { body: {} });
  expect(renewed.body.inviteCode).not.toBe(code);
  expect((await call(getInvite, null, { query })).status).toBe(404);
});
