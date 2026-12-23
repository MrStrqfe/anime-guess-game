import type { SupabaseClient } from "@supabase/supabase-js";
import type { Attempt } from "../game/daily";
import { getSupabase } from "../lib/supabaseClient";

// A row of the profiles table (supabase/schema.sql). The daily columns come
// from supabase/daily.sql and are missing if that hasn't been run.
export interface ProfileStats {
  id: string;
  username: string | null;
  games_played: number;
  total_correct: number;
  total_answered: number;
  best_score: number;
  current_streak: number;
  longest_streak: number;
  updated_at: string;
  daily_played?: number;
  daily_perfect?: number;
  daily_total_points?: number;
  daily_best_points?: number;
  daily_current_streak?: number;
  daily_longest_streak?: number;
  daily_last_puzzle?: number | null;
}

async function requireSupabase(): Promise<SupabaseClient> {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Accounts aren't set up on this site");
  return supabase;
}

// These are only called for signed-in players, so supabase-js is already
// loaded by then; getSupabase() just returns the shared client.

// Records one finished game. roundResults is the ordered per-round
// correctness array (e.g. [true, false, true, ...]); all stat aggregation
// (totals, best score, streaks) happens server-side in the record_game RPC.
export async function recordGame(roundResults: boolean[]): Promise<void> {
  const supabase = await requireSupabase();
  // rpc = execute a custom PostgreSQL function directly from the server
  const { error } = await supabase.rpc("record_game", { p_results: roundResults });
  if (error) throw error;
}

export async function fetchMyStats(userId: string): Promise<ProfileStats> {
  const supabase = await requireSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  if (error) throw error;
  return data;
}

// Records one finished daily for the signed-in player. attempts holds the
// stage that got each anime (1-3) or 0 for a miss; the server works out the
// points from that (100 / 60 / 30). It ignores repeats for the same puzzle
// and returns the updated daily streak:
// { current, longest }.
export async function recordDaily(
  puzzleNumber: number,
  attempts: Attempt[]
): Promise<{ current: number; longest: number }> {
  const supabase = await requireSupabase();
  const { data, error } = await supabase.rpc("record_daily", {
    p_puzzle: puzzleNumber,
    p_attempts: attempts,
  });
  if (error) throw error;
  return data;
}
