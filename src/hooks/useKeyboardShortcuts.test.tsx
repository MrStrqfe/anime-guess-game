// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

const playback = {
  paused: true,
  muted: false,
  volume: 0.5,
  togglePlay: vi.fn(),
  restart: vi.fn(),
  toggleMute: vi.fn(),
  changeVolume: vi.fn(),
};
const onSubmit = vi.fn();

function Page() {
  useKeyboardShortcuts({ playback, onSubmit, canSubmit: true });
  return (
    <>
      <input aria-label="guess" />
      <input aria-label="volume" type="range" />
      <button>Skip</button>
      <div className="popup">
        <input aria-label="email" type="email" />
        <button>Sign In</button>
      </div>
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  render(<Page />);
});
afterEach(cleanup);

const CODES = ["Space", "KeyM", "KeyR", "ArrowLeft", "ArrowRight", "Enter"];
const calls = () =>
  [playback.togglePlay, playback.restart, playback.toggleMute, playback.changeVolume, onSubmit].reduce(
    (total, mock) => total + mock.mock.calls.length,
    0
  );

test("each shortcut works from the page itself", () => {
  for (const code of CODES) fireEvent.keyDown(document.body, { code });
  expect(calls()).toBe(6);
});

test.each(["guess", "email"])("typing in the %s box is left alone", (label) => {
  for (const code of CODES) {
    // fireEvent returns false when the key was blocked.
    expect(fireEvent.keyDown(screen.getByLabelText(label), { code }), code).toBe(true);
  }
  expect(calls()).toBe(0);
});

test("shortcuts still work after using the volume slider", () => {
  fireEvent.keyDown(screen.getByLabelText("volume"), { code: "Space" });
  expect(playback.togglePlay).toHaveBeenCalledTimes(1);
});

test("Enter on a button only presses that button", () => {
  fireEvent.keyDown(screen.getByText("Skip"), { code: "Enter" });
  expect(onSubmit).not.toHaveBeenCalled();
});

test("Space presses a focused button inside a sheet", () => {
  expect(fireEvent.keyDown(screen.getByText("Sign In"), { code: "Space" })).toBe(true);
  expect(playback.togglePlay).not.toHaveBeenCalled();
});

test("browser shortcuts such as Cmd+R are left alone", () => {
  expect(fireEvent.keyDown(document.body, { code: "KeyR", metaKey: true })).toBe(true);
  expect(fireEvent.keyDown(document.body, { code: "KeyR", ctrlKey: true })).toBe(true);
  expect(calls()).toBe(0);
});
