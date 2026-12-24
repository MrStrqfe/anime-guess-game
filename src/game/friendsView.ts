// What the server and the browser say to each other about Friends. People are
// only ever named by their Username, never by an id.
import type { Standing } from "./leaderboard";

export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
export const MIN_SEARCH_LENGTH = 2;

// How someone is related to the player. Being declined looks like "requested",
// and being removed looks like "none".
export type Relation = "none" | "requested" | "incoming" | "friend";

export interface FoundPlayer {
  username: string;
  relation: Relation;
}

export interface FriendsView {
  username: string | null; // null: hasn't chosen one, and the rest is empty
  inviteCode: string | null;
  canRenameAt: string | null; // ISO time, null when it can change now
  incoming: string[];
  requested: string[];
  friends: string[];
  locked: boolean; // today's Daily isn't finished, so points are left out
  today: Standing[];
  week: Standing[];
}

export type FriendAction = "add" | "decline" | "cancel" | "remove";
