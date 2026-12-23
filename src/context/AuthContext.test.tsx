// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";

const signInWithOAuth = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("../lib/supabaseClient", () => ({
  supabaseEnabled: true,
  mightHaveSession: () => false,
  getSupabase: async () => ({
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => {},
      signInWithOAuth,
    },
  }),
}));

afterEach(cleanup);

// Supabase only allows return addresses on its list, written like
// "https://site/**". Without the final slash the address doesn't match, and
// Supabase sends the player to its default site instead.
test("provider sign-in returns to an address ending in a slash", async () => {
  function GoogleButton() {
    const { signInWithProvider } = useAuth();
    return <button onClick={() => signInWithProvider("google")}>Google</button>;
  }
  render(
    <AuthProvider>
      <GoogleButton />
    </AuthProvider>
  );
  fireEvent.click(screen.getByText("Google"));
  await waitFor(() =>
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` },
    })
  );
});
