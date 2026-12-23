// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchDaily } from "../api/daily";
import type { DailyView } from "../game/dailyView";
import { useDaily } from "./useDaily";
import { useGameState } from "./useGameState";

vi.mock("../api/daily");

const view = (points: number): DailyView => ({
  dailyNumber: 7,
  attempts: [],
  titles: [],
  points,
  finished: false,
  current: { clipUrl: "clip", hints: [], remainingGuesses: 3 },
  streak: { current: 0, longest: 0 },
});

interface Props {
  userId: string | null;
  authLoading: boolean;
}
const token = vi.fn(async (): Promise<string | null> => null);
const onLoadError = vi.fn();

function renderDaily(initialProps: Props) {
  return renderHook(
    ({ userId, authLoading }: Props) => {
      const { state, actions } = useGameState();
      const daily = useDaily({
        state,
        actions,
        auth: { userId, loading: authLoading, getToken: token, ensurePlayer: async () => "guest" },
        autoStart: true,
        onLoadError,
        onSendError: vi.fn(),
      });
      return { state, actions, daily };
    },
    { initialProps }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", async () => Response.json([]));
  // The server knows two players: the Guest has 100 points, the Account 500.
  vi.mocked(fetchDaily).mockImplementation(async (_n, t) => view(t === "account" ? 500 : 100));
  token.mockResolvedValue("guest");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the Daily waits until it is known who is playing", async () => {
  const { result, rerender } = renderDaily({ userId: null, authLoading: true });
  await act(async () => {});
  expect(fetchDaily).not.toHaveBeenCalled();
  token.mockResolvedValue("account");
  rerender({ userId: "me", authLoading: false });
  await waitFor(() => expect(result.current.state.score).toBe(500));
  expect(fetchDaily).toHaveBeenCalledTimes(1);
});

test("signing in shows the Account's Daily", async () => {
  const { result, rerender } = renderDaily({ userId: null, authLoading: false });
  await waitFor(() => expect(result.current.state.score).toBe(100));
  token.mockResolvedValue("account");
  rerender({ userId: "me", authLoading: false });
  await waitFor(() => expect(result.current.state.score).toBe(500));
});

test("signing in during Practice does not interrupt it", async () => {
  const { result, rerender } = renderDaily({ userId: null, authLoading: false });
  await waitFor(() => expect(result.current.state.score).toBe(100));
  act(() => {
    result.current.daily.cancelStart();
    result.current.actions.startGame();
  });
  rerender({ userId: "me", authLoading: false });
  await act(async () => {});
  expect(result.current.state.mode).toBe("practice");
  expect(fetchDaily).toHaveBeenCalledTimes(1);
});

test("a slow answer for the previous player is ignored", async () => {
  let finishGuest = (_: DailyView) => {};
  vi.mocked(fetchDaily).mockReturnValueOnce(new Promise((resolve) => (finishGuest = resolve)));
  const { result, rerender } = renderDaily({ userId: null, authLoading: false });
  await waitFor(() => expect(fetchDaily).toHaveBeenCalledTimes(1));
  token.mockResolvedValue("account");
  rerender({ userId: "me", authLoading: false });
  await waitFor(() => expect(result.current.state.score).toBe(500));
  await act(async () => finishGuest(view(100)));
  expect(result.current.state.score).toBe(500);
});
