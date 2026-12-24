import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { useAuth } from "../context/AuthContext";
import Icon, { PATHS } from "./icons";

// Best-effort friendly name for the signed-in user: OAuth profile name if
// available, otherwise the part of their email before the @, otherwise a
// generic fallback.
function displayName(user: User): string {
  return (
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "Player"
  );
}

interface UserMenuProps {
  onOpenAuth(): void;
  onOpenStats(): void;
  onOpenFriends(): void;
  friendRequests: number; // how many are waiting
}

// Top-right account corner. Guests get a person-icon circle that opens the
// sign-in sheet; signed-in players get their initial, which toggles a
// frosted dropdown (name, My Stats, Friends, Sign Out), with
// a dot while friend requests are waiting. Renders nothing while the
// session is still loading or when Supabase isn't configured.
// `user-menu` / `user-menu-btn` class names are kept as bare hooks for the
// E2E verification scripts; z-1100 keeps the button above the .popup
// overlays (z-index 1000) so it stays clickable on the intro screen.
export default function UserMenu({
  onOpenAuth,
  onOpenStats,
  onOpenFriends,
  friendRequests,
}: UserMenuProps) {
  const { user, enabled, loading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Close the dropdown when the user clicks anywhere outside it.
  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [menuOpen]);

  if (!enabled || loading) return null;
  const waiting = user ? friendRequests : 0;
  const waitingText = `${waiting} friend ${waiting === 1 ? "request" : "requests"}`;

  return (
    <div
      ref={wrapperRef}
      className="user-menu fixed top-4 right-4 z-[1100] flex flex-col items-end gap-2"
    >
      <button
        className="user-menu-btn corner-btn relative text-[13px] font-semibold"
        aria-label={waiting ? `Account, ${waitingText}` : "Account"}
        title="Account"
        onClick={() => (user ? setMenuOpen((open) => !open) : onOpenAuth())}
      >
        {user ? (
          displayName(user)[0].toUpperCase()
        ) : (
          <Icon path={PATHS.person} size={16} fill="rgba(245,245,247,0.85)" />
        )}
        {waiting > 0 && (
          <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-link border-2 border-black" />
        )}
      </button>

      {user && menuOpen && (
        <div className="user-dropdown">
          <div className="px-3 pt-2.5 pb-2 mb-1 text-[13px] font-semibold text-light border-b border-line-soft">
            {displayName(user)}
          </div>
          <button
            onClick={() => {
              setMenuOpen(false);
              onOpenStats();
            }}
          >
            My Stats
          </button>
          <button
            onClick={() => {
              setMenuOpen(false);
              onOpenFriends();
            }}
          >
            {waiting ? `Friends (${waiting} new)` : "Friends"}
          </button>
          <button
            className="!text-danger"
            onClick={() => {
              setMenuOpen(false);
              signOut().catch(console.error);
            }}
          >
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}
