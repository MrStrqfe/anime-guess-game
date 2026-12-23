// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import VideoPlayer from "./VideoPlayer";

const load = vi.fn();
const play = vi.fn(async () => {});

beforeEach(() => {
  vi.useFakeTimers();
  load.mockClear();
  play.mockClear();
  // jsdom has no media support.
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(load);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const video = () => document.querySelector("video")!;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
function failUntilItGivesUp() {
  fireEvent.error(video());
  for (const delay of [1000, 6000, 12_000]) {
    wait(delay);
    fireEvent.error(video());
  }
}
const MESSAGE = "Couldn't load this clip";

test("a clip that fails is retried after 1, 6 and 12 seconds", () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  [1000, 6000, 12_000].forEach((delay, i) => {
    fireEvent.error(video());
    screen.getByText("Loading opening…");
    wait(delay - 1);
    expect(load).toHaveBeenCalledTimes(i);
    wait(1);
    expect(load).toHaveBeenCalledTimes(i + 1);
  });
  fireEvent.canPlay(video());
  expect(screen.queryByText("Loading opening…")).toBeNull();
  expect(screen.queryByText(MESSAGE)).toBeNull();
});

test('after three retries the player sees "Couldn\'t load this clip" and a Try again button', () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  failUntilItGivesUp();
  screen.getByText(MESSAGE);
  wait(60_000);
  expect(load).toHaveBeenCalledTimes(3);

  fireEvent.click(screen.getByText("Try again"));
  expect(load).toHaveBeenCalledTimes(4);
  expect(screen.queryByText(MESSAGE)).toBeNull();
  failUntilItGivesUp(); // Try again brings back the automatic retries
  expect(load).toHaveBeenCalledTimes(7);
  screen.getByText(MESSAGE);
});

test("a new clip starts with fresh retries", () => {
  const { rerender } = render(<VideoPlayer src="a.webm" revealed={false} />);
  failUntilItGivesUp();
  rerender(<VideoPlayer src="b.webm" revealed={false} />);
  expect(screen.queryByText(MESSAGE)).toBeNull();
  load.mockClear();
  fireEvent.error(video());
  wait(1000);
  expect(load).toHaveBeenCalledTimes(1);
});

test("moving on cancels a retry that was waiting", () => {
  const { rerender } = render(<VideoPlayer src="a.webm" revealed={false} />);
  fireEvent.error(video());
  rerender(<VideoPlayer src="b.webm" revealed={false} />);
  wait(60_000);
  expect(load).not.toHaveBeenCalled();
});

const setError = (error: unknown) =>
  Object.defineProperty(video(), "error", { value: error, configurable: true });

test("a clip that was playing carries on after a retry", () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  fireEvent.play(video());
  setError({ code: 2 });
  fireEvent.error(video());
  fireEvent.pause(video()); // Chrome pauses a clip that breaks
  wait(1000);
  expect(play).toHaveBeenCalledTimes(1);
});

test("a clip the player had paused stays paused after a retry", () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  fireEvent.play(video());
  fireEvent.pause(video());
  fireEvent.error(video());
  wait(1000);
  expect(load).toHaveBeenCalledTimes(1);
  expect(play).not.toHaveBeenCalled();
});

test("reloading by pressing play replaces the retry that was waiting", () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  fireEvent.error(video());
  fireEvent.loadStart(video());
  wait(60_000);
  expect(load).not.toHaveBeenCalled();
});

test("a clip that loads after all no longer shows the message", () => {
  render(<VideoPlayer src="a.webm" revealed={false} />);
  failUntilItGivesUp();
  fireEvent.loadStart(video()); // the player pressed Space or Skip
  expect(screen.queryByText(MESSAGE)).toBeNull();
});

// A browser keeps a position set on a clip that hasn't loaded, and would use
// it for the next one.
test("a new clip starts at 0 even if the last one never loaded", () => {
  const seek = vi.spyOn(HTMLMediaElement.prototype, "currentTime", "set");
  const { rerender } = render(<VideoPlayer src="a.webm" revealed={false} />);
  video().currentTime = 30; // skipped twice
  rerender(<VideoPlayer src="b.webm" revealed={false} />);
  expect(seek).toHaveBeenLastCalledWith(0);
});
