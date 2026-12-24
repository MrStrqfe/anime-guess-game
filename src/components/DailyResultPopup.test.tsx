// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchDistributions } from "../api/daily";
import type { DailyView } from "../game/dailyView";
import type { Distribution, Distributions } from "../game/distribution";
import DailyResultPopup, { buildShareText } from "./DailyResultPopup";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null, enabled: true, getToken: async () => "guest" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../api/daily");

const VIEW: DailyView = {
  dailyNumber: 7,
  attempts: [1, 1, 2, 3, 0, 1, 1, 1, 1, 1],
  titles: Array.from({ length: 10 }, (_, i) => `Anime ${i}`),
  points: 790,
  finished: true,
  current: null,
  streak: { current: 4, longest: 9 },
};

const today = (changes: Partial<Distribution> = {}): Distribution => ({
  players: 25,
  bars: [0, 1, 2, 3, 4, 5, 4, 3, 2, 1],
  score: 790,
  mine: 7,
  max: 1000,
  beat: 72,
  ...changes,
});
const week = (changes: Partial<Distribution> = {}) =>
  today({ players: 31, bars: [2, 2, 3, 4, 5, 5, 4, 3, 2, 1], score: 2430, mine: 8, max: 3000, beat: 88, ...changes });
const load = vi.mocked(fetchDistributions);
const answer = (charts: Partial<Distributions> = {}) => ({ today: today(), week: week(), ...charts });

const onFriends = vi.fn();
const popup = (visible = true) => <DailyResultPopup visible={visible} view={VIEW} onPractice={() => {}} onFriends={onFriends} />;
const tab = (name: string) => screen.getByRole("tab", { name });
const listIsShown = () => screen.getByText("Anime 0").closest("[inert]") === null;

beforeEach(() => {
  auth.user = null;
  load.mockReset().mockResolvedValue(answer());
});
afterEach(cleanup);

test("opens on the anime list, and each tab shows its own chart", async () => {
  render(popup());
  expect(tab("My anime").getAttribute("aria-selected")).toBe("true");
  expect(listIsShown()).toBe(true);

  fireEvent.click(tab("Today"));
  await screen.findByText("You beat 72% of 25 players");
  expect(listIsShown()).toBe(false);
  const rows = within(screen.getByRole("table")).getAllByRole("row");
  expect(rows).toHaveLength(11);
  expect(rows[8].textContent).toBe("700–799 (you)3");
  expect(rows[10].textContent).toBe("900–1,0001");

  fireEvent.click(tab("This Week"));
  await screen.findByText("2,430 points this week");
  screen.getByText("You beat 88% of 31 players");
  expect(within(screen.getByRole("table")).getAllByRole("row")[9].textContent).toBe("2,400–2,699 (you)2");

  fireEvent.click(tab("My anime"));
  expect(listIsShown()).toBe(true);
  expect(screen.queryByRole("table")).toBeNull();
});

test("arrow keys move between tabs", async () => {
  render(popup());
  fireEvent.keyDown(tab("My anime"), { key: "ArrowRight" });
  expect(document.activeElement).toBe(tab("Today"));
  expect(tab("Today").getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(tab("Today"), { key: "ArrowLeft" });
  fireEvent.keyDown(tab("My anime"), { key: "ArrowLeft" });
  expect(document.activeElement).toBe(tab("This Week"));
  await screen.findByText("2,430 points this week");
});

test("the percentage is under the score", async () => {
  render(popup());
  await screen.findByText("You beat 72% of players today");
});

test("without a percentage it says how many have played", async () => {
  load.mockResolvedValue(answer({ today: today({ players: 19, beat: null }) }));
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByText("19 players so far");
  expect(screen.queryByText(/You beat/)).toBeNull();
});

test("the first to finish sees a message and their own bar", async () => {
  const alone = { players: 1, bars: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0], beat: null };
  load.mockResolvedValue(answer({ today: today(alone) }));
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByText("You're the first to finish. Check back later!");
  screen.getByRole("table");
});

test("pointing at a bar shows its exact numbers", async () => {
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByRole("table");
  fireEvent.click(screen.getByTestId("bar-1"));
  screen.getByText("100–199 points: 1 player");
  fireEvent.pointerEnter(screen.getByTestId("bar-4"));
  screen.getByText("400–499 points: 4 players");
});

test("results still work when the comparison cannot load, and it can be tried again", async () => {
  load.mockRejectedValue(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByText("Couldn't load the comparison.");
  for (const text of ["790", "Day streak", "Share result"]) screen.getByText(text);
  fireEvent.click(tab("My anime"));
  expect(listIsShown()).toBe(true);

  fireEvent.click(tab("Today"));
  await screen.findByText("Couldn't load the comparison.");
  load.mockResolvedValue(answer());
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("You beat 72% of 25 players");
});

test("choosing a chart asks for new numbers and keeps the old ones meanwhile", async () => {
  render(popup());
  await screen.findByText("You beat 72% of players today");
  expect(load).toHaveBeenCalledTimes(1);

  let finish = (_charts: Distributions) => {};
  load.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  fireEvent.click(tab("Today"));
  screen.getByText("You beat 72% of 25 players");
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  await act(async () => finish(answer({ today: today({ players: 40, beat: 60 }) })));
  screen.getByText("You beat 60% of 40 players");
});

test("pressing the open tab again, or coming back to the page, asks for new numbers", async () => {
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByText("You beat 72% of 25 players");
  load.mockResolvedValue(answer({ today: today({ players: 40, beat: 60 }) }));
  fireEvent.click(tab("Today"));
  await screen.findByText("You beat 60% of 40 players");
  load.mockResolvedValue(answer({ today: today({ players: 50, beat: 55 }) }));
  fireEvent(document, new Event("visibilitychange"));
  await screen.findByText("You beat 55% of 50 players");
});

test("a failed update keeps the old chart and offers to try again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(popup());
  await screen.findByText("You beat 72% of players today");
  load.mockRejectedValue(new Error("offline"));
  fireEvent.click(tab("Today"));
  await screen.findByText("Couldn't update.");
  screen.getByText("You beat 72% of 25 players");
  load.mockResolvedValue(answer({ today: today({ players: 40, beat: 60 }) }));
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("You beat 60% of 40 players");
  expect(screen.queryByText("Couldn't update.")).toBeNull();
});

test("a chart can be reached with the Tab key", async () => {
  render(popup());
  fireEvent.click(tab("Today"));
  await screen.findByRole("table");
  expect(screen.getByRole("tabpanel").tabIndex).toBe(0);
});

test("nothing is loaded until the results are showing", async () => {
  const { rerender } = render(popup(false));
  await act(async () => {});
  expect(load).not.toHaveBeenCalled();
  rerender(popup());
  await waitFor(() => expect(load).toHaveBeenCalledWith(7, "guest"));
});

test("signing in replaces the previous player's numbers", async () => {
  const { rerender } = render(popup());
  await screen.findByText("You beat 72% of players today");
  load.mockReturnValue(new Promise(() => {}));
  auth.user = { id: "account" };
  rerender(popup());
  await waitFor(() => expect(screen.queryByText(/You beat/)).toBeNull());
  expect(load).toHaveBeenCalledTimes(2);
});

test("the share text has no percentage", () => {
  expect(buildShareText(VIEW)).toBe(
    `AniBlur Daily #7 · 790/1000\n🟩🟩🟨🟧🟥🟩🟩🟩🟩🟩\n${window.location.origin}/`
  );
});

test("the results lead to Friends", () => {
  render(popup());
  fireEvent.click(screen.getByText("Friends"));
  expect(onFriends).toHaveBeenCalledTimes(1);
});
