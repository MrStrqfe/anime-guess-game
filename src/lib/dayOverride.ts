import { getPuzzleNumber } from "../game/daily";

// Dev helper: ?day=N on the URL previews a different puzzle number. It also
// keeps that preview's progress separate, so it never touches real streaks.
function dayOverride(): number | null {
  if (typeof window === "undefined" || process.env.NODE_ENV === "production") return null;
  const value = Number(new URLSearchParams(window.location.search).get("day"));
  return Number.isInteger(value) && value > 0 ? value : null;
}

// localStorage prefix for daily progress/streaks; ?day previews get their own.
export const DAILY_STORAGE_PREFIX = dayOverride() ? "daily-preview" : "daily";

// The Daily number in play: today's, unless ?day=N asks for another.
export function currentPuzzleNumber(): number {
  return dayOverride() ?? getPuzzleNumber(new Date());
}
