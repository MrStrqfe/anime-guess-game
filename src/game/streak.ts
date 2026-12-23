// A Streak is a run of consecutive days with a Finished Daily. Today not being
// finished yet doesn't break it; missing a whole day does.
export function getStreak(finished: number[], today: number): { current: number; longest: number } {
  const days = [...new Set(finished)].sort((a, b) => a - b);
  let run = 0;
  let longest = 0;
  days.forEach((day, i) => {
    run = i > 0 && day === days[i - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  const last = days.at(-1);
  const alive = last !== undefined && last >= today - 1;
  return { current: alive ? run : 0, longest };
}
