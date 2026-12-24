import { useEffect, useState, type ReactNode } from "react";
import { acceptInvite, chooseUsername, fetchInvite } from "../api/friends";
import { ApiError } from "../api/request";
import { useAuth } from "../context/AuthContext";
import type { Friends } from "../hooks/useFriends";
import { forgetInvite } from "../lib/invite";
import UsernameForm from "./UsernameForm";

type Step = "loading" | "failed" | "ready" | "username" | "friends" | "requested" | "self" | "expired";

const hasStatus = (error: unknown, status: number) =>
  error instanceof ApiError && error.status === status;

interface InvitePopupProps {
  code: string;
  friends: Friends;
  onSignIn(): void;
  onClose(): void;
  onOpenFriends(): void;
}

// Shown after opening someone's Invite Link. Pressing Add friend makes the two
// Friends; a player without an Account or a Username gets those first.
export default function InvitePopup({ code, friends, onSignIn, onClose, onOpenFriends }: InvitePopupProps) {
  const { user, loading } = useAuth();
  const [step, setStep] = useState<Step>("loading");
  const [inviter, setInviter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Answered, or no longer possible: don't show it on the next visit.
  function finish(result: "friends" | "requested" | "self" | "expired") {
    forgetInvite();
    setStep(result);
  }

  useEffect(() => {
    if (step !== "loading") return;
    let cancelled = false;
    fetchInvite(code)
      .then(({ username }) => {
        if (cancelled) return;
        setInviter(username);
        setStep("ready");
      })
      .catch((reason) => {
        if (cancelled) return;
        if (hasStatus(reason, 404)) return finish("expired");
        console.error("Failed to load the invitation:", reason);
        setStep("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [code, step]);

  async function accept() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await friends.act(async (token) => {
        const { result } = await acceptInvite(code, token);
        finish(result);
      });
    } catch (reason) {
      if (hasStatus(reason, 404)) finish("expired");
      else if (hasStatus(reason, 409)) setStep("username");
      else {
        console.error("Couldn't accept the invitation:", reason);
        setError("That didn't work. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveUsername(username: string) {
    await friends.act((token) => chooseUsername(username, token));
    setStep("ready");
    await accept();
  }

  function decline() {
    forgetInvite();
    onClose();
  }

  const notNow = (
    <button type="button" className="text-btn" onClick={decline}>
      Not now
    </button>
  );
  const done = (
    <button type="button" className="cta-btn" onClick={onClose}>
      Continue
    </button>
  );

  return (
    <div className="popup z-[1050]">
      <div className="sheet invite-popup w-[min(400px,100%)]">
        {step === "loading" && (
          <Message text="Loading invitation…">{notNow}</Message>
        )}
        {step === "failed" && (
          <Message text="Couldn't load this invitation.">
            <button type="button" className="cta-btn" onClick={() => setStep("loading")}>
              Try again
            </button>
            {notNow}
          </Message>
        )}
        {step === "ready" && (
          <Message
            title={
              <>
                <span className="text-link">{inviter}</span> invited you to be friends
              </>
            }
            text="Compare your Daily scores every day."
            error={error}
          >
            <button
              type="button"
              className="cta-btn"
              disabled={busy || loading}
              onClick={user ? accept : onSignIn}
            >
              {user || loading ? "Add friend" : "Sign in to add friend"}
            </button>
            {notNow}
          </Message>
        )}
        {step === "username" && (
          <>
            <h2 className={`${titleClasses} mb-4`}>Choose a username</h2>
            <UsernameForm onSave={saveUsername} onCancel={() => setStep("ready")} />
          </>
        )}
        {step === "friends" && (
          <Message title={`You're now friends with ${inviter}`} text="See how your Daily scores compare.">
            <button type="button" className="cta-btn" onClick={onOpenFriends}>
              See leaderboard
            </button>
            <button type="button" className="text-btn" onClick={onClose}>
              Continue
            </button>
          </Message>
        )}
        {step === "requested" && (
          <Message title="Request sent" text={`You'll be friends once ${inviter} accepts.`}>
            {done}
          </Message>
        )}
        {step === "self" && (
          <Message title="This is your own invite link" text="Send it to a friend, and they can add you.">
            {done}
          </Message>
        )}
        {step === "expired" && (
          <Message title="This invite link no longer works" text="Ask your friend for a new one.">
            {done}
          </Message>
        )}
      </div>
    </div>
  );
}

const titleClasses =
  "m-0 text-[22px] font-semibold leading-[1.25] tracking-[-0.025em] text-light [overflow-wrap:anywhere]";

interface MessageProps {
  title?: ReactNode;
  text: string;
  error?: string;
  children: ReactNode; // the buttons
}

function Message({ title, text, error, children }: MessageProps) {
  return (
    <>
      <div role="status">
        {title && <h2 className={titleClasses}>{title}</h2>}
        <p className="mt-2 mb-0 text-[14px] text-dim tracking-[-0.01em]">{text}</p>
      </div>
      {error && (
        <p className="mt-3 mb-0 text-[13px] text-danger tracking-[-0.01em]" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-col items-center gap-4">{children}</div>
    </>
  );
}
