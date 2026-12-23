// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchAnimeThemes } from "../api/animeThemes";
import type { DailyView } from "../game/dailyView";
import type { ClipMap } from "../game/reducer";
import { useGameState } from "./useGameState";

vi.mock("../api/animeThemes");

const DAILY: DailyView = {
  dailyNumber: 7,
  attempts: [],
  titles: [],
  points: 0,
  finished: false,
  current: { clipUrl: "daily", hints: [], remainingGuesses: 3 },
  streak: { current: 0, longest: 0 },
};
const clips = (name: string): ClipMap => ({ [name]: { answers: [name] } });

// Each request for Library clips waits until the test answers it.
let answers: { resolve(clips: ClipMap): void; reject(error: Error): void }[];
beforeEach(() => {
  answers = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(fetchAnimeThemes).mockImplementation(
    () => new Promise((resolve, reject) => answers.push({ resolve, reject }))
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup() {
  const { result } = renderHook(() => useGameState());
  act(() => result.current.actions.startGame());
  return result;
}

test("a Library load that finishes after switching to the Daily is ignored", async () => {
  const game = setup();
  const loading = game.current.actions.toggleClipSource();
  act(() => game.current.actions.showDaily(DAILY));
  await act(async () => answers[0].resolve(clips("library")));
  expect(await loading).toBe(true); // nothing to tell the player about
  expect(game.current.state).toMatchObject({ mode: "daily", currentClipUrl: "daily" });
});

test("a Library load that fails after switching to the Daily says nothing", async () => {
  const game = setup();
  const loading = game.current.actions.selectYear(2013);
  act(() => game.current.actions.showDaily(DAILY));
  await act(async () => answers[0].reject(new Error("503")));
  expect(await loading).toEqual({ ok: true });
});

test("when two years are picked quickly, the last one wins", async () => {
  const game = setup();
  game.current.actions.selectYear(2013);
  game.current.actions.selectYear(2020);
  await act(async () => answers[1].resolve(clips("2020")));
  await act(async () => answers[0].resolve(clips("2013")));
  expect(game.current.state).toMatchObject({ selectedYear: 2020, currentClipUrl: "2020" });
});
