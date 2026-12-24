import { useCallback, useEffect, useRef, useState } from "react";
import { fetchFriends } from "../api/friends";
import { useAuth } from "../context/AuthContext";
import type { FriendsView } from "../game/friendsView";
import { currentDailyNumber } from "../lib/dayOverride";

export interface Friends {
  view: FriendsView | null;
  failed: boolean;
  reload(): Promise<void>;
  // Sends a change, then loads the result. Throws if the change was refused.
  act(send: (token: string) => Promise<unknown>): Promise<void>;
}

// An Account's Friends. Loads after signing in, so waiting requests can be
// shown, and again each time the Friends screen opens.
export function useFriends(open: boolean): Friends {
  const { user, getToken } = useAuth();
  const userId = user?.id ?? null;
  const [view, setView] = useState<FriendsView | null>(null);
  const [failed, setFailed] = useState(false);
  const latestLoadRef = useRef(0); // only the newest load counts

  const requireToken = useCallback(async () => {
    const token = await getToken();
    if (!token) throw new Error("Not signed in");
    return token;
  }, [getToken]);

  const reload = useCallback(async () => {
    const turn = ++latestLoadRef.current;
    setFailed(false);
    try {
      const next = await fetchFriends(currentDailyNumber(), await requireToken());
      if (turn === latestLoadRef.current) setView(next);
    } catch (error) {
      if (turn !== latestLoadRef.current) return;
      console.error("Failed to load Friends:", error);
      setFailed(true);
    }
  }, [requireToken]);

  // Runs before the effect below, so a new Account never sees the last one's.
  useEffect(() => {
    latestLoadRef.current++;
    setView(null);
    setFailed(false);
  }, [userId]);

  // Closing the screen doesn't need a new load.
  const loadedForRef = useRef<string | null>(null);
  useEffect(() => {
    const isNewAccount = loadedForRef.current !== userId;
    loadedForRef.current = userId;
    if (userId && (open || isNewAccount)) reload();
  }, [userId, open, reload]);

  const act = useCallback(
    async (send: (token: string) => Promise<unknown>) => {
      await send(await requireToken());
      await reload();
    },
    [requireToken, reload]
  );

  return { view, failed, reload, act };
}
