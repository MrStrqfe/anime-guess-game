import { useEffect, useState, type ReactNode } from "react";
import { searchPlayers } from "../api/friends";
import { useAuth } from "../context/AuthContext";
import {
  MIN_SEARCH_LENGTH,
  type FoundPlayer,
  type FriendAction,
  type FriendsView,
  type Relation,
} from "../game/friendsView";
import { inviteLink } from "../lib/invite";
import UsernameForm from "./UsernameForm";

const SEARCH_DELAY_MS = 300;

interface AddFriendsProps {
  view: FriendsView;
  busy: boolean; // a change is being sent
  onChange(action: FriendAction, username: string): void;
  onNewLink(): void;
  onRename(username: string): Promise<void>;
}

// Everything about who your Friends are: requests, search, Invite Link, the
// list itself and your own Username.
export default function AddFriends({ view, busy, onChange, onNewLink, onRename }: AddFriendsProps) {
  return (
    <div className="text-left">
      {view.incoming.length > 0 && (
        <Section title="Friend requests">
          <People label="Friend requests" names={view.incoming}>
            {(name) => (
              <>
                <SmallButton label={`Accept ${name}`} primary disabled={busy} onClick={() => onChange("add", name)}>
                  Accept
                </SmallButton>
                <SmallButton label={`Decline ${name}`} disabled={busy} onClick={() => onChange("decline", name)}>
                  Decline
                </SmallButton>
              </>
            )}
          </People>
        </Section>
      )}

      <Section title="Find players">
        <Search view={view} busy={busy} onAdd={(name) => onChange("add", name)} />
      </Section>

      <Section title="Your invite link">
        <InviteLink code={view.inviteCode ?? ""} busy={busy} onNewLink={onNewLink} />
      </Section>

      {view.requested.length > 0 && (
        <Section title="Sent requests">
          <People label="Sent requests" names={view.requested}>
            {(name) => (
              <SmallButton
                label={`Cancel request to ${name}`}
                disabled={busy}
                onClick={() => onChange("cancel", name)}
              >
                Cancel
              </SmallButton>
            )}
          </People>
        </Section>
      )}

      {view.friends.length > 0 && (
        <Section title="Friends">
          <People label="Friends" names={view.friends}>
            {(name) => (
              <Confirm
                question="Are you sure?"
                confirmText="Remove"
                onConfirm={() => onChange("remove", name)}
                trigger={(ask) => (
                  <SmallButton label={`Remove ${name}`} disabled={busy} onClick={ask}>
                    Remove
                  </SmallButton>
                )}
              />
            )}
          </People>
        </Section>
      )}

      <Section title="Your username">
        <OwnUsername view={view} onRename={onRename} />
      </Section>
    </div>
  );
}

function Search({ view, busy, onAdd }: { view: FriendsView; busy: boolean; onAdd(name: string): void }) {
  const { getToken } = useAuth();
  const [text, setText] = useState("");
  const [found, setFound] = useState<FoundPlayer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const query = text.trim();

  useEffect(() => {
    setFound(null);
    setFailed(false);
    if (query.length < MIN_SEARCH_LENGTH) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Not signed in");
        const players = await searchPlayers(query, token);
        if (!cancelled) setFound(players);
      } catch (error) {
        if (cancelled) return;
        console.error("Search failed:", error);
        setFailed(true);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query, getToken]);

  // Taken from the view, so a result changes as soon as they've been added.
  const relationOf = (name: string): Relation => {
    if (view.friends.includes(name)) return "friend";
    if (view.requested.includes(name)) return "requested";
    if (view.incoming.includes(name)) return "incoming";
    return "none";
  };

  return (
    <>
      <input
        type="search"
        aria-label="Find players"
        className="friends-input"
        placeholder="Search usernames"
        value={text}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
      />
      <div role="status" className="text-[13px] text-dim tracking-[-0.01em]">
        {failed && <p className="m-0 mt-2">Couldn't search. Please try again.</p>}
        {found?.length === 0 && <p className="m-0 mt-2">Nobody found</p>}
      </div>
      {found && found.length > 0 && (
        <People label="Search results" names={found.map((player) => player.username)}>
          {(name) => {
            const relation = relationOf(name);
            if (relation === "friend") return <Note>Friends</Note>;
            if (relation === "requested") return <Note>Requested</Note>;
            const verb = relation === "incoming" ? "Accept" : "Add";
            return (
              <SmallButton
                label={relation === "incoming" ? `Accept ${name}'s request` : `Add ${name}`}
                primary
                disabled={busy}
                onClick={() => onAdd(name)}
              >
                {verb}
              </SmallButton>
            );
          }}
        </People>
      )}
    </>
  );
}

function InviteLink({ code, busy, onNewLink }: { code: string; busy: boolean; onNewLink(): void }) {
  const [note, setNote] = useState("");
  const link = inviteLink(code);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Copied");
    } catch {
      setNote("Couldn't copy");
    }
    setTimeout(() => setNote(""), 2200);
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <input
          readOnly
          aria-label="Your invite link"
          className="friends-input flex-1 min-w-0 text-dim"
          value={link}
          onFocus={(event) => event.target.select()}
        />
        <SmallButton primary onClick={handleCopy}>
          {note || "Copy"}
        </SmallButton>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-[12px] leading-snug text-dim tracking-[-0.01em]">
        <Confirm
          question="Your old link will stop working."
          confirmText="Make a new link"
          onConfirm={onNewLink}
          trigger={(ask) => (
            <>
              <span>Anyone who opens it can become your friend.</span>
              <SmallButton disabled={busy} onClick={ask}>
                New link
              </SmallButton>
            </>
          )}
        />
      </div>
    </>
  );
}

