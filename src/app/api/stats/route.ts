import { getPlayer } from "../../../server/auth";
import { getStats } from "../../../server/dailyService";
import { getDb } from "../../../server/db";
import { dailyNumberFrom, HttpError, route } from "../../../server/http";

export const GET = route(async (request) => {
  const player = await getPlayer(request);
  if (!player || player.isGuest) throw new HttpError(401, "Sign in first");
  return getStats(await getDb(), player.id, dailyNumberFrom(request));
});
