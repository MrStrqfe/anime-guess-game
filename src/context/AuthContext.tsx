import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Provider, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { ApiError, claimGuest } from "../api/daily";
import { createDevGuest, devGuestToken, forgetDevGuest } from "../lib/devGuest";
import { readItem, removeItem, writeItem } from "../lib/storage";
import { getSupabase, mightHaveSession, supabaseEnabled } from "../lib/supabaseClient";

interface AuthValue {
  user: User | null; // null for Guests: they aren't signed in to an Account
  loading: boolean;
  enabled: boolean;
  signUp(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInWithProvider(provider: Provider): Promise<void>;
  signOut(): Promise<void>;
  // Identifies the player to our server, Guest or Account. Null for someone
  // who hasn't played yet. Throws if a saved session can't be restored.
  getToken(): Promise<string | null>;
  // The same, but creates a Guest if there is nobody yet.
  ensurePlayer(): Promise<string>;
}

const AuthContext = createContext<AuthValue | null>(null);

// Where Supabase sends players back to. The final slash matters: it has to
// match the "https://site/**" entry in Supabase's allowed redirect URLs.
function returnAddress(): string {
  return `${window.location.origin}/`;
}

// Holds the Guest's token while they sign in, including the trip to Google and
// back, so their games can be moved to the Account afterwards.
const GUEST_TOKEN_KEY = "guest-token";

const isAccount = (session: Session | null) => session !== null && !session.user.is_anonymous;

async function readSession(supabase: SupabaseClient): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession();
  // Any other error means the saved session is no longer valid, which is the
  // same as not having one.
  if (error?.name === "AuthRetryableFetchError") throw error;
  return data.session;
}

// Wraps the app and keeps the Supabase session in React state, so any
// component can ask "who is signed in?" via useAuth() instead of talking to
// Supabase directly. Also exposes the sign-in/sign-up/sign-out helpers.
//
// supabase-js is loaded lazily (see lib/supabaseClient.ts): on startup only
// if this browser already has a player, otherwise at their first Daily guess
// or when they sign in.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(() => mightHaveSession());
  const connectRef = useRef<Promise<SupabaseClient> | null>(null);
  const newGuestRef = useRef<Promise<string> | null>(null);
  const claimRef = useRef<Promise<void> | null>(null);
  const latestRef = useRef(0);

  // Moves a waiting Guest's games to the Account, if there is one. Never
  // fails: signing in matters more. If the server can't be reached even after
  // a few tries, the token stays for the next visit, though Supabase only
  // accepts it for about an hour.
  const claimWaitingGuest = useCallback((accountToken: string): Promise<void> => {
    const guestToken = readItem(GUEST_TOKEN_KEY);
    if (!guestToken) return Promise.resolve();
    claimRef.current ??= claimGuest(guestToken, accountToken)
      .then(() => {
        removeItem(GUEST_TOKEN_KEY);
        forgetDevGuest();
      })
      .catch((error) => {
        console.error("Couldn't move the Guest's games:", error);
        if (error instanceof ApiError && error.status < 500) removeItem(GUEST_TOKEN_KEY);
      })
      .finally(() => {
        claimRef.current = null;
      });
    return claimRef.current;
  }, []);

  // Shows an Account only once its games have moved, so the Daily never loads
  // without them. If the session changes meanwhile, the newest one wins.
  const showSession = useCallback(
    async (next: Session | null) => {
      const turn = ++latestRef.current;
      if (next && isAccount(next)) await claimWaitingGuest(next.access_token);
      if (turn !== latestRef.current) return;
      setSession(next);
      setLoading(false);
    },
    [claimWaitingGuest]
  );

  // Loads supabase-js (once), restores any saved session and subscribes so
  // sign-ins/sign-outs update the UI immediately. Returns the client.
  const connect = useCallback(() => {
    if (!connectRef.current) {
      connectRef.current = getSupabase()
        .then(async (supabase) => {
          if (!supabase) throw new Error("Accounts aren't set up on this site");
          await showSession(await readSession(supabase));

          supabase.auth.onAuthStateChange((_event, nextSession) => {
            // Not awaited: supabase-js waits for its listeners.
            void showSession(nextSession);
            // After an OAuth round-trip the URL carries ?code=...; clean it up
            // once supabase-js has exchanged it for a session.
            if (nextSession && window.location.search.includes("code=")) {
              window.history.replaceState({}, "", window.location.pathname);
            }
          });
          return supabase;
        })
        .catch((error) => {
          connectRef.current = null;
          setLoading(false);
          throw error;
        });
    }
    return connectRef.current;
  }, [showSession]);

  useEffect(() => {
    if (mightHaveSession()) connect().catch(console.error);
  }, [connect]);

  const getToken = useCallback(async (): Promise<string | null> => {
    const hasSession = connectRef.current !== null || mightHaveSession();
    const current = hasSession ? await readSession(await connect()) : null;
    // Just signed in: wait until the Guest's games have arrived.
    if (isAccount(current)) await claimRef.current;
    return current?.access_token ?? devGuestToken();
  }, [connect]);

  const ensurePlayer = useCallback((): Promise<string> => {
    newGuestRef.current ??= (async () => {
      const existing = (await getToken()) ?? createDevGuest();
      if (existing) return existing;
      const supabase = await connect();
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      if (!data.session) throw new Error("Supabase created a Guest without a session");
      return data.session.access_token;
    })().finally(() => {
      newGuestRef.current = null;
    });
    return newGuestRef.current;
  }, [connect, getToken]);

  // Call before signing in, while the Guest's session still exists.
  async function rememberGuest(supabase: SupabaseClient) {
    const current = await readSession(supabase);
    const guestToken = current?.user.is_anonymous ? current.access_token : devGuestToken();
    if (guestToken) writeItem(GUEST_TOKEN_KEY, guestToken);
    else removeItem(GUEST_TOKEN_KEY);
  }

  // Creates a new email/password account. Throws on failure so callers can
  // show the error message in the form.
  async function signUp(email: string, password: string) {
    const supabase = await connect();
    await rememberGuest(supabase);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: returnAddress() },
    });
    if (error) throw error;
  }

  // Signs in with email/password. The onAuthStateChange listener above picks
  // up the new session, so there's nothing else to do here on success.
  async function signIn(email: string, password: string) {
    const supabase = await connect();
    await rememberGuest(supabase);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  // Starts an OAuth sign-in (e.g. "google"). This navigates the
  // browser away to the provider and back, so nothing after the call runs.
  async function signInWithProvider(provider: Provider) {
    const supabase = await connect();
    await rememberGuest(supabase);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: returnAddress(),
      },
    });
    if (error) throw error;
  }

  async function signOut() {
    const supabase = await connect();
    // "local": by default Supabase would sign out every device, and the others
    // would keep using a session our server no longer accepts.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  }

  const value: AuthValue = {
    user: session && isAccount(session) ? session.user : null,
    loading,
    enabled: supabaseEnabled,
    signUp,
    signIn,
    signInWithProvider,
    signOut,
    getToken,
    ensurePlayer,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Convenience hook: read the current user/session and auth helpers anywhere
// inside <AuthProvider>.
export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}
