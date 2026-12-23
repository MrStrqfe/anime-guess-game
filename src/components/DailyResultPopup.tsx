import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  MAX_DAILY_POINTS,
  msUntilNextDaily,
  STAGE_POINTS,
  STAGE_SECONDS,
  type Attempt,
} from "../game/daily";
import type { DailyView } from "../game/dailyView";
import type { Distribution } from "../game/distribution";
import { useDistributions } from "../hooks/useDistributions";
import DistributionChart from "./DistributionChart";

// Per-anime result squares: solved at stage 1 / 2 / 3, or missed.
const SQUARES: Record<Attempt, string> = { 1: "🟩", 2: "🟨", 3: "🟧", 0: "🟥" };

// "8s · +100", "1:00 · +30", "Missed"
function attemptLabel(attempt: Attempt): string {
  if (!attempt) return "Missed";
  const seconds = STAGE_SECONDS[attempt - 1];
  const time = seconds >= 60 ? `${seconds / 60}:00` : `${seconds}s`;
  return `${time} · +${STAGE_POINTS[attempt]}`;
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function buildShareText({ dailyNumber, points, attempts }: DailyView): string {
  const url = window.location.origin + window.location.pathname;
  return `AniBlur Daily #${dailyNumber} · ${points}/${MAX_DAILY_POINTS}\n${attempts
    .map((a) => SQUARES[a])
    .join("")}\n${url}`;
}

type Tab = "list" | "today" | "week";
const TABS: { id: Tab; label: string }[] = [
  { id: "list", label: "My anime" },
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
];

interface DailyResultPopupProps {
  visible: boolean;
  view: DailyView | null;
  onPractice(): void;
}

// End-of-day sheet for the Daily: points, each anime's title with the stage it
// was solved at, streak, share button, and a countdown to tomorrow's Daily.
// Shown again on revisits until midnight, when useDaily reloads the page so the
// new Daily starts. The list scrolls by itself on small screens, so the streak
// and Share button stay in view. The other tabs compare the player's points
// with everyone else's; if that can't load, the rest still works.
export default function DailyResultPopup({ visible, view, onPractice }: DailyResultPopupProps) {
  const [countdown, setCountdown] = useState(() => msUntilNextDaily());
  const [shareNote, setShareNote] = useState("");
  const [tab, setTab] = useState<Tab>("list");
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const comparison = useDistributions(view?.dailyNumber ?? null, visible);

  useEffect(() => {
    if (!visible) return;
    const tick = () => setCountdown(msUntilNextDaily());
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [visible]);

  if (!view) return null;
  const { dailyNumber, points, titles, attempts, streak } = view;

  function chooseTab(next: Tab) {
    setTab(next);
    if (next !== "list") comparison.reload(); // more people may have finished
  }

  function handleTabKey(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = TABS.findIndex(({ id }) => id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    chooseTab(next);
    tabRefs.current[next]?.focus();
  }

  const beat = comparison.data?.today.beat ?? null;

  async function handleShare(finished: DailyView) {
    const text = buildShareText(finished);
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareNote("Copied to clipboard");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return; // user closed the share sheet
      setShareNote("Couldn't copy — try again");
    }
    setTimeout(() => setShareNote(""), 2200);
  }

  return (
    <div id="daily-result-popup" className={`popup ${visible ? "" : "hidden"}`}>
      <div className="sheet w-[min(420px,100%)] pt-7 pb-6">
        <p className="m-0 text-[13px] font-medium tracking-[0.06em] uppercase text-dim">
          Daily #{dailyNumber}
        </p>
        <div className="mt-2 text-[56px] font-semibold tracking-[-0.04em] leading-none text-light [font-variant-numeric:tabular-nums]">
          {points}
          <span className="text-dim text-[28px] font-medium">/{MAX_DAILY_POINTS}</span>
        </div>
        <p className="mt-1.5 mb-0 text-[13px] text-dim tracking-[-0.01em]">
          {beat === null ? "points" : `You beat ${beat}% of players today`}
        </p>

        <div
          role="tablist"
          aria-label="Results"
          className="mt-4 mb-3 inline-flex bg-fill border border-line-soft rounded-[980px] p-0.5"
          onKeyDown={handleTabKey}
        >
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              ref={(button) => {
                tabRefs.current[id] = button;
              }}
              role="tab"
              id={`results-tab-${id}`}
              aria-controls="results-panel"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              className={`px-[clamp(8px,3.6vw,14px)] py-1 whitespace-nowrap rounded-[980px] border-none font-body text-[13px] tracking-[-0.01em] cursor-pointer transition-[background-color,color] duration-[250ms] ${
                tab === id ? "bg-fill-selected text-light font-medium" : "bg-transparent text-dim"
              }`}
              onClick={() => chooseTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* The list always keeps its place, so switching tabs never changes
            the sheet's height. Charts are drawn over it. Its own height is what
            the rest of the sheet (420px) leaves free, so Share stays visible. */}
        <div
          id="results-panel"
          role="tabpanel"
          aria-labelledby={`results-tab-${tab}`}
          tabIndex={tab === "list" ? undefined : 0} // the list can be focused itself
          className="relative"
        >
          <ul
            className={`m-0 p-0 list-none text-left max-h-[clamp(140px,90dvh-420px,38dvh)] overflow-y-auto ${
              tab === "list" ? "" : "invisible"
            }`}
            inert={tab !== "list"}
            tabIndex={0}
            aria-label="Today's anime"
          >
            {titles.map((title, i) => (
              <li
                key={i}
                className="flex items-center gap-3 px-1.5 py-[7px] border-b border-[rgba(255,255,255,0.06)]"
              >
                <span className="text-[16px] leading-none" aria-hidden="true">
                  {SQUARES[attempts[i]]}
                </span>
                <span className="flex-1 min-w-0 text-[14px] leading-snug text-body-soft tracking-[-0.01em] break-words">
                  {title}
                </span>
                <span className="text-[12px] text-tert shrink-0 [font-variant-numeric:tabular-nums]">
                  {attemptLabel(attempts[i])}
                </span>
              </li>
            ))}
          </ul>
          {tab !== "list" && (
            <div className="absolute inset-0 flex flex-col">
              <ComparisonPanel
                key={tab}
                tab={tab}
                distribution={comparison.data?.[tab] ?? null}
                failed={comparison.failed}
                onRetry={comparison.reload}
              />
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-center gap-8 [font-variant-numeric:tabular-nums]">
          <div>
            <div className="text-[22px] font-semibold text-light">{streak.current}</div>
            <div className="text-[12px] text-dim">Day streak</div>
          </div>
          <div>
            <div className="text-[22px] font-semibold text-light">{streak.longest}</div>
            <div className="text-[12px] text-dim">Best streak</div>
          </div>
          <div>
            <div className="text-[22px] font-semibold text-light">{formatCountdown(countdown)}</div>
            <div className="text-[12px] text-dim">Next daily</div>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center gap-3">
          <button id="share-btn" className="cta-btn" onClick={() => handleShare(view)}>
            {shareNote || "Share result"}
          </button>
          <button
            id="practice-btn"
            type="button"
            className="bg-transparent border-none p-0 text-link text-[14px] font-body cursor-pointer"
            onClick={onPractice}
          >
            Play Practice
          </button>
        </div>
      </div>
    </div>
  );
}

interface ComparisonPanelProps {
  tab: "today" | "week";
  distribution: Distribution | null; // null while loading
  failed: boolean;
  onRetry(): void;
}

function ComparisonPanel({ tab, distribution, failed, onRetry }: ComparisonPanelProps) {
  const retry = (
    <button
      type="button"
      className="bg-transparent border-none p-0 text-link text-[length:inherit] font-body cursor-pointer"
      onClick={onRetry}
    >
      Try again
    </button>
  );

  if (!distribution) {
    return (
      <div className="m-auto text-[14px] text-dim tracking-[-0.01em]" role="status">
        {failed ? "Couldn't load the comparison." : "Loading…"}
        {failed && <div className="mt-2">{retry}</div>}
      </div>
    );
  }

  const { players, score, beat } = distribution;
  const summary =
    players === 1
      ? "You're the first to finish. Check back later!"
      : beat === null
        ? `${players} players so far`
        : `You beat ${beat}% of ${players} players`;

  return (
    <>
      <DistributionChart
        distribution={distribution}
        label={tab === "today" ? "Everyone's points today" : "Everyone's points this week"}
      />
      <div className="mt-2 text-[13px] leading-snug text-body-soft tracking-[-0.01em]">
        {tab === "week" && (
          <p className="m-0 font-medium text-light">
            {`${score.toLocaleString("en-US")} points this week`}
          </p>
        )}
        <p className="m-0">{summary}</p>
        {failed && (
          <p className="m-0 text-dim" role="status">
            <span>Couldn't update.</span> {retry}
          </p>
        )}
      </div>
    </>
  );
}
