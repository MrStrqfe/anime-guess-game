// Turns everyone's points into a chart, and where one player falls in it.

const BARS = 10;
// With fewer results than this, a percentage would swing too much to mean anything.
const MIN_RESULTS_FOR_PERCENT = 20;

export interface Distribution {
  players: number;
  bars: number[]; // how many players are in each tenth of the points, lowest first
  score: number; // the player's own points
  mine: number; // index of the bar those points are in
  max: number; // points at the right-hand end
  beat: number | null; // percent of the other players, null when it shouldn't be shown
}

export interface Distributions {
  today: Distribution;
  week: Distribution;
}

// `scores` includes the player's own.
export function summarize(scores: number[], score: number, max: number): Distribution {
  const barOf = (points: number) => Math.min(Math.floor((points * BARS) / max), BARS - 1);
  const bars = Array<number>(BARS).fill(0);
  for (const points of scores) bars[barOf(points)]++;

  const lower = scores.filter((points) => points < score).length;
  const percent = Math.floor((lower * 100) / (scores.length - 1));
  const showPercent = scores.length >= MIN_RESULTS_FOR_PERCENT && percent > 0;

  return {
    players: scores.length,
    bars,
    score,
    mine: barOf(score),
    max,
    beat: showPercent ? percent : null,
  };
}
