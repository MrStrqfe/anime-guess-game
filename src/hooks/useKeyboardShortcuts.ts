import { useEffect } from "react";
import type { useVideoPlayback } from "./useVideoPlayback";

const VOLUME_STEP = 0.1;

interface ShortcutOptions {
  playback: ReturnType<typeof useVideoPlayback>;
  onSubmit(): void;
  canSubmit: boolean;
}

// Whether a key press belongs to whatever has focus: typing in a text box, or
// anything inside an open sheet. The volume slider is fine to share.
function isForFocusedElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('input:not([type="range"]), textarea, select, .popup') !== null;
}

// Page-wide shortcuts: Space, arrows, M and R, plus Enter to submit.
export function useKeyboardShortcuts({ playback, onSubmit, canSubmit }: ShortcutOptions) {
  // No dependency list: re-subscribing each render keeps the handlers current.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return; // Cmd+R and friends
      if (isForFocusedElement(e.target)) return;

      switch (e.code) {
        case "Space":
          e.preventDefault();
          playback.togglePlay();
          break;
        case "Enter":
          // On a button, Enter already presses that button.
          if (canSubmit && !(e.target instanceof HTMLButtonElement)) onSubmit();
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
