import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Provider, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabase, mightHaveSession, supabaseEnabled } from "../lib/supabaseClient";

interface AuthValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  enabled: boolean;
  signUp(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInWithProvider(provider: Provider): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// Where Supabase sends players back to. The final slash matters: it has to
// match the "https://site/**" entry in Supabase's allowed redirect URLs.
function returnAddress(): string {
  return `${window.location.origin}/`;
}

// Wraps the app and keeps the Supabase session in React state, so any
// component can ask "who is signed in?" via useAuth() instead of talking to
// Supabase directly. Also exposes the sign-in/sign-up/sign-out helpers.
//
// supabase-js is loaded lazily (see lib/supabaseClient.js): on startup only
// if this browser might already be signed in, otherwise the first time an
// auth helper is called. Guests never download it.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(() => mightHaveSession());
  const connectRef = useRef<Promise<SupabaseClient> | null>(null);

  // Loads supabase-js (once), restores any saved session and subscribes so
  // sign-ins/sign-outs update the UI immediately. Returns the client.
  const connect = useCallback(() => {
    if (!connectRef.current) {
      connectRef.current = getSupabase()
        .then(async (supabase) => {
          if (!supabase) throw new Error("Accounts aren't set up on this site");
          const { data } = await supabase.auth.getSession();
          setSession(data.session);
          setLoading(false);

          supabase.auth.onAuthStateChange((_event, nextSession) => {
            setSession(nextSession);
            setLoading(false);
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
  }, []);

  useEffect(() => {
    if (mightHaveSession()) connect().catch(console.error);
  }, [connect]);

  // Creates a new email/password account. Throws on failure so callers can
  // show the error message in the form.
  async function signUp(email: string, password: string) {
    const supabase = await connect();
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
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  // Starts an OAuth sign-in ("google", "discord", ...). This navigates the
  // browser away to the provider and back, so nothing after the call runs.
  async function signInWithProvider(provider: Provider) {
    const supabase = await connect();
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
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  const value: AuthValue = {
    user: session?.user ?? null,
    session,
    loading,
    enabled: supabaseEnabled,
    signUp,
    signIn,
    signInWithProvider,
    signOut,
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
