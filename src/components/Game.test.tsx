// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchAnimeThemes } from "../api/animeThemes";
import { ApiError, fetchDaily, sendGuess } from "../api/daily";
import { fetchInvite } from "../api/friends";
import { AuthProvider } from "../context/AuthContext";
import { getDailyNumber, type Attempt } from "../game/daily";
import type { DailyView, GuessResult } from "../game/dailyView";
import { reloadPage } from "../lib/reloadPage";
import Game from "./Game";

vi.mock("../api/daily", async (original) => ({
  ...(await original<typeof import("../api/daily")>()),
  fetchDaily: vi.fn(),
  sendGuess: vi.fn(),
  fetchDistributions: () => new Promise(() => {}), // see DailyResultPopup.test
}));
vi.mock("../api/animeThemes");
vi.mock("../api/friends");
const accounts = vi.hoisted(() => ({ enabled: false }));
vi.mock("../lib/supabaseClient", () => ({
  get supabaseEnabled() {
    return accounts.enabled;
  },
  mightHaveSession: () => false,
  getSupabase: async () => null,
}));
vi.mock("../lib/reloadPage");
vi.mock("../lib/devGuest", () => ({
  devGuestToken: () => "guest",
  createDevGuest: () => "guest",
  forgetDevGuest: () => {},
}));
vi.mock("../api/jikan", () => ({ fetchSuggestions: async () => [] }));

// The server's answer once `attempts` are done.
function view(attempts: Attempt[] = [], remainingGuesses = 3): DailyView {
  const finished = attempts.length === 10;
  return {
    dailyNumber: 45,
    attempts,
    titles: attempts.map((_, i) => `Anime ${i}`),
    points: attempts.length * 100,
    finished,
    current: finished
      ? null
      : {
          clipUrl: `https://clips.test/${attempts.length}.webm`,
          hints: ["First hint", "Second hint"].slice(0, 3 - remainingGuesses),
          remainingGuesses,
        },
    streak: { current: 4, longest: 9 },
  };
}

const renderGame = () =>
  render(
    <AuthProvider>
      <Game />
    </AuthProvider>
  );

