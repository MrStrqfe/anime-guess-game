// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import AuthPopup from "./AuthPopup";

afterEach(cleanup);

// Every provider offered here must be switched on in Supabase; one that
// isn't sends the player to an error page.
test("Google is the only sign-in provider offered", () => {
  render(
    <AuthProvider>
      <AuthPopup visible onClose={() => {}} />
    </AuthProvider>
  );
  expect(screen.getByText("Google")).toBeTruthy();
  expect(screen.queryByText("Discord")).toBeNull();
});
