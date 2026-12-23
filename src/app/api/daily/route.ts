import { getPlayer } from "../../../server/auth";
import { getDailyView } from "../../../server/dailyService";
import { getDb } from "../../../server/db";
import { dailyNumberFrom, HttpError, route } from "../../../server/http";

// The Daily as this player sees it. No token means someone who hasn't played.
export const GET = route(async (request) => {
  const dailyNumber = dailyNumberFrom(request);
  const player = await getPlayer(request);
  if (!player && request.headers.has("authorization")) throw new HttpError(401, "Unknown player");
  return getDailyView(await getDb(), player?.id ?? null, dailyNumber);
});
