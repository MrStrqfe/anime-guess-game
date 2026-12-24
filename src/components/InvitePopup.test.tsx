// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { acceptInvite, chooseUsername, fetchFriends, fetchInvite } from "../api/friends";
import { ApiError } from "../api/request";
import { useFriends } from "../hooks/useFriends";
import { takeInvite } from "../lib/invite";
import InvitePopup from "./InvitePopup";

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  enabled: true,
  loading: false,
  getToken: async () => "account",
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../api/friends");

const onSignIn = vi.fn();
const onClose = vi.fn();
const onOpenFriends = vi.fn();
function Screen() {
  return (
    <InvitePopup
      code="code1234"
      friends={useFriends(false)}
      onSignIn={onSignIn}
      onClose={onClose}
      onOpenFriends={onOpenFriends}
    />
  );
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const invitation = () => screen.findByText("invited you to be friends", { exact: false });
const accept = vi.mocked(acceptInvite);

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(auth, { user: { id: "me" }, loading: false });
  localStorage.clear();
  window.history.replaceState({}, "", "/?invite=code1234");
  takeInvite();
  vi.mocked(fetchInvite).mockResolvedValue({ username: "Ben" });
  vi.mocked(chooseUsername).mockResolvedValue({});
  vi.mocked(fetchFriends).mockRejectedValue(new Error("not needed here"));
  accept.mockResolvedValue({ result: "friends" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(cleanup);

test("pressing Add friend makes them Friends", async () => {
  render(<Screen />);
  expect((await invitation()).textContent).toBe("Ben invited you to be friends");
  expect(accept).not.toHaveBeenCalled(); // opening the link isn't enough
  click("Add friend");
  await screen.findByText("You're now friends with Ben");
  expect(accept).toHaveBeenCalledWith("code1234", "account");
  expect(takeInvite()).toBeNull();
  click("See leaderboard");
  expect(onOpenFriends).toHaveBeenCalledTimes(1);
});

test("a signed-out player signs in, then returns to the invitation", async () => {
  auth.user = null;
  const { rerender } = render(<Screen />);
  await invitation();
  click("Sign in to add friend");
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(accept).not.toHaveBeenCalled();
  expect(takeInvite()).toBe("code1234"); // survives the trip to Google

  auth.user = { id: "me" };
  rerender(<Screen />);
  click("Add friend");
  await screen.findByText("You're now friends with Ben");
});

test("a player without a Username chooses one and carries on", async () => {
  accept.mockRejectedValueOnce(new ApiError(409));
  render(<Screen />);
  await invitation();
  click("Add friend");
  await screen.findByText("Choose a username");
  vi.mocked(chooseUsername).mockRejectedValueOnce(new ApiError(409));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "Amy" } });
  click("Save");
  await screen.findByText("That username is taken.");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "Amy2" } });
  click("Save");
  await screen.findByText("You're now friends with Ben");
  expect(chooseUsername).toHaveBeenLastCalledWith("Amy2", "account");
  expect(accept).toHaveBeenCalledTimes(2);
});

test("someone who was turned down before only sees that a request was sent", async () => {
  accept.mockResolvedValue({ result: "requested" });
  render(<Screen />);
  await invitation();
  click("Add friend");
  await screen.findByText("Request sent");
  expect(takeInvite()).toBeNull();
});

test("opening your own link says so", async () => {
  accept.mockResolvedValue({ result: "self" });
  render(<Screen />);
  await invitation();
  click("Add friend");
  await screen.findByText("This is your own invite link");
  expect(takeInvite()).toBeNull();
});

test("a link that was turned off says so, even if that happens after opening it", async () => {
  vi.mocked(fetchInvite).mockRejectedValueOnce(new ApiError(404));
  render(<Screen />);
  await screen.findByText("This invite link no longer works");
  expect(takeInvite()).toBeNull();
  cleanup();

  accept.mockRejectedValue(new ApiError(404));
  render(<Screen />);
  await invitation();
  click("Add friend");
  await screen.findByText("This invite link no longer works");
});

test("a lost connection keeps the invitation and offers to try again", async () => {
  vi.mocked(fetchInvite).mockRejectedValueOnce(new Error("offline"));
  render(<Screen />);
  await screen.findByText("Couldn't load this invitation.");
  click("Try again");
  await invitation();
  accept.mockRejectedValueOnce(new Error("offline"));
  click("Add friend");
  await screen.findByText("That didn't work. Please try again.");
  expect(takeInvite()).toBe("code1234");
  click("Add friend");
  await screen.findByText("You're now friends with Ben");
});

test("Not now forgets the invitation", async () => {
  render(<Screen />);
  await invitation();
  click("Not now");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(takeInvite()).toBeNull();
  expect(accept).not.toHaveBeenCalled();
});
