// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchAnimeThemes } from "../api/animeThemes";
import { AuthProvider } from "../context/AuthContext";
import { getDailyNumber, type PoolAnime } from "../game/daily";
import { loadDailyPool } from "../lib/dailyPoolLoader";
import { reloadPage } from "../lib/reloadPage";
import Game from "./Game";

vi.mock("../lib/dailyPoolLoader");
vi.mock("../api/animeThemes");
vi.mock("../lib/reloadPage");
vi.mock("../api/jikan", () => ({ fetchSuggestions: async () => [] }));

const pool: PoolAnime[] = Array.from({ length: 30 }, (_, i) => ({
  anilistId: i,
  malId: i,
  title: `Anime ${i}`,
  answers: [`Anime ${i}`],
  hints: [`First hint ${i}`, `Second hint ${i}`],
  videoUrl: `https://clips.test/${i}.webm`,
}));

const renderGame = () =>
  render(
    <AuthProvider>
      <Game />
    </AuthProvider>
  );

beforeEach(() => {
  vi.mocked(reloadPage).mockClear();
  localStorage.clear();
  localStorage.setItem("intro-seen", "true");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  // Reduced motion skips the card animations, which jsdom can't run.
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("falls back to Practice when the pool cannot load", async () => {
  vi.mocked(loadDailyPool).mockRejectedValue(new Error("offline"));
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  expect(screen.getByText("Practice").getAttribute("aria-pressed")).toBe("true");
});

test("a returning player resumes today's Daily with their spent guesses", async () => {
  vi.mocked(loadDailyPool).mockResolvedValue(pool);
  localStorage.setItem(
    `daily-${getDailyNumber(new Date())}`,
    JSON.stringify({ attempts: [1], remainingGuesses: 1 })
  );
  renderGame();
  await screen.findByText("Give up"); // the last stage's label
  expect(document.querySelector("#score")?.textContent).toBe("100");
});

test("a new player sees How to Play before the Daily starts", async () => {
  localStorage.clear();
  vi.mocked(loadDailyPool).mockResolvedValue(pool);
  renderGame();
  expect(screen.queryByText(/^Skip/)).toBeNull();
  fireEvent.click(screen.getByText("Start Game"));
  await screen.findByText("Skip +22s");
});

test("tells the player when the Library cannot load, and keeps their game", async () => {
  vi.mocked(loadDailyPool).mockResolvedValue(pool);
  vi.mocked(fetchAnimeThemes).mockRejectedValue(new Error("503"));
  renderGame();
  fireEvent.click(screen.getByText("Practice"));
  const clip = () => document.querySelector("#anime-video")?.getAttribute("src");
  await waitFor(() => expect(clip()).toMatch(/^\/videos\//));
  const before = clip();
  fireEvent.click(screen.getByText("Library"));
  await screen.findByText("Couldn't load the Library — try again later");
  expect(clip()).toBe(before);
});

test("choosing Daily after the pool failed tries again", async () => {
  vi.mocked(loadDailyPool).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(pool);
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  fireEvent.click(screen.getByText("Daily"));
  await screen.findByText("Skip +22s");
});

test("a failed retry keeps the Practice game in progress", async () => {
  vi.mocked(loadDailyPool).mockRejectedValue(new Error("offline"));
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  fireEvent.change(screen.getByPlaceholderText("Name this anime…"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByText("Submit"));
  await screen.findByText("Not quite — 2 guesses left");
  const calls = vi.mocked(loadDailyPool).mock.calls.length;
  fireEvent.click(screen.getByText("Daily"));
  await waitFor(() => expect(vi.mocked(loadDailyPool).mock.calls.length).toBe(calls + 1));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByText(/^Not quite/).textContent).toContain("2 guesses left");
});

const BEFORE_MIDNIGHT = new Date(2026, 11, 22, 22, 0);
const NEXT_MORNING = new Date(2026, 11, 23, 9, 0);

// Only the clock is faked, so timers and promises still run for real.
async function renderDailyOn(date: Date, attempts: number[]) {
  vi.useFakeTimers({ toFake: ["Date"], now: date });
  vi.mocked(loadDailyPool).mockResolvedValue(pool);
  localStorage.setItem(
    `daily-${getDailyNumber(date)}`,
    JSON.stringify({ attempts, remainingGuesses: 3 })
  );
  renderGame();
  await waitFor(() => expect(document.querySelector("#anime-video")?.getAttribute("src")).toBeTruthy());
}

test("results left open overnight reload into the new Daily", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, Array(10).fill(1));
  expect(reloadPage).not.toHaveBeenCalled();
  vi.setSystemTime(NEXT_MORNING);
  await waitFor(() => expect(reloadPage).toHaveBeenCalled(), { timeout: 2500 });
});

test("a Daily in progress at midnight is not interrupted", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, [1]);
  vi.setSystemTime(NEXT_MORNING);
  fireEvent.focus(window);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(reloadPage).not.toHaveBeenCalled();
});

test("choosing Daily on a new day reloads into it", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, [1]);
  fireEvent.click(screen.getByText("Practice"));
  vi.setSystemTime(NEXT_MORNING);
  fireEvent.click(screen.getByText("Daily"));
  expect(reloadPage).toHaveBeenCalled();
});
