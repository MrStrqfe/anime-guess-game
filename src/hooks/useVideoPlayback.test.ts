import { expect, test, vi } from "vitest";
import { playClip } from "./useVideoPlayback";

const clip = (error: unknown) => {
  const calls: string[] = [];
  const video = {
    error,
    load: vi.fn(() => calls.push("load")),
    play: vi.fn(async () => void calls.push("play")),
  };
  return { video: video as unknown as HTMLVideoElement, calls };
};

test("pressing play on a clip that failed loads it again first", () => {
  const { video, calls } = clip({ code: 4 });
  playClip(video);
  expect(calls).toEqual(["load", "play"]);
});

test("pressing play on a working clip just plays it", () => {
  const { video, calls } = clip(null);
  playClip(video);
  expect(calls).toEqual(["play"]);
});
