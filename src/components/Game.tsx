import { useEffect, useRef, useState } from "react";
import { useDaily } from "../hooks/useDaily";
import { useFriends } from "../hooks/useFriends";
import { useGameState } from "../hooks/useGameState";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { playClip, useVideoPlayback } from "../hooks/useVideoPlayback";
import { useAuth } from "../context/AuthContext";
import { MAX_GUESSES, STAGE_SECONDS, STAGE_POINTS, stageIndex, stageLimit } from "../game/daily";
import type { GameState } from "../game/reducer";
import { takeInvite } from "../lib/invite";
import { readItem, writeItem } from "../lib/storage";
import ModeSwitch from "./ModeSwitch";
import DailyResultPopup from "./DailyResultPopup";
import ClipTimeline from "./ClipTimeline";
import HintList from "./HintList";
import IntroPopup from "./IntroPopup";
import Header from "./Header";
import VideoPlayer from "./VideoPlayer";
import GuessInput from "./GuessInput";
import StatsRow from "./StatsRow";
import ActionButtons from "./ActionButtons";
import MediaControls from "./MediaControls";
import PopupMessage from "./PopupMessage";
import IncorrectGuessPopup from "./IncorrectGuessPopup";
import RoundResultPopup from "./RoundResultPopup";
import ScorePopup from "./ScorePopup";
import UserMenu from "./UserMenu";
import AuthPopup from "./AuthPopup";
import StatsPopup from "./StatsPopup";
import FriendsPopup from "./FriendsPopup";
import InvitePopup from "./InvitePopup";

const EASE = "cubic-bezier(0.25, 0.1, 0.25, 1)";

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Daily mode: the blur eases at each stage (keyed by guesses remaining).
// Practice always uses the full blur.
const DAILY_BLUR: Record<number, { px: number; scale: number }> = {
  3: { px: 10, scale: 1.12 },
  2: { px: 6, scale: 1.08 },
  1: { px: 3, scale: 1.04 },
};

