import { getStats } from "../../../server/dailyService";
import { getDb } from "../../../server/db";
import { dailyNumberFrom, requireAccount, route } from "../../../server/http";

export const GET = route(async (request) => {
  const account = await requireAccount(request);
  return getStats(await getDb(), account.id, dailyNumberFrom(request));
});
