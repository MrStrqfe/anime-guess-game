import { useState } from "react";
import type { FriendsView } from "../game/friendsView";
import type { Standing } from "../game/leaderboard";
import TabBar from "./TabBar";

type Period = "today" | "week";
const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
];

interface FriendsLeaderboardProps {
  view: FriendsView;
  onFindFriends(): void;
}

// The player and their Friends by Daily points.
export default function FriendsLeaderboard({ view, onFindFriends }: FriendsLeaderboardProps) {
  const [period, setPeriod] = useState<Period>("today");
  return (
    <>
      <TabBar tabs={PERIODS} value={period} onChange={setPeriod} label="Period" panelId="standings-panel" />
      <div
        id="standings-panel"
        role="tabpanel"
        aria-labelledby={`standings-panel-${period}`}
        className="mt-3"
      >
        {view.locked && (
          <p className="m-0 mb-2 text-[13px] text-dim tracking-[-0.01em]">
            Finish today's Daily to see everyone's points.
          </p>
        )}
        <ol aria-label="Leaderboard" className="m-0 p-0 list-none text-left">
          {view[period].map((standing) => (
            <Row key={standing.username} {...standing} />
          ))}
        </ol>
        {view.friends.length === 0 && (
          <div className="mt-6 text-[14px] text-dim tracking-[-0.01em]">
            <p className="m-0 mb-3">Add a friend to get started</p>
            <button type="button" className="cta-btn" onClick={onFindFriends}>
              Find friends
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function Row({ username, me, finished, points, rank }: Standing) {
  return (
    <li
      aria-current={me || undefined}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[14px] tracking-[-0.01em] ${
        me ? "bg-fill" : ""
      }`}
    >
      <span className="w-6 shrink-0 text-dim [font-variant-numeric:tabular-nums]">{rank}</span>
      <span className={`flex-1 min-w-0 truncate ${finished ? "text-light" : "text-dim"}`}>
        {username}
        {me && <span className="text-dim"> (you)</span>}
      </span>
      {points !== null ? (
        <span className="shrink-0 font-semibold text-light [font-variant-numeric:tabular-nums]">
          {points.toLocaleString("en-US")}
        </span>
      ) : (
        <span className="shrink-0 text-[13px] text-dim">{finished ? "Finished" : "Not finished yet"}</span>
      )}
    </li>
  );
}
