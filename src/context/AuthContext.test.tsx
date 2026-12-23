// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { Session } from "@supabase/supabase-js";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError, claimGuest } from "../api/daily";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("../api/daily", async (original) => ({
  ...(await original<typeof import("../api/daily")>()),
  claimGuest: vi.fn(),
}));

const session = (id: string, is_anonymous: boolean) =>
  ({ access_token: `${id}-token`, user: { id, is_anonymous, email: `${id}@example.com` } }) as unknown as Session;
const GUEST = session("guest", true);
const ACCOUNT = session("account", false);

// A stand-in for supabase-js that remembers who is signed in, like the real one.
const fake = vi.hoisted(() => {
  const state = {
    session: null as unknown,
    next: null as unknown,
    listeners: [] as ((event: string, session: unknown) => void)[],
  };
  const change = (session: unknown) => {
    state.session = session;
    state.listeners.forEach((listener) => listener("SIGNED_IN", session));
  };
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: state.session }, error: null as Error | null })),
    onAuthStateChange: (listener: (event: string, session: unknown) => void) => state.listeners.push(listener),
    signInAnonymously: vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      change(state.next);
      return { data: { session: state.next }, error: null };
    }),
    signInWithPassword: vi.fn(async () => {
      change(state.next);
      return { error: null as Error | null };
    }),
    signInWithOAuth: vi.fn(async () => ({ error: null })),
    signUp: vi.fn(async () => {
      change(state.next);
      return { error: null };
    }),
    signOut: vi.fn(async (_options?: { scope: string }) => {
      change(null);
      return { error: null };
    }),
  };
  return { state, auth };
});
vi.mock("../lib/supabaseClient", () => ({
  supabaseEnabled: true,
  mightHaveSession: () => fake.state.session !== null,
  getSupabase: async () => ({ auth: fake.auth }),
}));

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  Object.assign(fake.state, { session: null, next: null, listeners: [] });
  vi.mocked(claimGuest).mockResolvedValue();
  fake.auth.getSession.mockImplementation(async () => ({ data: { session: fake.state.session }, error: null }));
});

function renderAuth() {
  const ref = {} as { auth: ReturnType<typeof useAuth> };
  function Probe() {
    ref.auth = useAuth();
    return <p>{ref.auth.loading ? "loading" : (ref.auth.user?.id ?? "nobody")}</p>;
  }
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
  return ref;
}

