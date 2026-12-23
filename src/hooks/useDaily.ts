import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordDaily } from "../api/stats";
import { getDailyAnime, MAX_GUESSES, searchTitles, type PoolAnime } from "../game/daily";
import type { ClipMap, GameState } from "../game/reducer";
import { loadDailyPool } from "../lib/dailyPoolLoader";
import {
  currentStreak,
  loadProgress,
  loadStreak,
  recordFinished,
  saveProgress,
} from "../lib/dailyProgress";
import { currentPuzzleNumber } from "../lib/dayOverride";
import { reloadPage } from "../lib/reloadPage";
import type { GameActions } from "./useGameState";

interface DailyOptions {
  state: GameState;
  actions: GameActions;
  userId: string | null;
  autoStart: boolean; // start as soon as the pool loads (returning players)
  onPoolError(): void;
}

// Everything around the Daily that isn't a game rule: loading the pool,
// starting or resuming today's Daily, saving progress, and recording the
// finished result.
export function useDaily({ state, actions, userId, autoStart, onPoolError }: DailyOptions) {
  const isDaily = state.mode === "daily";

  // Today's puzzle is fixed for the life of the page; a new day is picked up
  // by reloading (see below).
  const [puzzleNumber] = useState(() => currentPuzzleNumber());
  // The pool is fetched as a separate file; null until it arrives.
  const [pool, setPool] = useState<PoolAnime[] | null>(null);
  // Set when the Daily should start but the pool may not have loaded yet;
  // the effect below starts it as soon as both are true.
  const [requested, setRequested] = useState(autoStart);
  const [streak, setStreak] = useState(() => {
    const saved = loadStreak();
    return { current: currentStreak(saved, puzzleNumber), longest: saved.longest };
  });

  const anime = useMemo(() => (pool ? getDailyAnime(pool, puzzleNumber) : []), [pool, puzzleNumber]);
  const search = useCallback((query: string) => (pool ? searchTitles(pool, query) : []), [pool]);

  // The clip map the game reducer expects, in play order. The display title
  // goes first so the result sheet reveals it; `hints` unlock stage by stage.
  const clips = useMemo<ClipMap>(
    () =>
      Object.fromEntries(
        anime.map(({ videoUrl, title, answers, hints }) => [
          videoUrl,
          { answers: [title, ...answers.filter((answer) => answer !== title)], hints },
        ])
      ),
    [anime]
  );

  // Loading can finish long after it started, so always call the latest
  // onPoolError rather than the one from that render.
  const onPoolErrorRef = useRef(onPoolError);
  onPoolErrorRef.current = onPoolError;
  const poolFailedRef = useRef(false);

  // The loader retries by itself; this gives up once it does, until the
  // player asks for the Daily again.
  const loadPool = useCallback(() => {
    poolFailedRef.current = false;
    loadDailyPool()
      .then(setPool)
      .catch((error) => {
        console.error("Failed to load the daily pool:", error);
        poolFailedRef.current = true;
        setRequested(false);
        onPoolErrorRef.current();
      });
  }, []);

  useEffect(loadPool, [loadPool]);

  // Pick up the new day when the results have been left open past midnight,
  // including on a computer that was asleep at the time. A Daily finished
  // after midnight keeps its results up until the player comes back to the tab.
  const showingResults = isDaily && state.phase === "gameOver";
  useEffect(() => {
    if (!showingResults) return;
    const isNewDay = () => currentPuzzleNumber() !== puzzleNumber;
    const check = () => {
      if (!document.hidden && isNewDay()) reloadPage();
    };
    const interval = isNewDay() ? undefined : setInterval(check, 1000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [showingResults, puzzleNumber]);

  function start() {
    if (currentPuzzleNumber() !== puzzleNumber) {
      reloadPage(); // a new day has begun since the page loaded
      return;
    }
    setRequested(true);
    if (poolFailedRef.current) loadPool();
  }

  // Start today's Daily, resuming any saved progress (or going straight to
  // the results if it's already done).
  useEffect(() => {
    if (!pool || !requested) return;
    setRequested(false);
    actions.startDaily(clips, puzzleNumber, loadProgress(puzzleNumber) ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, requested, clips, puzzleNumber]);

  // Save progress after every guess, so a refresh can't reset guesses. Once a
  // round is revealed its guesses are spent, so the next round starts with a
  // full set.
  useEffect(() => {
    if (!isDaily || state.puzzleNumber !== puzzleNumber) return;
    saveProgress(puzzleNumber, {
      attempts: state.roundAttempts,
      remainingGuesses: state.revealed ? MAX_GUESSES : state.remainingGuesses,
    });
  }, [isDaily, state.puzzleNumber, state.roundAttempts, state.remainingGuesses, state.revealed, puzzleNumber]);

  // When today's last anime is answered: update the browser streak, and for
  // signed-in players record the result to their account (the server ignores
  // repeats, so revisits are harmless and pick up the account's streak).
  const done = isDaily && state.roundAttempts.length >= state.totalQuestions;
  useEffect(() => {
    if (!done || state.puzzleNumber !== puzzleNumber) return;
    const local = recordFinished(puzzleNumber, state.roundAttempts);
    setStreak({ current: local.current, longest: local.longest });
    if (!userId) return;
    let cancelled = false;
    recordDaily(puzzleNumber, state.roundAttempts)
      .then((server) => {
        if (!cancelled && server) setStreak({ current: server.current, longest: server.longest });
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, userId]);

  return {
    puzzleNumber,
    anime,
    streak,
    search,
    start,
    // Stops a still-loading pool from pulling the player back into the Daily.
    cancelStart: () => setRequested(false),
  };
}
