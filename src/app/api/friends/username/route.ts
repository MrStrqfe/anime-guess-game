import { getDb } from "../../../../server/db";
import { HttpError, readBody, requireAccount, route } from "../../../../server/http";
import { setUsername } from "../../../../server/usernameService";

export const POST = route(async (request) => {
  const account = await requireAccount(request);
  const { username } = await readBody(request);
  const result =
    typeof username === "string"
      ? await setUsername(await getDb(), account.id, username, new Date())
      : "invalid";
  if (result === "invalid") throw new HttpError(400, "Not a valid Username");
  if (result === "taken") throw new HttpError(409, "That Username is taken");
  if (result === "too-soon") throw new HttpError(403, "That Username can't change yet");
  return {};
});
