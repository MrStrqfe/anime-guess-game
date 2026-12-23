import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getPlayer, playerFromToken } from "./auth";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: { getUser } }),
}));

const DEV_ID = "00000000-0000-4000-8000-000000000001";
const user = (id: string, is_anonymous: boolean) => ({ data: { user: { id, is_anonymous } }, error: null });

beforeEach(() => {
  getUser.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
});
afterEach(() => vi.unstubAllEnvs());

test("reads the player from the request's token", async () => {
  getUser.mockResolvedValue(user("a", true));
  const request = new Request("http://test", { headers: { authorization: "Bearer abc" } });
  expect(await getPlayer(request)).toEqual({ id: "a", isGuest: true });
  expect(getUser).toHaveBeenCalledWith("abc");
  expect(await getPlayer(new Request("http://test"))).toBeNull();
});

test("an Account is not a Guest", async () => {
  getUser.mockResolvedValue(user("b", false));
  expect(await playerFromToken("abc")).toEqual({ id: "b", isGuest: false });
});

test("a refused token is nobody, but an unreachable Supabase is an error", async () => {
  getUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError("bad jwt", 403, "bad_jwt") });
  expect(await playerFromToken("abc")).toBeNull();
  getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("down", 503) });
  await expect(playerFromToken("abc")).rejects.toThrow("down");
});

test("made-up development players only work in development", async () => {
  const token = `dev-guest-${DEV_ID}`;
  getUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError("bad jwt", 403, "bad_jwt") });
  for (const env of ["production", "test"]) {
    vi.stubEnv("NODE_ENV", env);
    expect(await playerFromToken(token)).toBeNull();
  }
  vi.stubEnv("NODE_ENV", "development");
  expect(await playerFromToken(token)).toEqual({ id: DEV_ID, isGuest: true });
  expect(await playerFromToken("dev-guest-nonsense")).toBeNull();
});
