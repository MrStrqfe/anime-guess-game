"use client";

import dynamic from "next/dynamic";

// The game and the sign-in state both read browser storage on their first
// render (and the Daily uses the player's local date). None of that exists on
// the server, so everything here loads in the browser only.
const BrowserOnlyGame = dynamic(
  async () => {
    const [{ AuthProvider }, { default: Game }] = await Promise.all([
      import("../context/AuthContext"),
      import("./Game"),
    ]);
    return function GameWithAuth() {
      return (
        <AuthProvider>
          <Game />
        </AuthProvider>
      );
    };
  },
  { ssr: false }
);

export default function GameLoader() {
  return <BrowserOnlyGame />;
}
