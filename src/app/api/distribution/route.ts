import { getPlayer } from "../../../server/auth";
import { getDb } from "../../../server/db";
import { getDistributions } from "../../../server/distributionService";
import { dailyNumberFrom, HttpError, route } from "../../../server/http";

export const GET = route(async (request) => {
  const dailyNumber = dailyNumberFrom(request);
  const player = await getPlayer(request);
  if (!player) throw new HttpError(401, "Unknown player");
  const distributions = await getDistributions(await getDb(), player.id, dailyNumber);
  if (!distributions) throw new HttpError(409, "Finish this Daily first");
  return distributions;
});
