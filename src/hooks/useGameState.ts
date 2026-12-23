import { useCallback, useReducer, useRef } from "react";
import { fallbackClips } from "../data/fallbackClips";
import { fetchAnimeThemes } from "../api/animeThemes";
import type { DailyView, GuessResult } from "../game/dailyView";
import { initialState, reducer } from "../game/reducer";
import { isCorrectGuess } from "../game/titles";

type SelectYearResult = { ok: true } | { ok: false; reason: "empty" | "network" };

export type GameActions = ReturnType<typeof useGameState>["actions"];

// The hook components actually use. Wraps the reducer and exposes the game
// state plus a set of named actions, so components call e.g.
// actions.submitGuess(...) instead of dispatching raw action objects.
export function useGameState() {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Library clips can take a while. This counts everything that picks what to
  // play, so a load that has been overtaken by a newer choice is dropped.
  const latestChoiceRef = useRef(0);

  // Practice: the original 10-round game on the bundled clips.
  const startGame = useCallback(() => {
    latestChoiceRef.current++;
    dispatch({ type: "START_GAME", videoClips: fallbackClips });
  }, []);

  // Daily: shows what the server answered. useDaily does the asking.
  const showDaily = useCallback((view: DailyView) => {
    latestChoiceRef.current++;
    dispatch({ type: "DAILY_LOADED", view });
  }, []);
  const startSending = useCallback(() => {
    dispatch({ type: "DAILY_SENDING" });
  }, []);
  const showJudgement = useCallback((result: GuessResult, skipped: boolean) => {
    dispatch({ type: "DAILY_JUDGED", result, skipped });
  }, []);
  const stopSending = useCallback(() => {
    dispatch({ type: "DAILY_SEND_FAILED" });
  }, []);

  // Switches between the bundled local clips and the AnimeThemes.moe online
  // library. Fetching the online list can fail (network, API down), so this
  // returns false on failure and leaves the current game untouched.
  // Always clears an active year filter: the toggle and the year selector
  // are mutually resetting, so the dropdown reads "All years" afterwards.
  const toggleClipSource = useCallback(async () => {
    const goingOnline = !state.usingOnlineClips;
    const choice = ++latestChoiceRef.current;
    try {
      const videoClips = goingOnline ? await fetchAnimeThemes() : fallbackClips;
      if (choice !== latestChoiceRef.current) return true;
      dispatch({ type: "SWITCH_SOURCE", videoClips, usingOnlineClips: goingOnline, year: null });
      return true;
    } catch (error) {
      console.error("Failed to switch clip source:", error);
      return choice !== latestChoiceRef.current;
    }
  }, [state.usingOnlineClips]);

  // Restricts the game to anime that aired in `year` (always fetched from
  // the online library) and restarts. `null` returns to the local all-years
  // clips. Returns { ok, reason? } so the caller can surface errors; on
  // failure the current game is left untouched, matching toggleClipSource.
  const selectYear = useCallback(async (year: number | null): Promise<SelectYearResult> => {
    const choice = ++latestChoiceRef.current;
    try {
      const videoClips = year === null ? fallbackClips : await fetchAnimeThemes({ year });
      if (choice !== latestChoiceRef.current) return { ok: true };
      if (year !== null && Object.keys(videoClips).length === 0) {
        return { ok: false, reason: "empty" };
      }
      dispatch({ type: "SWITCH_SOURCE", videoClips, usingOnlineClips: year !== null, year });
      return { ok: true };
    } catch (error) {
      console.error("Failed to load clips for year", year, error);
      if (choice !== latestChoiceRef.current) return { ok: true };
      return { ok: false, reason: "network" };
    }
  }, []);

  const setGuessValue = useCallback((value: string) => {
    dispatch({ type: "SET_GUESS", value });
  }, []);

  // Practice: checks a guess against the accepted answers for the current clip
  // (case- and punctuation-insensitive) and routes to the right outcome:
  // correct, wrong but with guesses left, or wrong on the last guess (which
  // reveals the answer).
  const submitGuess = useCallback(
    (guess: string) => {
      if (isCorrectGuess(guess, state.currentAcceptedAnswers)) {
        dispatch({ type: "SUBMIT_CORRECT" });
        return;
      }

      if (state.remainingGuesses - 1 <= 0) {
        dispatch({ type: "SUBMIT_INCORRECT_FINAL" });
      } else {
        dispatch({ type: "SUBMIT_INCORRECT_RETRY" });
      }
    },
    [state.currentAcceptedAnswers, state.remainingGuesses]
  );

  const showValidationMessage = useCallback(() => {
    dispatch({ type: "SHOW_VALIDATION" });
  }, []);

  const continueAfterReveal = useCallback(() => {
    dispatch({ type: "CONTINUE" });
  }, []);

  const playAgain = useCallback(() => {
    dispatch({ type: "PLAY_AGAIN" });
  }, []);

  return {
    state,
    actions: {
      startGame,
      showDaily,
      startSending,
      showJudgement,
      stopSending,
      toggleClipSource,
      selectYear,
      setGuessValue,
      submitGuess,
      showValidationMessage,
      continueAfterReveal,
      playAgain,
    },
  };
}
