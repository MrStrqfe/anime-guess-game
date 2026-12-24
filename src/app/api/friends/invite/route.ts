import { getDb } from "../../../../server/db";
import { acceptInvite, inviteOwner } from "../../../../server/friendsService";
import { HttpError, readBody, requireAccount, requireUsername, route } from "../../../../server/http";
import { newInviteCode } from "../../../../server/usernameService";

// Who an Invite Link belongs to. Open to everyone, so the invitation can be
// shown before signing in.
export const GET = route(async (request) => {
  const code = new URL(request.url).searchParams.get("code");
  const username = code ? await inviteOwner(await getDb(), code) : null;
  if (!username) throw new HttpError(404, "That Invite Link no longer works");
  return { username };
});

// With a code, accepts that invitation. Without one, makes a new link.
export const POST = route(async (request) => {
  const account = await requireAccount(request);
  const { code } = await readBody(request);
  if (code !== undefined && typeof code !== "string") throw new HttpError(400, "Expected a code");
  const db = await getDb();
  await requireUsername(db, account.id);
  if (code === undefined) return { inviteCode: await newInviteCode(db, account.id) };
  const result = await acceptInvite(db, account.id, code);
  if (result === "unknown") throw new HttpError(404, "That Invite Link no longer works");
  return { result };
});
