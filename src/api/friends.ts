import type { FoundPlayer, FriendAction, FriendsView } from "../game/friendsView";
import { request, withRetries } from "./request";

export function fetchFriends(dailyNumber: number, token: string): Promise<FriendsView> {
  return withRetries(() => request(`/api/friends?number=${dailyNumber}`, token));
}

export function changeFriendship(
  action: FriendAction,
  username: string,
  token: string
): Promise<{ result?: "friends" | "requested" }> {
  return request("/api/friends", token, { action, username });
}

export function chooseUsername(username: string, token: string): Promise<object> {
  return request("/api/friends/username", token, { username });
}

export function searchPlayers(query: string, token: string): Promise<FoundPlayer[]> {
  return request(`/api/friends/search?q=${encodeURIComponent(query)}`, token);
}

export function renewInvite(token: string): Promise<{ inviteCode: string }> {
  return request("/api/friends/invite", token, {});
}

export function fetchInvite(code: string): Promise<{ username: string }> {
  return withRetries(() => request(`/api/friends/invite?code=${encodeURIComponent(code)}`, null));
}

export function acceptInvite(
  code: string,
  token: string
): Promise<{ result: "friends" | "requested" | "self" }> {
  return request("/api/friends/invite", token, { code });
}
