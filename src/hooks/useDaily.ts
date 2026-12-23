import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, fetchDaily, sendGuess } from "../api/daily";
import { searchTitles, type TitleEntry } from "../game/daily";
import type { DailyView } from "../game/dailyView";
import type { GameState } from "../game/reducer";
import { currentDailyNumber } from "../lib/dayOverride";
import { reloadPage } from "../lib/reloadPage";
import type { GameActions } from "./useGameState";

interface DailyOptions {
  state: GameState;
  actions: GameActions;
  auth: {
    userId: string | null; // null for Guests
    loading: boolean;
    getToken(): Promise<string | null>;
    ensurePlayer(): Promise<string>;
  };
  autoStart: boolean; // show the Daily as soon as it loads (returning players)
  onLoadError(): void;
  onSendError(): void;
}

// Connects the Daily to the server: loads the player's Daily, sends their
// guesses, and picks up the next one after midnight.
export function useDaily({ state, actions, auth, autoStart, onLoadError, onSendError }: DailyOptions) {
  const isDaily = state.mode === "daily";
  const { userId, loading, getToken, ensurePlayer } = auth;

  // Fixed for the life of the page, so a Daily can be finished after
  // midnight. A new day is picked up by reloading (see below).
  const [dailyNumber] = useState(currentDailyNumber);

  // Loading can finish long after it started, so always call the latest
  // callback rather than the one from that render.
  const onLoadErrorRef = useRef(onLoadError);
  onLoadErrorRef.current = onLoadError;

  const latestLoadRef = useRef(0);
  // Whether the Daily is on screen, or should be once it has loaded.
  const wantedRef = useRef(autoStart);
  const preloadRef = useRef<Promise<DailyView> | null>(null);
  const request = useCallback(
    async () => fetchDaily(dailyNumber, await getToken()),
    [dailyNumber, getToken]
  );

  // Loads the player's Daily and shows it. Only the newest load counts, so a
  // slow answer can't replace a newer one or pull the player out of Practice.
  const load = useCallback(async () => {
    const turn = ++latestLoadRef.current;
    wantedRef.current = true;
    const loadingView = preloadRef.current ?? request();
    preloadRef.current = null;
    try {
      const view = await loadingView;
      if (turn === latestLoadRef.current) actions.showDaily(view);
    } catch (error) {
      if (turn !== latestLoadRef.current) return;
      wantedRef.current = false;
      console.error("Failed to load the Daily:", error);
      onLoadErrorRef.current();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // The first load waits until it's known who is playing. After that, signing
  // in or out loads the Daily again, because each player has their own.
  const loadedForRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (loading || loadedForRef.current === userId) return;
    loadedForRef.current = userId;
    preloadRef.current = null;
    if (wantedRef.current) {
      load();
    } else if (state.phase === "intro") {
      // Still reading How to Play: have the Daily ready for when they start.
      preloadRef.current = request();
      preloadRef.current.catch(() => {}); // load() reports it
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, userId]);

  function start() {
    if (currentDailyNumber() !== dailyNumber) reloadPage(); // a new day has begun
    else load();
  }

  // Sends a guess, or a Skip (null). Creates a Guest on the very first one.
  const sendingRef = useRef(false);
  async function guess(text: string | null) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    actions.startSending();
    try {
      const token = await ensurePlayer();
      const result = await sendGuess(
        {
          dailyNumber,
          round: state.questionsAnswered,
          remainingGuesses: state.remainingGuesses,
          guess: text,
        },
        token
      );
      actions.showJudgement(result, text === null);
    } catch (error) {
      console.error("Failed to send the guess:", error);
      actions.stopSending();
      // Left open for so long that the server no longer accepts this Daily.
      const isClosed = error instanceof ApiError && error.status === 400;
      if (isClosed && currentDailyNumber() !== dailyNumber) reloadPage();
      else onSendError();
    } finally {
      sendingRef.current = false;
    }
  }

  // Suggestions. Without the list, the guess box still looks titles up online.
  const [titles, setTitles] = useState<TitleEntry[]>([]);
  useEffect(() => {
    fetch("/data/titles.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Status ${response.status}`);
        return response.json();
      })
      .then(setTitles)
      .catch((error) => console.error("Failed to load the title list:", error));
  }, []);
  const search = useCallback((query: string) => searchTitles(titles, query), [titles]);

  // Pick up the new day when the results have been left open past midnight,
  // including on a computer that was asleep at the time. A Daily finished
  // after midnight keeps its results up until the player comes back to the tab.
  const showingResults = isDaily && state.phase === "gameOver";
  useEffect(() => {
    if (!showingResults) return;
    const isNewDay = () => currentDailyNumber() !== dailyNumber;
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
  }, [showingResults, dailyNumber]);

  return {
    dailyNumber,
    search,
    start,
    guess,
    // Call when leaving for Practice, so a Daily still loading can't replace it.
    cancelStart: () => {
      latestLoadRef.current++;
      wantedRef.current = false;
    },
  };
}
