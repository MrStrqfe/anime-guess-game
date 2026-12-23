import { useEffect, useRef, useState, type RefObject } from "react";
import { readItem, writeItem } from "../lib/storage";

// Browsers ignore play() on a clip that failed to load, so load it again first.
export function playClip(video: HTMLVideoElement): void {
  if (video.error) video.load();
  video.play().catch(() => {});
}

// Play/pause/volume state and controls for the clip. The controls act on the
// <video> element directly; its events then update the state here, so the UI
// always matches what the element is really doing.
export function useVideoPlayback(videoRef: RefObject<HTMLVideoElement | null>) {
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const lastVolumeRef = useRef(1);

  // Volume and mute are saved, so they survive refreshes (per browser).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => setPaused(false);
    const handlePause = () => setPaused(true);
    const handleVolumeChange = () => {
      setMuted(video.muted);
      setVolume(video.volume);
      writeItem("player-volume", String(video.volume));
      writeItem("player-muted", String(video.muted));
    };

    // Restore last session's audio settings; fall back to full volume.
    const savedVolume = parseFloat(readItem("player-volume") ?? "");
    video.volume = Number.isFinite(savedVolume) ? Math.min(Math.max(savedVolume, 0), 1) : 1;
    video.muted = readItem("player-muted") === "true";
    if (video.volume > 0) lastVolumeRef.current = video.volume;
    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("volumechange", handleVolumeChange);
    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("volumechange", handleVolumeChange);
    };
  }, [videoRef]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) playClip(video);
    else video.pause();
  }

  // Restarts the clip from the beginning and resumes playback if it was paused.
  function restart() {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    if (video.paused) playClip(video);
  }

  // Mutes/unmutes, remembering the volume from before muting so unmuting
  // restores it instead of jumping back to full volume.
  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    if (nextMuted) lastVolumeRef.current = video.volume;
    else video.volume = lastVolumeRef.current;
  }

  // Sets the volume (0 to 1); any manual change also unmutes.
  function changeVolume(value: number) {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.min(Math.max(value, 0), 1);
    video.muted = false;
  }

  return { paused, muted, volume, togglePlay, restart, toggleMute, changeVolume };
}
