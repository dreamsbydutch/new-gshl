import type { PlayerFranchiseDays } from "@gshl-lib/types/player-history";
import { useTeamColor } from "@gshl-hooks/features/useTeamColor";
import { PlayerTeamLogo } from "./PlayerTeamLogo";

const labelSpacing = 84;

function layoutSlices(entries: PlayerFranchiseDays[], total: number) {
  let days = 0;
  const slices = entries.map((entry) => {
    const start = days / total;
    days += entry.days;
    const share = entry.days / total;
    const angle = share === 1 ? Math.PI / 2 : (start + share / 2) * 2 * Math.PI;
    const x = 100 * Math.sin(angle);
    const y = -100 * Math.cos(angle);
    return { entry, start, share, x, y, labelY: y };
  });
  let height = 220;
  for (const right of [false, true]) {
    const side = slices
      .filter((s) => s.x >= 0 === right)
      .sort((a, b) => a.y - b.y);
    height = Math.max(height, side.length * labelSpacing);
    let previous = -height / 2 - labelSpacing / 2;
    side.forEach((slice, index) => {
      const upper = height / 2 - (side.length - index - 0.5) * labelSpacing;
      slice.labelY = Math.min(
        upper,
        Math.max(slice.y, previous + labelSpacing),
      );
      previous = slice.labelY;
    });
  }
  return { slices, height };
}

function FranchiseSlice({
  slice,
}: {
  slice: ReturnType<typeof layoutSlices>["slices"][number];
}) {
  const { entry, start, share, x, y, labelY } = slice;
  const { teamColor } = useTeamColor(entry.logoUrl);
  const right = x >= 0;
  const endX = right ? 117 : -117;
  const percent = (share * 100).toFixed(1);
  return (
    <g>
      <title>
        {entry.name} · {entry.days} days · {percent}%
      </title>
      <circle
        r="50"
        fill="none"
        stroke={teamColor ?? "#64748b"}
        strokeWidth="100"
        pathLength="1"
        strokeDasharray={`${share} 1`}
        transform={`rotate(${360 * start - 90})`}
      />
      <polyline
        points={`${x},${y} ${right ? 109 : -109},${labelY} ${endX},${labelY}`}
        fill="none"
        stroke="#64748b"
      />
      <foreignObject
        x={right ? 120 : -264}
        y={labelY - labelSpacing / 2}
        width="144"
        height={labelSpacing}
      >
        <div
          className={`flex h-full flex-col justify-center text-base leading-tight text-slate-900 ${right ? "items-start text-left" : "items-end text-right"}`}
        >
          <span className="flex items-center gap-1 font-semibold tabular-nums">
            <PlayerTeamLogo name={entry.name} src={entry.logoUrl} size={25} />
            {percent}%
          </span>
          <span className="max-w-full break-words font-medium">
            {entry.name}
          </span>
        </div>
      </foreignObject>
    </g>
  );
}

export function PlayerFranchiseDaysChart({
  entries,
}: {
  entries: PlayerFranchiseDays[];
}) {
  const total = entries.reduce((sum, entry) => sum + entry.days, 0);
  const { slices, height } = layoutSlices(total > 0 ? entries : [], total);
  return (
    <section className="rounded-2xl border p-4 sm:p-5">
      <h4 className="mb-4 font-semibold">Career Franchise History</h4>
      {total > 0 ? (
        <svg
          viewBox={`-266 ${-height / 2} 532 ${height}`}
          role="img"
          className="mx-auto w-full max-w-lg"
          aria-label={slices
            .map(
              ({ entry, share }) =>
                `${entry.name}, ${entry.days} days, ${(100 * share).toFixed(1)}%`,
            )
            .join("; ")}
        >
          {slices.map((slice) => (
            <FranchiseSlice key={slice.entry.franchiseId} slice={slice} />
          ))}
        </svg>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          No recorded franchise-day totals are available.
        </p>
      )}
    </section>
  );
}
