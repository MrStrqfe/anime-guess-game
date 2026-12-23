// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn(() => ({})));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

beforeEach(() => {
  vi.resetModules();
  createClient.mockClear();
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
});

test("a sign-in return address counts as a possible session", async () => {
  const { mightHaveSession } = await import("./supabaseClient");
  expect(mightHaveSession()).toBe(false);
  window.history.replaceState({}, "", "/?code=abc");
  expect(mightHaveSession()).toBe(true);
});

test("a saved session counts as a possible session", async () => {
  const { mightHaveSession } = await import("./supabaseClient");
  localStorage.setItem("sb-example-auth-token", "{}");
  expect(mightHaveSession()).toBe(true);
});

// The default flow returns with #access_token, which mightHaveSession can't
// see, so provider sign-ins would never finish in a fresh browser.
test("the client uses the PKCE flow, so providers return with ?code=", async () => {
  const { getSupabase } = await import("./supabaseClient");
  await getSupabase();
  expect(createClient).toHaveBeenCalledWith("https://example.supabase.co", "anon-key", {
    auth: { flowType: "pkce" },
  });
});

test("without keys the game stays guest-only", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  const { getSupabase, mightHaveSession, supabaseEnabled } = await import("./supabaseClient");
  expect(supabaseEnabled).toBe(false);
  expect(mightHaveSession()).toBe(false);
  expect(await getSupabase()).toBeNull();
});
