import { useCallback, useEffect, useRef, useState } from "react";
import { fetchDistributions } from "../api/daily";
import { useAuth } from "../context/AuthContext";
import type { Distributions } from "../game/distribution";

// How the player's results compare with everyone else's. Loads when `visible`
// turns true, and again when the player comes back to the page. reload() gets
// newer numbers and keeps the old ones until then.
export function useDistributions(dailyNumber: number | null, visible: boolean) {
  const { user, getToken } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<Distributions | null>(null);
  const [failed, setFailed] = useState(false);
  const latestLoadRef = useRef(0); // only the newest load counts

  const reload = useCallback(async () => {
    if (dailyNumber === null) return;
    const turn = ++latestLoadRef.current;
    setFailed(false);
    try {
      const token = await getToken();
      if (!token) throw new Error("Nobody is playing");
      const charts = await fetchDistributions(dailyNumber, token);
      if (turn === latestLoadRef.current) setData(charts);
    } catch (error) {
      if (turn !== latestLoadRef.current) return;
      console.error("Failed to load the Distribution:", error);
      setFailed(true);
    }
  }, [dailyNumber, getToken]);

  // Each player has their own numbers, so signing in or out starts over.
  useEffect(() => {
    if (!visible) return;
    setData(null);
    reload();
    const handleReturn = () => {
      if (!document.hidden) reload();
    };
    document.addEventListener("visibilitychange", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      latestLoadRef.current++;
    };
  }, [visible, userId, reload]);

  return { data, failed, reload };
}
