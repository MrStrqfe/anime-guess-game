import { useEffect, useState } from "react";
import { changeFriendship, chooseUsername, renewInvite } from "../api/friends";
import { ApiError } from "../api/request";
import type { Friends } from "../hooks/useFriends";
import AddFriends from "./AddFriends";
import FriendsLeaderboard from "./FriendsLeaderboard";
import Icon, { PATHS } from "./icons";
import TabBar from "./TabBar";
import UsernameForm from "./UsernameForm";

type Tab = "leaderboard" | "friends";

function errorText(error: unknown): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 429) return "You have too many requests waiting. Cancel one first.";
  if (status === 404) return "That player can't be found anymore.";
  return "That didn't work. Please try again.";
}

interface FriendsPopupProps {
  visible: boolean;
  onClose(): void;
  friends: Friends;
}

// The Friends screen, for players with an Account: choose a Username first,
// then the Friends Leaderboard and managing Friends.
export default function FriendsPopup({ visible, onClose, friends }: FriendsPopupProps) {
  const { view, failed, reload, act } = friends;
  const [tab, setTab] = useState<Tab>("leaderboard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) setError("");
  }, [visible]);

  async function send(change: (token: string) => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await act(change);
    } catch (reason) {
      console.error("Couldn't change Friends:", reason);
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  const saveUsername = (username: string) => act((token) => chooseUsername(username, token));
  const waiting = view?.incoming.length ?? 0;
  const tabs: { id: Tab; label: string }[] = [
    { id: "leaderboard", label: "Leaderboard" },
    { id: "friends", label: waiting ? `Friends (${waiting} new)` : "Friends" },
  ];

  return (
    <div className={`popup ${visible ? "" : "hidden"} z-[1050]`}>
      <div className="sheet friends-popup w-[min(440px,100%)] px-6 pb-6">
        <button className="sheet-close" onClick={onClose} aria-label="Close">
          <Icon path={PATHS.cross} size={12} />
        </button>
        <h2 className="m-0 mb-4 text-[24px] font-semibold tracking-[-0.025em] text-light">
          {view && !view.username ? "Choose a username" : "Friends"}
        </h2>

        {!view && (
          <div className="my-6 text-[14px] text-dim tracking-[-0.01em]" role="status">
            {failed ? "Couldn't load your friends." : "Loading…"}
            {failed && (
              <button type="button" className="text-btn block mx-auto mt-2" onClick={reload}>
                Try again
              </button>
            )}
          </div>
        )}

        {view && !view.username && <UsernameForm onSave={saveUsername} />}

        {view?.username && (
          <>
            <TabBar tabs={tabs} value={tab} onChange={setTab} label="Friends" panelId="friends-panel" />
            {(error || failed) && (
              <p className="m-0 mt-3 text-[13px] text-danger tracking-[-0.01em]" role="alert">
                {error || "Couldn't update. What you see may be out of date."}
              </p>
            )}
            <div
              id="friends-panel"
              role="tabpanel"
              aria-labelledby={`friends-panel-${tab}`}
              className="mt-4 min-h-[min(340px,45dvh)]"
            >
              {tab === "leaderboard" ? (
                <FriendsLeaderboard view={view} onFindFriends={() => setTab("friends")} />
              ) : (
                <AddFriends
                  view={view}
                  busy={busy}
                  onChange={(action, username) =>
                    send((token) => changeFriendship(action, username, token))
                  }
                  onNewLink={() => send(renewInvite)}
                  onRename={saveUsername}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
