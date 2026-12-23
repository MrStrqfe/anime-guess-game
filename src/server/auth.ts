import "server-only";
import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";

export interface Player {
  id: string;
  isGuest: boolean;
}

// See src/lib/devGuest.ts.
const DEV_GUEST = /^dev-guest-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

// Who a token belongs to, or null if Supabase doesn't accept it. Throws when
// Supabase can't be reached, so an outage never looks like a new player.
export async function playerFromToken(token: string): Promise<Player | null> {
  if (process.env.NODE_ENV === "development") {
    const id = DEV_GUEST.exec(token)?.[1];
    if (id) return { id, isGuest: true };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500)) throw error;
  return data.user ? { id: data.user.id, isGuest: data.user.is_anonymous === true } : null;
}

export async function getPlayer(request: Request): Promise<Player | null> {
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  return token ? playerFromToken(token) : null;
}
