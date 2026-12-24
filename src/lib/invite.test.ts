// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { forgetInvite, inviteLink, takeInvite } from "./invite";

const visit = (path: string) => window.history.replaceState({}, "", path);
beforeEach(() => {
  localStorage.clear();
  visit("/");
});

test("an Invite Link's code moves from the address into storage", () => {
  visit(new URL(inviteLink("abc_-123")).search);
  expect(takeInvite()).toBe("abc_-123");
  expect(window.location.href).toBe(`${window.location.origin}/`);
  expect(takeInvite()).toBe("abc_-123"); // back from Google, or a reload
  forgetInvite();
  expect(takeInvite()).toBeNull();
});

test("the rest of the address stays, including Supabase's own code", () => {
  visit("/?code=from-google&invite=abc&day=5#top");
  expect(takeInvite()).toBe("abc");
  expect(window.location.search + window.location.hash).toBe("?code=from-google&day=5#top");
  forgetInvite();
  visit("/?code=from-google");
  expect(takeInvite()).toBeNull();
  expect(window.location.search).toBe("?code=from-google");
});

test("a newer link replaces one still waiting, and an empty one is ignored", () => {
  visit("/?invite=old");
  takeInvite();
  visit("/?invite=new");
  expect(takeInvite()).toBe("new");
  visit("/?invite=");
  expect(takeInvite()).toBe("new");
  expect(window.location.search).toBe("");
});
