import { MIN_SEARCH_LENGTH } from "../../../../game/friendsView";
import { getDb } from "../../../../server/db";
import { searchPlayers } from "../../../../server/friendsService";
import { HttpError, requireAccount, requireUsername, route } from "../../../../server/http";

export const GET = route(async (request) => {
  const account = await requireAccount(request);
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < MIN_SEARCH_LENGTH) throw new HttpError(400, "That search is too short");
  const db = await getDb();
  await requireUsername(db, account.id);
  return searchPlayers(db, account.id, query);
});
