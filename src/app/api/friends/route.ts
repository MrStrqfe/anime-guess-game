import type { FriendAction } from "../../../game/friendsView";
import { getDb } from "../../../server/db";
import { addFriend, endFriendship, getFriendsView } from "../../../server/friendsService";
import { dailyNumberFrom, HttpError, readBody, requireAccount, requireUsername, route } from "../../../server/http";

export const GET = route(async (request) => {
  const account = await requireAccount(request);
  return getFriendsView(await getDb(), account.id, dailyNumberFrom(request), new Date());
});

const ACTIONS: FriendAction[] = ["add", "decline", "cancel", "remove"];

export const POST = route(async (request) => {
  const account = await requireAccount(request);
  const { action: value, username } = await readBody(request);
  const action = ACTIONS.find((known) => known === value);
  if (!action || typeof username !== "string") throw new HttpError(400, "Expected an action and a Username");
  const db = await getDb();
  await requireUsername(db, account.id);

  if (action !== "add") {
    await endFriendship(db, account.id, username, action);
    return {};
  }
  const result = await addFriend(db, account.id, username);
  if (result === "unknown") throw new HttpError(404, "Nobody has that Username");
  if (result === "too-many") throw new HttpError(429, "Too many requests are waiting");
  return { result };
});
