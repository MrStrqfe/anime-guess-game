// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";

const { signInWithOAuth, signUp } = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(async () => ({ error: null })),
  signUp: vi.fn(async () => ({ error: null })),
}));
vi.mock("../lib/supabaseClient", () => ({
  supabaseEnabled: true,
  mightHaveSession: () => false,
  getSupabase: async () => ({
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => {},
      signInWithOAuth,
      signUp,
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

// Otherwise Supabase's confirmation email links to its default site.
test("email sign-up asks for the confirmation link to return here", async () => {
  function SignUpButton() {
    const { signUp } = useAuth();
    return <button onClick={() => signUp("a@example.com", "secret1")}>Sign up</button>;
  }
  render(
    <AuthProvider>
      <SignUpButton />
    </AuthProvider>
  );
  fireEvent.click(screen.getByText("Sign up"));
  await waitFor(() =>
    expect(signUp).toHaveBeenCalledWith({
      email: "a@example.com",
      password: "secret1",
      options: { emailRedirectTo: `${window.location.origin}/` },
    })
  );
});
