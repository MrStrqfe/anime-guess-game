import { useState } from "react";
import type { Distribution } from "../game/distribution";

const format = (value: number) => value.toLocaleString("en-US");

interface DistributionChartProps {
  distribution: Distribution;
  label: string; // describes the chart to screen readers
}

// How many players scored in each tenth of the points. The player's own bar is
// blue and marked "You"; pointing at or tapping any bar shows its numbers.
export default function DistributionChart({ distribution, label }: DistributionChartProps) {
  const { bars, mine, max } = distribution;
  const [active, setActive] = useState<number | null>(null);
  const tallest = Math.max(...bars);

  // "700–799", and the last bar includes the maximum: "900–1,000".
  const range = (bar: number) => {
    const width = max / bars.length;
    const end = bar === bars.length - 1 ? max : (bar + 1) * width - 1;
    return `${format(bar * width)}–${format(end)}`;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="relative flex-1 min-h-0 flex border-b border-line" aria-hidden="true">
        {bars.map((count, bar) => (
          // The whole column reacts, so short bars are easy to hit.
          <div
            key={bar}
            data-testid={`bar-${bar}`}
            className="flex-1 flex flex-col justify-end items-stretch px-px pt-8"
            onPointerEnter={() => setActive(bar)}
            onPointerLeave={() => setActive(null)}
            onClick={() => setActive(bar)}
          >
            <div className="relative" style={{ height: `${(count / tallest) * 100}%` }}>
              {bar === mine && (
                <span className="absolute bottom-full inset-x-0 mb-1 text-[11px] font-medium leading-none text-light">
                  You
                </span>
              )}
              {count > 0 && (
                <div
                  className={`h-full min-h-[3px] rounded-t-[4px] transition-[filter] duration-150 ${
                    bar === mine ? "bg-accent" : "bg-tert"
                  } ${bar === active ? "brightness-125" : ""}`}
                />
              )}
            </div>
          </div>
        ))}
        {active !== null && (
          // Shifted by its own position, so it never sticks out at either end.
          <div
            className="absolute top-0 px-2 py-1 rounded-[7px] bg-[#3a3a3c] text-[12px] leading-tight text-light whitespace-nowrap pointer-events-none"
            style={{
              left: `${(active + 0.5) * 10}%`,
              transform: `translateX(-${(active + 0.5) * 10}%)`,
            }}
          >
            {`${range(active)} points: ${bars[active]} ${bars[active] === 1 ? "player" : "players"}`}
          </div>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-dim" aria-hidden="true">
        <span>0</span>
        <span>{format(max)} points</span>
      </div>

      {/* Wrapped, because a table ignores the tiny size sr-only gives it. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Points</th>
              <th scope="col">Players</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((count, bar) => (
              <tr key={bar}>
                <th scope="row">{`${range(bar)}${bar === mine ? " (you)" : ""}`}</th>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
