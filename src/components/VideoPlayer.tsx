import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";

// The clip being guessed. Stays blurred and zoomed until the round is over
// (correct guess or out of guesses); `revealed` transitions both off over
// 0.9s. `blur` sets how strong the effect is (daily mode eases it after each
// miss), defaulting to the full-strength practice look. A drifting shimmer overlay marks the "mystery" state, and a
// spinner covers the frame while a new clip is buffering.
//
// The ref exposes the raw <video> element so Game can control playback
// (play/pause/volume) directly. `children` renders inside the wrapper —
// Game uses it to overlay the media-controls pill; `onHoverChange` reports
// pointer hover so Game can decide when that pill is visible.
//
// `maxTime` (daily mode) caps playback: at that many seconds the clip pauses
// and rewinds to the start, so Play replays only the unlocked part.
//
// AnimeThemes allows each player about 5 clip requests at once, then one every
// 5 seconds or so, and refuses the rest. A clip takes 2 or 3, so one that fails
// is loaded again after each of RETRY_DELAYS (long enough to earn a few more)
// before asking the player.
const FULL_BLUR = { px: 10, scale: 1.12 };
const RETRY_DELAYS = [1000, 6000, 12_000];

interface VideoPlayerProps {
  src: string;
  revealed: boolean;
  blur?: { px: number; scale: number };
  maxTime?: number;
  onHoverChange?(hovering: boolean): void;
  children?: ReactNode;
}

const VideoPlayer = forwardRef<HTMLVideoElement, VideoPlayerProps>(function VideoPlayer(
  { src, revealed, blur = FULL_BLUR, maxTime, onHoverChange, children },
  ref
) {
  const innerRef = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => innerRef.current!);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const retriesRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Every clip starts with a clean slate, and at 0: a position set on a clip
  // that never loaded would otherwise be used for this one.
  useEffect(() => {
    if (innerRef.current) innerRef.current.currentTime = 0;
    retriesRef.current = 0;
    wantsPlayRef.current = false;
    setFailed(false);
    return () => clearTimeout(retryTimerRef.current);
  }, [src]);

  // Whether the player wants the clip playing. A clip that breaks also pauses,
  // and so does load(), but neither was the player's choice.
  const wantsPlayRef = useRef(false);
  function reload() {
    const video = innerRef.current;
    if (!video) return;
    const wantsPlay = wantsPlayRef.current;
    video.load();
    if (wantsPlay) video.play().catch(() => {});
  }

  function handleError() {
    const delay = RETRY_DELAYS[retriesRef.current];
    clearTimeout(retryTimerRef.current);
    if (delay === undefined) {
      setLoading(false);
      setFailed(true);
      return;
    }
    retriesRef.current++;
    setLoading(true);
    retryTimerRef.current = setTimeout(reload, delay);
  }

  function handleTryAgain() {
    retriesRef.current = 0;
    setFailed(false);
    setLoading(true);
    reload();
  }

  // Read through a ref so the playback loop below always sees the latest
  // limit without restarting.
  const maxTimeRef = useRef(maxTime);
  maxTimeRef.current = maxTime;

  // While playing, check the position every animation frame (timeupdate only
  // fires about every 250ms, which would overshoot the limit audibly).
  useEffect(() => {
    const video = innerRef.current;
    if (!video) return;
    let frame = 0;

    const tick = () => {
      const limit = maxTimeRef.current;
      if (limit != null && video.currentTime >= limit) {
        video.pause();
        video.currentTime = 0;
        return;
      }
      if (!video.paused) frame = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const stop = () => cancelAnimationFrame(frame);

    video.addEventListener("play", start);
    video.addEventListener("pause", stop);
    return () => {
      stop();
      video.removeEventListener("play", start);
      video.removeEventListener("pause", stop);
    };
  }, []);

  return (
    <div
      className="video-wrapper"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
    >
      <video
        id="anime-video"
        ref={innerRef}
        src={src || undefined}
        // "auto" rather than "metadata": the browser then keeps one download
        // going instead of stopping and asking again, which takes about half
        // the requests (see RETRY_DELAYS). It still only buffers a little ahead.
        preload="auto"
        onLoadStart={() => {
          clearTimeout(retryTimerRef.current);
          setFailed(false);
          setLoading(Boolean(src));
        }}
        onPlay={() => {
          wantsPlayRef.current = true;
        }}
        onPause={() => {
          if (!innerRef.current?.error) wantsPlayRef.current = false;
        }}
        onLoadedMetadata={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onError={handleError}
        style={{
          filter: revealed ? "none" : `blur(${blur.px}px) saturate(1.25)`,
          transform: revealed ? "scale(1)" : `scale(${blur.scale})`,
        }}
      ></video>
      {!revealed && !loading && !failed && <div className="video-shimmer"></div>}
      {loading && (
        <div className="video-loading">
          <div className="spinner"></div>
          <div className="text-[13px] text-dim tracking-[-0.01em]">Loading opening…</div>
        </div>
      )}
      {failed ? (
        <div className="video-loading" role="alert">
          <div className="text-[14px] text-body-soft tracking-[-0.01em]">Couldn't load this clip</div>
          <button type="button" className="cta-btn" onClick={handleTryAgain}>
            Try again
          </button>
        </div>
      ) : (
        children
      )}
    </div>
  );
});

export default VideoPlayer;
