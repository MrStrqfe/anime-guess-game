import { readItem, removeItem, writeItem } from "./storage";

const INVITE_KEY = "invite";

export function inviteLink(code: string): string {
  return `${window.location.origin}/?invite=${code}`;
}

// The code of the Invite Link the player opened, if it's still unanswered.
// Moved from the address into storage, so it survives going to Google to sign
// in. Safe to call more than once.
export function takeInvite(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("invite");
  if (code) writeItem(INVITE_KEY, code);
  if (code !== null) {
    url.searchParams.delete("invite");
    // Next.js keeps its own details in the history state.
    window.history.replaceState(window.history.state, "", url);
  }
  return code || readItem(INVITE_KEY);
}

export function forgetInvite(): void {
  removeItem(INVITE_KEY);
}
