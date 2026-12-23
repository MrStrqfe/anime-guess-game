import { afterEach, expect, test, vi } from "vitest";
import { getDb } from "./db";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

test("a live server without a database address says so", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "");
  await expect(getDb()).rejects.toThrow("DATABASE_URL is not set");
});