function OwnUsername({ view, onRename }: Pick<AddFriendsProps, "view" | "onRename">) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <UsernameForm
        current={view.username ?? ""}
        onSave={async (username) => {
          await onRename(username);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }
  const nextChange =
    view.canRenameAt &&
    new Date(view.canRenameAt).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return (
    <div className="flex items-center gap-3 text-[14px] text-light tracking-[-0.01em]">
      <span className="flex-1 min-w-0 truncate">{view.username}</span>
      {nextChange ? (
        <span className="text-[12px] text-dim">{`You can change it again on ${nextChange}.`}</span>
      ) : (
        <SmallButton label="Change username" onClick={() => setEditing(true)}>
          Change
        </SmallButton>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5 last:mb-0">
      <h3 className="m-0 mb-2 text-[12px] font-medium text-dim tracking-[-0.01em]">{title}</h3>
      {children}
    </section>
  );
}

interface PeopleProps {
  label: string;
  names: string[];
  children(name: string): ReactNode; // what's on the right of each row
}

function People({ label, names, children }: PeopleProps) {
  return (
    <ul aria-label={label} className="m-0 p-0 list-none">
      {names.map((name) => (
        <li
          key={name}
          className="flex items-center gap-2 min-h-[42px] py-1 border-b border-[rgba(255,255,255,0.06)] text-[14px] text-light tracking-[-0.01em]"
        >
          <span className="flex-1 min-w-0 truncate">{name}</span>
          {children(name)}
        </li>
      ))}
    </ul>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-dim">{children}</span>;
}

interface SmallButtonProps {
  label?: string; // for screen readers, when the text alone isn't enough
  primary?: boolean;
  disabled?: boolean;
  onClick(): void;
  children: ReactNode;
}

function SmallButton({ label, primary, disabled, onClick, children }: SmallButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`h-8 px-3.5 rounded-[980px] border font-body text-[13px] tracking-[-0.01em] shrink-0 whitespace-nowrap cursor-pointer transition-colors duration-200 disabled:opacity-40 disabled:cursor-default ${
        primary
          ? "border-transparent bg-accent text-white hover:bg-accent-hover"
          : "border-line bg-transparent text-body-soft hover:bg-fill"
      }`}
    >
      {children}
    </button>
  );
}

interface ConfirmProps {
  question: string;
  confirmText: string;
  onConfirm(): void;
  trigger(ask: () => void): ReactNode;
}

// Replaces a button with a question until it's answered.
function Confirm({ question, confirmText, onConfirm, trigger }: ConfirmProps) {
  const [asking, setAsking] = useState(false);
  if (!asking) return trigger(() => setAsking(true));
  return (
    <>
      <span className="text-[13px] text-body-soft">{question}</span>
      <span className="flex gap-2 shrink-0">
        <SmallButton
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmText}
        </SmallButton>
        <SmallButton onClick={() => setAsking(false)}>Keep</SmallButton>
      </span>
    </>
  );
}
