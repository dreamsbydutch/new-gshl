import type { PlayerFranchiseDays } from "@gshl-lib/types/player-history";
import { useTeamColor } from "@gshl-hooks/features/useTeamColor";
import { PlayerTeamLogo } from "./PlayerTeamLogo";

function FranchiseSlice({
  entry,
  start,
  share,
}: {
  entry: PlayerFranchiseDays;
  start: number;
  share: number;
}) {
  const { teamColor } = useTeamColor(entry.logoUrl);
  const angle = (start + share / 2) * 2 * Math.PI;
  const radius = share === 1 ? 0 : 90;
  const width = Math.min(
    60,
    2 * radius * Math.sin(Math.PI * Math.min(share, 0.5)) || 60,
  );
  const x = 150 + radius * Math.sin(angle);
  const y = 150 - radius * Math.cos(angle);
  const percent = (share * 100).toFixed(1);
  return (
    <g>
      <title>
        {entry.name} · {entry.days} days · {percent}%
      </title>
      <circle
        cx="150"
        cy="150"
        r="75"
        fill="none"
        stroke={teamColor ?? "#64748b"}
        strokeWidth="150"
        pathLength="1"
        strokeDasharray={`${share} 1`}
        transform={`rotate(${360 * start - 90} 150 150)`}
      />
      <foreignObject
        x={x - width / 2}
        y={y - width / 2}
        width={width}
        height={width}
      >
        <div
          className="flex h-full flex-col items-center justify-center rounded-full bg-white/95 font-bold text-slate-900"
          style={{ fontSize: width / 5 }}
        >
          <PlayerTeamLogo
            name={entry.name}
            src={entry.logoUrl}
            size={width / 2}
          />
          {percent}%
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
  let days = 0;
  return (
    <section className="rounded-2xl border p-4 sm:p-5">
      <h4 className="font-semibold">Roster days by franchise</h4>
      {total > 0 ? (
        <svg
          viewBox="0 0 300 300"
          role="img"
          className="mx-auto mt-4 w-full max-w-80"
          aria-label={entries
            .map(
              (entry) =>
                `${entry.name}, ${entry.days} days, ${((100 * entry.days) / total).toFixed(1)}%`,
            )
            .join("; ")}
        >
          {entries.map((entry) => {
            const start = days / total;
            days += entry.days;
            return (
              <FranchiseSlice
                key={entry.franchiseId}
                entry={entry}
                start={start}
                share={entry.days / total}
              />
            );
          })}
        </svg>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          No recorded franchise-day totals are available.
        </p>
      )}
    </section>
  );
}
