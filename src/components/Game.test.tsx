// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchAnimeThemes } from "../api/animeThemes";
import { AuthProvider } from "../context/AuthContext";
import { getPuzzleNumber, type PoolAnime } from "../game/daily";
import { loadDailyPool } from "../lib/dailyPoolLoader";
import Game from "./Game";

vi.mock("../lib/dailyPoolLoader");
vi.mock("../api/animeThemes");
vi.mock("../api/jikan", () => ({ fetchSuggestions: async () => [] }));

const pool: PoolAnime[] = Array.from({ length: 6 }, (_, i) => ({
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
  localStorage.clear();
  localStorage.setItem("intro-seen", "true");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  // Reduced motion skips the card animations, which jsdom can't run.
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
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
    `daily-${getPuzzleNumber(new Date())}`,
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
