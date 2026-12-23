import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { fetchStats } from "../api/daily";
import type { DailyStats } from "../game/dailyView";
import { currentDailyNumber } from "../lib/dayOverride";
import Icon, { PATHS } from "./icons";

interface Tile {
  value: string | number;
  label: string;
}

interface StatsPopupProps {
  visible: boolean;
  onClose(): void;
}

// "My Stats" sheet: an Account's Daily results. Practice keeps no stats.
export default function StatsPopup({ visible, onClose }: StatsPopupProps) {
  const { user, getToken } = useAuth();
  const [stats, setStats] = useState<DailyStats | null>(null);
  const [error, setError] = useState("");
  const userId = user?.id;

  // Refetch on every open so the popup always shows the latest numbers
  // (stats may have changed since the last time it was opened).
  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;
    setStats(null);
    setError("");
    getToken()
      .then((token) => {
        if (!token) throw new Error("Not signed in");
        return fetchStats(currentDailyNumber(), token);
      })
      .then((result) => {
        if (!cancelled) setStats(result);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load your stats. Please try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [visible, userId, getToken]);

  const tiles: Tile[] = stats
    ? [
        { value: stats.played, label: "Dailies Played" },
        { value: stats.played ? stats.best : "—", label: "Top Score" },
        { value: stats.played ? stats.average : "—", label: "Avg Points" },
        { value: stats.perfect, label: "Perfect Days" },
        { value: stats.streak.current, label: "Day Streak" },
        { value: stats.streak.longest, label: "Best Day Streak" },
      ]
    : [];

  return (
    <div className={`popup ${visible ? "" : "hidden"} z-[1050]`}>
      <div className="sheet stats-popup w-[min(460px,100%)] px-7 pb-7">
        <button className="sheet-close" onClick={onClose} aria-label="Close">
          <Icon path={PATHS.cross} size={12} />
        </button>
        <h2 className="m-0 mb-[22px] text-[24px] font-semibold tracking-[-0.025em] text-light">
          My Stats
        </h2>

        {error && (
          <p className="auth-error m-0 text-[13px] text-danger tracking-[-0.01em]">{error}</p>
        )}
        {!error && !stats && (
          <p className="text-dim text-[14px] tracking-[-0.01em] my-6">Loading…</p>
        )}

        {stats && <TileGrid tiles={tiles} />}
      </div>
    </div>
  );
}

function TileGrid({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2.5">
      {tiles.map(({ value, label }) => (
        <div
          key={label}
          className="bg-tile border border-line-soft rounded-[14px] pt-4 px-2.5 pb-3.5"
        >
          <div className="text-[26px] font-semibold tracking-[-0.02em] text-light [font-variant-numeric:tabular-nums]">
            {value}
          </div>
          <div className="text-[12px] text-dim mt-1 tracking-[-0.01em]">{label}</div>
        </div>
      ))}
    </div>
  );
}