// Supabase only allows return addresses on its list, written like
// "https://site/**". Without the final slash the address doesn't match, and
// Supabase sends the player to its default site instead.
test("provider sign-in returns to an address ending in a slash", async () => {
  const ref = renderAuth();
  await act(() => ref.auth.signInWithProvider("google"));
  expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/` },
  });
});

// Otherwise Supabase's confirmation email links to its default site.
test("email sign-up asks for the confirmation link to return here", async () => {
  fake.state.next = ACCOUNT;
  const ref = renderAuth();
  await act(() => ref.auth.signUp("a@example.com", "secret1"));
  expect(fake.auth.signUp).toHaveBeenCalledWith({
    email: "a@example.com",
    password: "secret1",
    options: { emailRedirectTo: `${window.location.origin}/` },
  });
});

test("a Guest is not shown as signed in", async () => {
  fake.state.session = GUEST;
  const ref = renderAuth();
  await screen.findByText("nobody");
  expect(await ref.auth.getToken()).toBe("guest-token");
});

test("someone who has never played has no token, and none is made for them", async () => {
  const ref = renderAuth();
  expect(await ref.auth.getToken()).toBeNull();
  expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
});

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

test("a saved session that is no longer valid counts as nobody", async () => {
  fake.state.session = GUEST;
  fake.auth.getSession.mockResolvedValue({ data: { session: null }, error: named("AuthApiError", "expired") });
  const ref = renderAuth();
  expect(await act(() => ref.auth.getToken())).toBeNull();
});

test("failing to restore a session is an error, not a new player", async () => {
  fake.state.session = GUEST;
  fake.auth.getSession.mockResolvedValue({ data: { session: null }, error: named("AuthRetryableFetchError", "offline") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const ref = renderAuth();
  await expect(ref.auth.getToken()).rejects.toThrow("offline");
  await expect(ref.auth.ensurePlayer()).rejects.toThrow("offline");
  expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
});

test("ensurePlayer creates only one Guest when called twice at once", async () => {
  fake.state.next = GUEST;
  const ref = renderAuth();
  const tokens = await act(() => Promise.all([ref.auth.ensurePlayer(), ref.auth.ensurePlayer()]));
  expect(tokens).toEqual(["guest-token", "guest-token"]);
  expect(await ref.auth.ensurePlayer()).toBe("guest-token");
  expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
});

test("signing in from a Guest session claims their games before showing the Account", async () => {
  fake.state.session = GUEST;
  let finishClaim = () => {};
  vi.mocked(claimGuest).mockReturnValue(new Promise((resolve) => (finishClaim = resolve)));
  const ref = renderAuth();
  await screen.findByText("nobody");
  fake.state.next = ACCOUNT;
  await act(() => ref.auth.signIn("a@example.com", "secret1"));
  expect(claimGuest).toHaveBeenCalledExactlyOnceWith("guest-token", "account-token");
  expect(screen.queryByText("account")).toBeNull();
  await act(async () => finishClaim());
  await screen.findByText("account");
  expect(localStorage.getItem("guest-token")).toBeNull();
});

test("returning from Google claims the Guest's games", async () => {
  fake.state.session = GUEST;
  const ref = renderAuth();
  await screen.findByText("nobody");
  await act(() => ref.auth.signInWithProvider("google"));

  // The browser goes to Google and back, so the page starts again.
  cleanup();
  Object.assign(fake.state, { session: ACCOUNT, listeners: [] });
  renderAuth();
  await screen.findByText("account");
  expect(claimGuest).toHaveBeenCalledExactlyOnceWith("guest-token", "account-token");
});

test("signing in without having played as a Guest claims nothing", async () => {
  localStorage.setItem("guest-token", "someone-else");
  fake.state.next = ACCOUNT;
  const ref = renderAuth();
  await act(() => ref.auth.signIn("a@example.com", "secret1"));
  await screen.findByText("account");
  expect(claimGuest).not.toHaveBeenCalled();
});

test("a failed claim still signs the player in", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.state.session = GUEST;
  const ref = renderAuth();
  await screen.findByText("nobody");
  fake.state.next = ACCOUNT;

  // The server is down: keep the token, so the next visit can try again.
  vi.mocked(claimGuest).mockRejectedValue(new ApiError(500));
  await act(() => ref.auth.signIn("a@example.com", "secret1"));
  await screen.findByText("account");
  expect(localStorage.getItem("guest-token")).toBe("guest-token");

  // The server says no: trying again won't help.
  cleanup();
  fake.state.listeners = [];
  vi.mocked(claimGuest).mockRejectedValue(new ApiError(400));
  renderAuth();
  await screen.findByText("account");
  await waitFor(() => expect(localStorage.getItem("guest-token")).toBeNull());
});

test("a wrong password leaves the Guest as they were", async () => {
  fake.state.session = GUEST;
  const ref = renderAuth();
  await screen.findByText("nobody");
  fake.auth.signInWithPassword.mockResolvedValueOnce({ error: new Error("Invalid login credentials") });
  await expect(ref.auth.signIn("a@example.com", "nope")).rejects.toThrow("Invalid login");
  expect(await ref.auth.getToken()).toBe("guest-token");
  expect(claimGuest).not.toHaveBeenCalled();
});

test("a guess made while games are moving waits for them", async () => {
  fake.state.session = GUEST;
  let finishClaim = () => {};
  vi.mocked(claimGuest).mockReturnValue(new Promise((resolve) => (finishClaim = resolve)));
  const ref = renderAuth();
  await screen.findByText("nobody");
  fake.state.next = ACCOUNT;
  await act(() => ref.auth.signIn("a@example.com", "secret1"));

  let token: string | null = null;
  const waiting = ref.auth.ensurePlayer().then((value) => (token = value));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(token).toBeNull();
  await act(async () => finishClaim());
  await waiting;
  expect(token).toBe("account-token");
});

// The default would end the player's sessions on every device.
test("signing out only signs out this device", async () => {
  fake.state.session = ACCOUNT;
  const ref = renderAuth();
  await screen.findByText("account");
  await act(() => ref.auth.signOut());
  expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  await screen.findByText("nobody");
});
