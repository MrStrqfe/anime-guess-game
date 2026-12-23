import { useEffect, type RefObject } from "react";
import type { useVideoPlayback } from "./useVideoPlayback";

const VOLUME_STEP = 0.1;

interface ShortcutOptions {
  inputRef: RefObject<HTMLInputElement | null>;
  playback: ReturnType<typeof useVideoPlayback>;
  onSubmit(): void;
  canSubmit: boolean;
}

// Page-wide shortcuts: Space, arrows, M and R, plus Enter to submit. They're
// off while the player is typing a guess.
export function useKeyboardShortcuts({ inputRef, playback, onSubmit, canSubmit }: ShortcutOptions) {
  // No dependency list: re-subscribing each render keeps the handlers current.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (document.activeElement === inputRef.current) return;

      switch (e.code) {
        case "Space":
          e.preventDefault();
          playback.togglePlay();
          break;
        case "Enter":
          if (canSubmit) onSubmit();
          break;
        case "ArrowRight":
          e.preventDefault();
          playback.changeVolume(playback.volume + VOLUME_STEP);
          break;
        case "ArrowLeft":
          e.preventDefault();
          playback.changeVolume(playback.volume - VOLUME_STEP);
          break;
        case "KeyM":
          e.preventDefault();
          playback.toggleMute();
          break;
        case "KeyR":
          e.preventDefault();
          playback.restart();
          break;
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });
}
