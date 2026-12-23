import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, claimGuest, fetchDaily, fetchDistributions, sendGuess } from "./daily";

const fetchMock = vi.fn<typeof fetch>();
const guess = { dailyNumber: 7, round: 0, remainingGuesses: 3, guess: "monster" };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("loading the Daily survives a short outage", async () => {
  fetchMock
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ dailyNumber: 7 }));
  const loading = fetchDaily(7, "token");
  await vi.runAllTimersAsync();
  expect(await loading).toEqual({ dailyNumber: 7 });
  expect(fetchMock.mock.lastCall?.[0]).toBe("/api/daily?number=7");
  expect(fetchMock.mock.lastCall?.[1]?.headers).toMatchObject({ Authorization: "Bearer token" });
});

test("loading gives up after three tries, or at once if refused", async () => {
  fetchMock.mockImplementation(async () => new Response("", { status: 503 }));
  const outage = expect(fetchDaily(7, null)).rejects.toEqual(new ApiError(503));
  await vi.runAllTimersAsync();
  await outage;
  expect(fetchMock).toHaveBeenCalledTimes(3);

  fetchMock.mockClear().mockImplementation(async () => new Response("", { status: 400 }));
  await expect(fetchDaily(7, null)).rejects.toEqual(new ApiError(400));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("a guess is sent once and never repeated automatically", async () => {
  fetchMock.mockImplementation(async () => new Response("", { status: 503 }));
  await expect(sendGuess(guess, "token")).rejects.toEqual(new ApiError(503));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toEqual(guess);
});

test("moving a Guest's games survives a short outage", async () => {
  fetchMock
    .mockResolvedValueOnce(new Response("", { status: 500 }))
    .mockResolvedValueOnce(Response.json({}));
  const claiming = claimGuest("guest", "account");
  await vi.runAllTimersAsync();
  await claiming;
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("loading the Distribution survives a short outage", async () => {
  fetchMock
    .mockResolvedValueOnce(new Response("", { status: 500 }))
    .mockResolvedValueOnce(Response.json({ today: {}, week: {} }));
  const loading = fetchDistributions(7, "guest");
  await vi.runAllTimersAsync();
  await expect(loading).resolves.toEqual({ today: {}, week: {} });
  expect(fetchMock.mock.calls[1][0]).toBe("/api/distribution?number=7");
});
