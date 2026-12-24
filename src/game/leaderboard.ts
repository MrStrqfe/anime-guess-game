export interface Standing {
  username: string;
  me: boolean;
  finished: boolean;
  points: number | null; // null when unfinished or locked
  rank: number | null;
}

const byName = (a: { username: string }, b: { username: string }) =>
  a.username.toLowerCase() < b.username.toLowerCase() ? -1 : 1;

// Highest points first. Ties share a rank, and the next one skips (1, 1, 3).
// Players who haven't finished (points: null) come last. When `locked`, the
// points are left out, and the order doesn't give them away either.
export function rankPlayers(
  players: { username: string; me: boolean; points: number | null }[],
  locked = false
): Standing[] {
  const finished = players.flatMap((p) => (p.points === null ? [] : [{ ...p, points: p.points }]));
  const unfinished = players.filter((p) => p.points === null);
  const rankOf = (points: number) => 1 + finished.filter((other) => other.points > points).length;
  const inOrder = finished.sort((a, b) => (locked ? 0 : b.points - a.points) || byName(a, b));

  return [
    ...inOrder.map(({ username, me, points }) => ({
      username,
      me,
      finished: true,
      points: locked ? null : points,
      rank: locked ? null : rankOf(points),
    })),
    ...unfinished
      .sort(byName)
      .map(({ username, me }) => ({ username, me, finished: false, points: null, rank: null })),
  ];
}
