import { afterEach, expect, test, vi } from "vitest";
import { getDb } from "./db";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

test("a live server without a database address says so", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "");
  await expect(getDb()).rejects.toThrow("DATABASE_URL is not set");
});

const POOLER = "aws-0-us-west-1.pooler.supabase.com:6543/postgres";

// postgres.js would read part of these passwords as the server's name and put
// it in its error, which ends up in the logs.
test.each([
  ["an unescaped /", `postgresql://postgres.ref:zebra/quokka@${POOLER}`],
  ["an unescaped ?", `postgresql://postgres.ref:zebra?quokka@${POOLER}`],
  ["the password left out", `postgresql://postgres.ref:[YOUR-PASSWORD]@${POOLER}`],
  ["another server", "postgresql://postgres:zebraquokka@example.com:6543/postgres"],
  ["no address at all", "zebraquokka"],
])("a database address with %s is refused without repeating it", async (_name, url) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", url);
  const error: Error = await getDb().then(
    () => new Error("accepted"),
    (reason) => reason
  );
  expect(error.message).toMatch(/^DATABASE_URL isn't valid/);
  expect(`${error.stack} ${error.cause}`).not.toMatch(/zebra|quokka/);
});

test("a correct database address is accepted", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", `postgresql://postgres.ref:zebra%2Fquokka@${POOLER}`);
  await expect(getDb()).resolves.toBeDefined(); // connects only when first used
});
