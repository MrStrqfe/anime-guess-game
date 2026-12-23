import { getDailyNumber } from "../game/daily";

// Dev helper: ?day=N on the URL previews a different Daily. Development uses a
// local database, so previews never touch real Streaks.
function dayOverride(): number | null {
  if (typeof window === "undefined" || process.env.NODE_ENV === "production") return null;
  const value = Number(new URLSearchParams(window.location.search).get("day"));
  return Number.isInteger(value) && value > 0 ? value : null;
}

// The Daily number in play: today's, unless ?day=N asks for another.
export function currentDailyNumber(): number {
  return dayOverride() ?? getDailyNumber(new Date());
}