beforeEach(() => {
  vi.clearAllMocks();
  accounts.enabled = false;
  vi.mocked(sendGuess).mockReset(); // also forgets answers a failed test left behind
  vi.mocked(fetchDaily).mockResolvedValue(view());
  vi.stubGlobal("fetch", async () => Response.json([])); // titles.json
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

test("the Daily falls back to Practice when the server cannot be reached", async () => {
  vi.mocked(fetchDaily).mockRejectedValue(new Error("offline"));
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  expect(screen.getByText("Practice").getAttribute("aria-pressed")).toBe("true");
});

test("a returning player resumes today's Daily with their spent guesses", async () => {
  vi.mocked(fetchDaily).mockResolvedValue(view([1], 1));
  renderGame();
  await screen.findByText("Give up"); // the last stage's label
  expect(document.querySelector("#score")?.textContent).toBe("100");
  screen.getByText("Second hint");
});

test("a new player sees How to Play before the Daily starts", async () => {
  localStorage.clear();
  vi.mocked(fetchDaily).mockResolvedValue(view());
  renderGame();
  expect(screen.queryByText(/^Skip/)).toBeNull();
  fireEvent.click(screen.getByText("Start Game"));
  await screen.findByText("Skip +22s");
});

test("tells the player when the Library cannot load, and keeps their game", async () => {
  vi.mocked(fetchDaily).mockResolvedValue(view());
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

test("choosing Daily after it failed to load tries again", async () => {
  vi.mocked(fetchDaily).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(view());
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  fireEvent.click(screen.getByText("Daily"));
  await screen.findByText("Skip +22s");
});

test("a failed retry keeps the Practice game in progress", async () => {
  vi.mocked(fetchDaily).mockRejectedValue(new Error("offline"));
  renderGame();
  await screen.findByText("Couldn't load today's daily, so here's Practice instead");
  fireEvent.change(screen.getByPlaceholderText("Name this anime…"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByText("Submit"));
  await screen.findByText("Not quite — 2 guesses left");
  const calls = vi.mocked(fetchDaily).mock.calls.length;
  fireEvent.click(screen.getByText("Daily"));
  await waitFor(() => expect(vi.mocked(fetchDaily).mock.calls.length).toBe(calls + 1));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByText(/^Not quite/).textContent).toContain("2 guesses left");
});

const input = () => screen.getByPlaceholderText<HTMLInputElement>("Name this anime…");
function guess(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.click(screen.getByText("Submit"));
}

test("a correct guess reveals the title, then Continue moves on", async () => {
  vi.mocked(sendGuess).mockResolvedValue({ status: "correct", view: view([1]) });
  renderGame();
  await screen.findByText("Skip +22s");
  guess("anime 0");
  await screen.findByText("+100 points");
  expect(document.querySelector("#revealed-anime-title")?.textContent).toBe("Anime 0");
  fireEvent.click(screen.getByText("Continue"));
  expect(document.querySelector("#anime-video")?.getAttribute("src")).toBe("https://clips.test/1.webm");
  screen.getByText(/Anime 2 of 10/);
});

test("Skip sends a turn without a guess", async () => {
  vi.mocked(sendGuess).mockResolvedValue({ status: "miss", view: view([], 2) });
  renderGame();
  fireEvent.click(await screen.findByText("Skip +22s"));
  await screen.findByText("Skipped — hint unlocked");
  expect(vi.mocked(sendGuess).mock.lastCall?.[0].guess).toBeNull();
  screen.getByText("First hint");
});

// The clip plays 8s, then 30s, then 60s.
test.each([
  ["a Skip", () => fireEvent.click(document.querySelector("#skip-btn")!)],
  ["a wrong guess", () => guess("wrong")],
])("after %s the clip carries on from where the new part starts", async (_name, act) => {
  const seeks: number[] = [];
  vi.spyOn(HTMLMediaElement.prototype, "currentTime", "set").mockImplementation((time) => {
    seeks.push(time);
  });
  vi.mocked(sendGuess)
    .mockResolvedValueOnce({ status: "miss", view: view([], 2) })
    .mockResolvedValueOnce({ status: "miss", view: view([], 1) });
  renderGame();
  await screen.findByText("Skip +22s");
  seeks.length = 0; // every clip is set to start at 0
  act();
  await screen.findByText("Skip +30s");
  await waitFor(() => expect(seeks).toEqual([8]));
  act();
  await screen.findByText("Give up");
  await waitFor(() => expect(seeks).toEqual([8, 30]));
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

test("a failed guess shows a message and can be sent again", async () => {
  vi.mocked(sendGuess).mockRejectedValueOnce(new Error("offline"));
  renderGame();
  await screen.findByText("Skip +22s");
  guess("anime 0");
  await screen.findByText("Couldn't send your guess — try again");
  expect(input().value).toBe("anime 0");
  vi.mocked(sendGuess).mockResolvedValue({ status: "correct", view: view([1]) });
  fireEvent.click(screen.getByText("Submit"));
  await screen.findByText("+100 points");
});

test("Submit and Skip are disabled while a guess is sending", async () => {
  let finish = (_: GuessResult) => {};
  vi.mocked(sendGuess).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  renderGame();
  await screen.findByText("Skip +22s");
  guess("wrong");
  const button = (name: string) => screen.getByText<HTMLButtonElement>(name);
  await waitFor(() => expect(button("Submit").disabled).toBe(true));
  expect(button("Skip +22s").disabled).toBe(true);
  expect(input().readOnly).toBe(true);
  fireEvent.keyDown(input(), { code: "Enter" });
  await waitFor(() => expect(sendGuess).toHaveBeenCalledTimes(1));
  finish({ status: "miss", view: view([], 2) });
  await screen.findByText("Not quite — 2 guesses left");
  expect(button("Submit").disabled).toBe(false);
});

test("a Daily too old to finish reloads into today's", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, [1]);
  vi.setSystemTime(new Date(2027, 11, 25, 9, 0));
  vi.mocked(sendGuess).mockRejectedValue(new ApiError(400));
  guess("wrong");
  await waitFor(() => expect(reloadPage).toHaveBeenCalled());
});

test("the results list all ten anime and the streak", async () => {
  vi.mocked(fetchDaily).mockResolvedValue(view(Array(10).fill(1)));
  renderGame();
  await screen.findByText("Share result");
  for (let i = 0; i < 10; i++) screen.getByText(`Anime ${i}`);
  expect(screen.getByText("Day streak").previousSibling?.textContent).toBe("4");
});

const BEFORE_MIDNIGHT = new Date(2027, 11, 22, 22, 0);
const NEXT_MORNING = new Date(2027, 11, 23, 9, 0);

// Only the clock is faked, so timers and promises still run for real.
async function renderDailyOn(date: Date, attempts: Attempt[]) {
  vi.useFakeTimers({ toFake: ["Date"], now: date });
  vi.mocked(fetchDaily).mockResolvedValue(view(attempts));
  renderGame();
  await waitFor(() => expect(document.querySelector("#score")?.textContent).toBe(String(attempts.length * 100)));
  await act(async () => {}); // let effects run before a test moves the clock
}

test("results left open overnight reload into the new Daily", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, Array(10).fill(1));
  expect(reloadPage).not.toHaveBeenCalled();
  vi.setSystemTime(NEXT_MORNING);
  await waitFor(() => expect(reloadPage).toHaveBeenCalled(), { timeout: 2500 });
});

test("a page left open past midnight keeps playing its Daily", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, [1]);
  vi.setSystemTime(NEXT_MORNING);
  fireEvent.focus(window);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(reloadPage).not.toHaveBeenCalled();
  vi.mocked(sendGuess).mockResolvedValue({ status: "miss", view: view([1], 2) });
  guess("wrong");
  await screen.findByText("Not quite — 2 guesses left");
  expect(vi.mocked(sendGuess).mock.lastCall?.[0]).toEqual({
    dailyNumber: getDailyNumber(BEFORE_MIDNIGHT),
    round: 1,
    remainingGuesses: 3,
    guess: "wrong",
  });
});

