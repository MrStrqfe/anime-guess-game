import { getPlayer, playerFromToken } from "../../../../server/auth";
import { claimGuestGames } from "../../../../server/dailyService";
import { getDb } from "../../../../server/db";
import { HttpError, readBody, route } from "../../../../server/http";

// Called after signing in: moves the Guest's games to the Account. Holding
// the Guest's token is the proof that they are the same person.
export const POST = route(async (request) => {
  const account = await getPlayer(request);
  if (!account || account.isGuest) throw new HttpError(401, "Sign in first");
  const { guestToken } = await readBody(request);
  const guest = typeof guestToken === "string" ? await playerFromToken(guestToken) : null;
  if (!guest?.isGuest) throw new HttpError(400, "Not a Guest");
  await claimGuestGames(await getDb(), guest.id, account.id, new Date());
  return {};
});
