import { readItem, removeItem, writeItem } from "./storage";

// `npm run dev` doesn't create Guests in Supabase: that would fill the live
// project with made-up players, and wouldn't work at all without its keys.
// Instead it invents a player, which src/server/auth.ts accepts only in
// development.
const KEY = "dev-guest";
const isDev = process.env.NODE_ENV === "development";

export function devGuestToken(): string | null {
  return isDev ? readItem(KEY) : null;
}

export function createDevGuest(): string | null {
  if (!isDev) return null;
  const token = devGuestToken() ?? `dev-guest-${crypto.randomUUID()}`;
  writeItem(KEY, token);
  return token;
}

export function forgetDevGuest(): void {
  if (isDev) removeItem(KEY);
}
