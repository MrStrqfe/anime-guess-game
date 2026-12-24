import { expect, test } from "vitest";
import { rankPlayers } from "./leaderboard";

const player = (username: string, points: number | null, me = false) => ({ username, points, me });

test("highest first, ties share a rank, and unfinished players come last by name", () => {
  const standings = rankPlayers([
    player("zoe", null),
    player("ben", 500),
    player("me", 500, true),
    player("Amy", 900),
    player("cat", 200),
    player("Dan", null),
  ]);
  expect(standings.map(({ username, rank }) => [username, rank])).toEqual([
    ["Amy", 1],
    ["ben", 2],
    ["me", 2],
    ["cat", 4],
    ["Dan", null],
    ["zoe", null],
  ]);
  expect(standings[2]).toEqual({ username: "me", me: true, finished: true, points: 500, rank: 2 });
  expect(standings[5]).toEqual({ username: "zoe", me: false, finished: false, points: null, rank: null });
});

test("a score of 0 is finished", () => {
  expect(rankPlayers([player("a", 0), player("b", null)])[0]).toMatchObject({ finished: true, rank: 1 });
});

test("while locked, neither the points nor the order give anything away", () => {
  const standings = rankPlayers([player("ben", 100), player("amy", null), player("cat", 900)], true);
  expect(standings).toEqual([
    { username: "ben", me: false, finished: true, points: null, rank: null },
    { username: "cat", me: false, finished: true, points: null, rank: null },
    { username: "amy", me: false, finished: false, points: null, rank: null },
  ]);
});
