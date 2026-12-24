// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { changeFriendship, chooseUsername, fetchFriends, renewInvite, searchPlayers } from "../api/friends";
import { ApiError } from "../api/request";
import type { FoundPlayer, FriendsView } from "../game/friendsView";
import type { Standing } from "../game/leaderboard";
import { useFriends } from "../hooks/useFriends";
import FriendsPopup from "./FriendsPopup";
import UserMenu from "./UserMenu";

const auth = vi.hoisted(() => ({
  user: { id: "me", user_metadata: { full_name: "Real Name" } } as { id: string } | null,
  enabled: true,
  loading: false,
  getToken: async () => "account",
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../api/friends");

const standing = (username: string, points: number | null, rank: number | null, me = false): Standing => ({
  username,
  me,
  finished: points !== null,
  points,
  rank,
});
const VIEW: FriendsView = {
  username: "Amy",
  inviteCode: "code1234",
  canRenameAt: null,
  incoming: [],
  requested: [],
  friends: ["Ben"],
  locked: false,
  today: [standing("Ben", 700, 1), standing("Amy", 500, 2, true)],
  week: [standing("Amy", 1400, 1, true), standing("Ben", 700, 2)],
};
const load = vi.mocked(fetchFriends);
const show = (changes: Partial<FriendsView>) => load.mockResolvedValue({ ...VIEW, ...changes });

function Screen() {
  const [open, setOpen] = useState(true);
  const friends = useFriends(open);
  return (
    <>
      <UserMenu
        onOpenAuth={() => {}}
        onOpenStats={() => {}}
        onOpenFriends={() => setOpen(true)}
        friendRequests={friends.view?.incoming.length ?? 0}
      />
      <FriendsPopup visible={open} onClose={() => setOpen(false)} friends={friends} />
    </>
  );
}
const tab = (name: string | RegExp) => screen.findByRole("tab", { name });
const openFriendsTab = async () => fireEvent.click(await tab(/^Friends/));
const rows = () => within(screen.getByRole("list", { name: "Leaderboard" })).getAllByRole("listitem");
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.resetAllMocks();
  auth.user = { id: "me" };
  show({});
  vi.mocked(changeFriendship).mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("the leaderboard shows Today, then This Week, with the player's own row marked", async () => {
  render(<Screen />);
  await tab("Leaderboard");
  expect(rows().map((row) => row.textContent)).toEqual(["1Ben700", "2Amy (you)500"]);
  expect(rows()[1].getAttribute("aria-current")).toBe("true");
  fireEvent.click(await tab("This Week"));
  expect(rows().map((row) => row.textContent)).toEqual(["1Amy (you)1,400", "2Ben700"]);
});

test("before finishing, it says who has finished but not their points", async () => {
  show({
    locked: true,
    today: [{ ...standing("Ben", null, null), finished: true }, standing("Amy", null, null, true)],
  });
  render(<Screen />);
  await screen.findByText("Finish today's Daily to see everyone's points.");
  expect(rows().map((row) => row.textContent)).toEqual(["BenFinished", "Amy (you)Not finished yet"]);
});

test("without Friends, it points to the other tab", async () => {
  show({ friends: [], today: [standing("Amy", 500, 1, true)], week: [standing("Amy", 500, 1, true)] });
  render(<Screen />);
  await screen.findByText("Add a friend to get started");
  fireEvent.click(button("Find friends"));
  expect((await tab(/^Friends/)).getAttribute("aria-selected")).toBe("true");
});

test("a new player chooses a Username, starting from an empty box", async () => {
  show({ username: null, inviteCode: null, friends: [], today: [], week: [] });
  render(<Screen />);
  await screen.findByText("Choose a username");
  screen.getByText("Other players can find you by this name, so don't use your real name.");
  const box = screen.getByLabelText<HTMLInputElement>("Username");
  expect(box.value).toBe("");

  fireEvent.change(box, { target: { value: "a b" } });
  fireEvent.click(button("Save"));
  await screen.findByText("Use 3 to 20 letters, numbers or underscores.");
  expect(chooseUsername).not.toHaveBeenCalled();

  vi.mocked(chooseUsername).mockRejectedValueOnce(new ApiError(409));
  fireEvent.change(box, { target: { value: "Amy" } });
  fireEvent.click(button("Save"));
  await screen.findByText("That username is taken.");
  expect(box.value).toBe("Amy");

  vi.mocked(chooseUsername).mockResolvedValueOnce({});
  show({});
  fireEvent.click(button("Save"));
  await tab("Leaderboard");
  expect(chooseUsername).toHaveBeenLastCalledWith("Amy", "account");
});

test("the Username can be changed, or says when it can", async () => {
  render(<Screen />);
  await openFriendsTab();
  fireEvent.click(button("Change username"));
  expect(screen.getByLabelText<HTMLInputElement>("Username").value).toBe("Amy");
  fireEvent.click(button("Cancel"));
  cleanup();

  show({ canRenameAt: "2027-01-31T12:00:00.000Z" });
  render(<Screen />);
  await openFriendsTab();
  expect(screen.queryByRole("button", { name: "Change username" })).toBeNull();
  screen.getByText("You can change it again on January 31.");
});

test("requests show a dot on the account button and can be answered", async () => {
  show({ incoming: ["Cat", "Dan"] });
  render(<Screen />);
  await screen.findByRole("button", { name: "Account, 2 friend requests" });
  await openFriendsTab();
  show({ incoming: ["Dan"], friends: ["Ben", "Cat"] });
  fireEvent.click(button("Accept Cat"));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Accept Cat" })).toBeNull());
  expect(changeFriendship).toHaveBeenLastCalledWith("add", "Cat", "account");
  await screen.findByRole("button", { name: "Account, 1 friend request" });
  show({});
  fireEvent.click(button("Decline Dan"));
  await screen.findByRole("button", { name: "Account" });
  expect(changeFriendship).toHaveBeenLastCalledWith("decline", "Dan", "account");
});

test("searching waits for typing to stop, and Add turns into Requested", async () => {
  const found: FoundPlayer[] = [
    { username: "Cat", relation: "none" },
    { username: "Ben", relation: "friend" },
  ];
  vi.mocked(searchPlayers).mockResolvedValue(found);
  render(<Screen />);
  await openFriendsTab();
  const box = screen.getByLabelText("Find players");
  fireEvent.change(box, { target: { value: "c" } });
  fireEvent.change(box, { target: { value: "ca" } });
  fireEvent.change(box, { target: { value: "cat" } });
  await screen.findByRole("button", { name: "Add Cat" });
  expect(vi.mocked(searchPlayers).mock.calls).toEqual([["cat", "account"]]);
  const results = within(screen.getByRole("list", { name: "Search results" })).getAllByRole("listitem");
  expect(results[1].textContent).toBe("BenFriends");

  show({ requested: ["Cat"] });
  fireEvent.click(button("Add Cat"));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Add Cat" })).toBeNull());
  expect(screen.getByRole("list", { name: "Search results" }).textContent).toContain("CatRequested");
});

test("a slow answer can't replace a newer search, and an empty one says so", async () => {
  let answerFirst = (_found: FoundPlayer[]) => {};
  vi.mocked(searchPlayers)
    .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
    .mockResolvedValueOnce([]);
  render(<Screen />);
  await openFriendsTab();
  const box = screen.getByLabelText("Find players");
  fireEvent.change(box, { target: { value: "cat" } });
  await waitFor(() => expect(searchPlayers).toHaveBeenCalledTimes(1));
  fireEvent.change(box, { target: { value: "zzz" } });
  await screen.findByText("Nobody found");
  await act(async () => answerFirst([{ username: "Cat", relation: "none" }]));
  screen.getByText("Nobody found");
});

test("sent requests can be cancelled, and removing a Friend asks first", async () => {
  show({ requested: ["Cat"] });
  render(<Screen />);
  await openFriendsTab();
  fireEvent.click(button("Cancel request to Cat"));
  await waitFor(() => expect(changeFriendship).toHaveBeenLastCalledWith("cancel", "Cat", "account"));

  await waitFor(() => expect(button("Remove Ben")).toHaveProperty("disabled", false));
  fireEvent.click(button("Remove Ben"));
  screen.getByText("Are you sure?");
  fireEvent.click(button("Keep"));
  expect(changeFriendship).toHaveBeenCalledTimes(1);
  fireEvent.click(button("Remove Ben"));
  fireEvent.click(button("Remove"));
  await waitFor(() => expect(changeFriendship).toHaveBeenLastCalledWith("remove", "Ben", "account"));
});

test("the Invite Link can be copied, and replaced after asking", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(<Screen />);
  await openFriendsTab();
  const link = `${window.location.origin}/?invite=code1234`;
  expect(screen.getByLabelText<HTMLInputElement>("Your invite link").value).toBe(link);
  fireEvent.click(button("Copy"));
  await screen.findByText("Copied");
  expect(writeText).toHaveBeenCalledWith(link);

  vi.mocked(renewInvite).mockResolvedValue({ inviteCode: "fresh" });
  show({ inviteCode: "fresh" });
  fireEvent.click(button("New link"));
  screen.getByText("Your old link will stop working.");
  fireEvent.click(button("Make a new link"));
  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>("Your invite link").value).toContain("invite=fresh")
  );
  vi.unstubAllGlobals();
});

test("a failed load offers to try again, and a failed action changes nothing", async () => {
  load.mockRejectedValue(new Error("offline"));
  render(<Screen />);
  await screen.findByText("Couldn't load your friends.");
  show({ incoming: ["Cat"] });
  fireEvent.click(button("Try again"));
  await openFriendsTab();

  vi.mocked(changeFriendship).mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(button("Accept Cat"));
  await screen.findByText("That didn't work. Please try again.");
  expect(button("Accept Cat")).toHaveProperty("disabled", false);

  vi.mocked(changeFriendship).mockRejectedValueOnce(new ApiError(429));
  fireEvent.click(button("Accept Cat"));
  await screen.findByText("You have too many requests waiting. Cancel one first.");
});

test("nothing is loaded without an Account, and signing out clears the dot", async () => {
  show({ incoming: ["Cat"] });
  const { rerender } = render(<Screen />);
  await screen.findByRole("button", { name: "Account, 1 friend request" });
  auth.user = null;
  rerender(<Screen />);
  await screen.findByRole("button", { name: "Account" });
  expect(load).toHaveBeenCalledTimes(1);
});