test("choosing Daily on a new day reloads into it", async () => {
  await renderDailyOn(BEFORE_MIDNIGHT, [1]);
  fireEvent.click(screen.getByText("Practice"));
  vi.setSystemTime(NEXT_MORNING);
  fireEvent.click(screen.getByText("Daily"));
  expect(reloadPage).toHaveBeenCalled();
});

test("Enter inside another sheet doesn't dismiss the answer behind it", async () => {
  vi.mocked(sendGuess).mockResolvedValue({ status: "correct", view: view([1]) });
  renderGame();
  await screen.findByText("Skip +22s");
  guess("right");
  const answer = document.querySelector("#correct-guess-popup")!;
  await waitFor(() => expect(answer.classList.contains("hidden")).toBe(false));
  fireEvent.keyDown(screen.getByPlaceholderText("Email"), { code: "Enter" });
  expect(answer.classList.contains("hidden")).toBe(false);
  fireEvent.keyDown(document.body, { code: "Enter" });
  await waitFor(() => expect(answer.classList.contains("hidden")).toBe(true));
});

test("an invitation comes first, then How to Play for a new player", async () => {
  accounts.enabled = true;
  localStorage.clear();
  vi.mocked(fetchInvite).mockResolvedValue({ username: "Ben" });
  window.history.replaceState({}, "", "/?invite=code1234");
  renderGame();
  await screen.findByText("invited you to be friends", { exact: false });
  expect(window.location.search).toBe("");
  expect(screen.queryByText("Start Game")).toBeNull();
  fireEvent.click(screen.getByText("Not now"));
  fireEvent.click(screen.getByText("Start Game"));
  await screen.findByText("Skip +22s");
});

test("for a returning player, the Daily starts once the invitation is answered", async () => {
  accounts.enabled = true;
  vi.mocked(fetchInvite).mockResolvedValue({ username: "Ben" });
  window.history.replaceState({}, "", "/?invite=code1234");
  renderGame();
  await screen.findByText("invited you to be friends", { exact: false });
  await waitFor(() => expect(fetchDaily).toHaveBeenCalled());
  expect(screen.queryByText("Skip +22s")).toBeNull(); // nothing plays behind it
  fireEvent.click(screen.getByText("Not now"));
  await screen.findByText("Skip +22s");
});