export default function Game() {
  const { state, actions } = useGameState();
  const { user, enabled: accountsEnabled, loading: authLoading, getToken, ensurePlayer } = useAuth();
  const isDaily = state.mode === "daily";

  const videoRef = useRef<HTMLVideoElement>(null);
  const guessInputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  // Toast for anything that couldn't be loaded or sent.
  // Same trigger-counter pattern as the guess-validation toast.
  const [errorToast, setErrorToast] = useState({ trigger: 0, text: "" });
  const [authPopupOpen, setAuthPopupOpen] = useState(false);
  const [statsPopupOpen, setStatsPopupOpen] = useState(false);
  const [friendsPopupOpen, setFriendsPopupOpen] = useState(false);
  const friends = useFriends(friendsPopupOpen);
  // An Invite Link the player opened. Everything else waits until it's
  // answered: How to Play for new players, the Daily for returning ones.
  const [openedInvite, setOpenedInvite] = useState(takeInvite);
  const inviteCode = accountsEnabled ? openedInvite : null;
  // Media pill shows while the pointer is over the video or playback is paused.
  const [controlsHover, setControlsHover] = useState(false);
  // The round-result sheet lags the reducer slightly on correct answers so
  // the card can pulse first (see the effect below).
  const [resultShown, setResultShown] = useState<GameState["roundResult"]>(null);
  // How to Play only auto-opens until the player has started a game once
  // (persisted per browser); afterwards it's reachable via the "?" button.
  const [introOpen, setIntroOpen] = useState(
    () => readItem("intro-seen") !== "true"
  );

  const playback = useVideoPlayback(videoRef);
  const daily = useDaily({
    state,
    actions,
    auth: { userId: user?.id ?? null, loading: authLoading, getToken, ensurePlayer },
    // Returning players skip the intro and go straight into the Daily.
    autoStart: !introOpen && !inviteCode,
    // Practice runs on bundled clips, so it works without the server. If the
    // player is already in a Practice game, leave it running.
    onLoadError: () => {
      showError("Couldn't load today's daily, so here's Practice instead");
      if (isDaily) actions.startGame();
    },
    onSendError: () => showError("Couldn't send your guess — try again"),
  });

  function showError(text: string) {
    setErrorToast((prev) => ({ trigger: prev.trigger + 1, text }));
  }

  // Closes the How to Play popup; on a first visit this also starts the daily.
  function handleIntroClose() {
    writeItem("intro-seen", "true");
    setIntroOpen(false);
    if (state.phase === "intro") daily.start();
  }

  function handleInviteClose() {
    setOpenedInvite(null);
    if (!introOpen && state.phase === "intro") daily.start();
  }

  // Daily <-> Practice. Leaving the Daily is safe: the server saves every
  // guess, and it is loaded again when switching back. A practice game in
  // progress is discarded.
  function handleModeChange(mode: GameState["mode"]) {
    videoRef.current?.pause();
    if (mode === "daily") daily.start();
    else {
      daily.cancelStart();
      actions.startGame();
    }
  }

  // Wrong-but-not-final guess: shake the input (±3px, Apple-subtle) and
  // refocus it for the next attempt.
  useEffect(() => {
    if (state.incorrectToastTrigger === 0) return;
    const input = guessInputRef.current;
    if (!input) return;
    input.focus();
    if (!prefersReducedMotion()) {
      input.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-3px)" },
          { transform: "translateX(3px)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 320, easing: "ease-in-out" }
      );
    }
  }, [state.incorrectToastTrigger]);

  // Daily: when a wrong guess or Skip unlocks the next stage, carry on from
  // where the new part starts. Restart still plays everything unlocked. (Only
  // within the same clip, so resuming a saved stage doesn't autoplay.)
  const lastStageRef = useRef({ url: "", remaining: MAX_GUESSES });
  useEffect(() => {
    const last = lastStageRef.current;
    lastStageRef.current = { url: state.currentClipUrl, remaining: state.remainingGuesses };
    if (!isDaily || state.revealed) return;
    if (last.url !== state.currentClipUrl || state.remainingGuesses >= last.remaining) return;
    const video = videoRef.current;
    if (!video) return;
    playClip(video); // first, because it may load the clip again from 0
    video.currentTime = stageLimit(last.remaining);
  }, [isDaily, state.currentClipUrl, state.remainingGuesses, state.revealed]);

  // Round verdict choreography. A correct answer earns a soft blue pulse on
  // the card first, with the result sheet following ~650ms later; a miss
  // shows the sheet immediately. (`resultShown` is what the sheet renders.)
  useEffect(() => {
    if (!state.roundResult) {
      setResultShown(null);
      return;
    }
    if (state.roundResult.correct && !prefersReducedMotion()) {
      cardRef.current?.animate(
        [
          {
            boxShadow:
              "0 30px 80px rgba(0,0,0,0.55), 0 2px 8px rgba(0,0,0,0.4), 0 0 0 0 rgba(0,113,227,0.45)",
          },
          {
            boxShadow:
              "0 30px 80px rgba(0,0,0,0.55), 0 2px 8px rgba(0,0,0,0.4), 0 0 0 26px rgba(0,113,227,0)",
          },
        ],
        { duration: 750, easing: "ease-out" }
      );
      const timeout = setTimeout(() => setResultShown(state.roundResult), 650);
      return () => clearTimeout(timeout);
    }
    setResultShown(state.roundResult);
  }, [state.roundResult]);

  // Submits the current guess. Empty guesses just show a validation nudge;
  // real ones pause the video and go to be judged: by the server in the Daily,
  // here in Practice.
  const canSubmit = state.submitVisible && !state.sending;
  function handleSubmit() {
    if (!canSubmit) return;
    const guess = state.guessValue.trim();
    if (guess === "") {
      actions.showValidationMessage();
      return;
    }
    videoRef.current?.pause();
    if (isDaily) daily.guess(guess);
    else actions.submitGuess(guess);
  }

  // Daily: spend a turn without guessing to unlock the next stage, or give
  // up on the last one.
  function handleSkip() {
    if (!canSubmit) return;
    videoRef.current?.pause();
    daily.guess(null);
  }

  // Dismisses the round-result sheet and moves on. Between rounds the card
  // content fades down and out (280ms), the clip swaps, and the new round
  // fades back up (500ms) — skipped for reduced motion and at game end.
  function handleContinue() {
    const card = cardRef.current;
    const lastRound = state.questionsAnswered >= state.totalQuestions;
    if (!card || lastRound || prefersReducedMotion()) {
      actions.continueAfterReveal();
      return;
    }
    const out = card.animate(
      [
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(10px)" },
      ],
      { duration: 280, easing: EASE, fill: "forwards" }
    );
    out.onfinish = () => {
      actions.continueAfterReveal();
      out.cancel();
      card.animate(
        [
          { opacity: 0, transform: "translateY(-10px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 500, easing: EASE }
      );
    };
  }

  // Switches between local and online clips, showing a loading state on the
  // segmented control while the online library is being fetched. Going local
  // also clears an active year filter (the reducer resets it), so the
  // dropdown re-renders to "All years". Failures leave the current game
  // running and just show a toast.
  async function handleToggleSource() {
    setSourceLoading(true);
    const ok = await actions.toggleClipSource();
    setSourceLoading(false);
    if (!ok) showError("Couldn't load the Library — try again later");
  }

  // Restricts the game to a single year (online-only) or back to all years.
  // Failures behave as above.
  async function handleSelectYear(year: number | null) {
    setSourceLoading(true);
    const result = await actions.selectYear(year);
    setSourceLoading(false);
    if (!result.ok) {
      showError(
        result.reason === "empty"
          ? `No clips found for ${year}`
          : "Couldn't load clips — check your connection"
      );
    }
  }

  useKeyboardShortcuts({
    playback,
    onSubmit: handleSubmit,
    canSubmit,
  });

  // While the round-result sheet is open, Enter dismisses it (matches its
  // Continue button, including the round transition).
  useEffect(() => {
    if (!resultShown) return;
    function handleKeyDown(e: KeyboardEvent) {
      // Not while using another sheet on top, such as the sign-in form.
      if (e.target instanceof Element && e.target.closest(".popup")) return;
      if (e.code === "Enter") handleContinue();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  // Daily stage UI: clip limit, Skip label and hints for the anime in play.
  const stage = stageIndex(state.remainingGuesses);
  const dailyLive = isDaily && state.phase !== "intro";
  const clipLimit = state.revealed ? STAGE_SECONDS[STAGE_SECONDS.length - 1] : stageLimit(state.remainingGuesses);
  const skipLabel =
    stage < STAGE_SECONDS.length - 1
      ? `Skip +${STAGE_SECONDS[stage + 1] - STAGE_SECONDS[stage]}s`
      : "Give up";
  const lastAttempt = state.roundAttempts[state.roundAttempts.length - 1];

  return (
    <>
      {introOpen && !inviteCode && (
        <IntroPopup onStart={handleIntroClose} resume={state.phase !== "intro"} />
      )}

      {/* Reopens How to Play; mirrors the account button in the opposite corner */}
      <button
        className="corner-btn fixed top-4 left-4 z-[1100] text-[15px] font-medium"
        onClick={() => setIntroOpen(true)}
        aria-label="How to play"
        title="How to play"
      >
        ?
      </button>

      <UserMenu
        onOpenAuth={() => setAuthPopupOpen(true)}
        onOpenStats={() => setStatsPopupOpen(true)}
        onOpenFriends={() => setFriendsPopupOpen(true)}
        friendRequests={friends.view?.incoming.length ?? 0}
      />

      <Header />

      <ModeSwitch mode={state.mode} onChange={handleModeChange} />

      <div
        className={`game-card w-fit max-phone:w-full ${dailyLive ? "daily-stage" : ""}`}
        ref={cardRef}
      >
        <VideoPlayer
          ref={videoRef}
          src={state.currentClipUrl}
          revealed={state.revealed}
          blur={isDaily ? DAILY_BLUR[state.remainingGuesses] : undefined}
          maxTime={isDaily && !state.revealed ? stageLimit(state.remainingGuesses) : undefined}
          onHoverChange={setControlsHover}
        >
          <MediaControls
            visible={controlsHover || playback.paused}
            paused={playback.paused}
            muted={playback.muted}
            volume={playback.volume}
            onPlayPause={playback.togglePlay}
            onRestart={playback.restart}
            onToggleMute={playback.toggleMute}
            onVolumeChange={playback.changeVolume}
          />
        </VideoPlayer>

        {/* While the reveal sheet is up, warm the next round's clip so it
            starts instantly, instead of preloading the whole library up
            front. `preload` must match VideoPlayer's: then the browser reuses
            what it has, instead of asking AnimeThemes for it twice. */}
        {state.revealed && state.upcomingClipUrl && (
          <video src={state.upcomingClipUrl} preload="auto" muted hidden aria-hidden="true" />
        )}

        {dailyLive && (
          <>
            <ClipTimeline
              videoRef={videoRef}
              limit={clipLimit}
              skipLabel={skipLabel}
              onSkip={handleSkip}
              disabled={!canSubmit}
            />
            <HintList
              hints={state.hints}
              unlockAt={STAGE_SECONDS.slice(1).map((s) => (s >= 60 ? `${s / 60}:00` : `${s}s`))}
            />
          </>
        )}

        <GuessInput
          inputRef={guessInputRef}
          localSearch={isDaily ? daily.search : undefined}
          value={state.guessValue}
          onChange={actions.setGuessValue}
          onSubmitEnter={handleSubmit}
          submitVisible={state.submitVisible}
          busy={state.sending}
          onSubmit={handleSubmit}
        />

        <div className="flex justify-between items-center gap-3.5 mt-4 flex-wrap max-tab:justify-center max-phone:flex-col max-phone:gap-2.5">
          <StatsRow
            score={state.score}
            remainingGuesses={state.remainingGuesses}
            maxGuesses={MAX_GUESSES}
            round={state.questionsAnswered + 1}
            totalRounds={state.totalQuestions}
            label={isDaily ? `Daily #${daily.dailyNumber}` : undefined}
          />
          {/* Clip source and year only apply to Practice. */}
          {!isDaily && (
            <ActionButtons
              usingOnlineClips={state.usingOnlineClips}
              sourceLoading={sourceLoading}
              onToggleSource={handleToggleSource}
              selectedYear={state.selectedYear}
              onSelectYear={handleSelectYear}
            />
          )}
        </div>
      </div>

      {/* Desktop-only cheat sheet for the global shortcuts wired up above.
          Hidden on small/short screens by globals.css. */}
      <div className="kbd-hints" aria-hidden="true">
        <span><kbd>Space</kbd> Play</span>
        <span><kbd>R</kbd> Restart</span>
        <span><kbd>M</kbd> Mute</span>
        <span><kbd>← →</kbd> Volume</span>
      </div>

      <div className="input-wrapper">
        <PopupMessage
          trigger={state.validationTrigger}
          message="Please enter your guess before submitting"
          tone="info"
        />
        <PopupMessage id="source-error-message" trigger={errorToast.trigger} message={errorToast.text} />
      </div>

      <RoundResultPopup
        result={resultShown}
        revealedTitle={state.currentAcceptedAnswers[0]}
        round={state.questionsAnswered}
        totalRounds={state.totalQuestions}
        score={state.score}
        points={isDaily && lastAttempt !== undefined ? STAGE_POINTS[lastAttempt] : undefined}
        onContinue={handleContinue}
      />

      <IncorrectGuessPopup
        trigger={state.incorrectToastTrigger}
        hide={Boolean(state.roundResult)}
        remainingGuesses={state.remainingGuesses}
        skipped={isDaily && state.lastMissSkipped}
      />

      <DailyResultPopup
        visible={isDaily && state.phase === "gameOver"}
        view={state.dailyView}
        onPractice={() => handleModeChange("practice")}
        onFriends={() => (user ? setFriendsPopupOpen(true) : setAuthPopupOpen(true))}
      />

      <ScorePopup
        visible={!isDaily && state.phase === "gameOver"}
        score={state.score}
        // A year with fewer than 10 clips ends the game early; show the real
        // number of rounds played (|| guards the 0/0 NaN-accuracy case).
        totalQuestions={state.questionsAnswered || state.totalQuestions}
        onPlayAgain={actions.playAgain}
      />

      {inviteCode && (
        <InvitePopup
          code={inviteCode}
          friends={friends}
          onSignIn={() => setAuthPopupOpen(true)}
          onClose={handleInviteClose}
          onOpenFriends={() => {
            handleInviteClose();
            setFriendsPopupOpen(true);
          }}
        />
      )}
      <AuthPopup visible={authPopupOpen} onClose={() => setAuthPopupOpen(false)} />
      <StatsPopup visible={statsPopupOpen} onClose={() => setStatsPopupOpen(false)} />
      <FriendsPopup
        visible={friendsPopupOpen && user !== null}
        onClose={() => setFriendsPopupOpen(false)}
        friends={friends}
      />
    </>
  );
}
