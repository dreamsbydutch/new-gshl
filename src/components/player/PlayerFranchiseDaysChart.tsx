import type { PlayerFranchiseDays } from "@gshl-lib/types/player-history";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
const colors = [
  "#0891b2",
  "#7c3aed",
  "#ea580c",
  "#16a34a",
  "#e11d48",
  "#2563eb",
  "#a16207",
  "#0f766e",
];
export function PlayerFranchiseDaysChart({
  entries,
}: {
  entries: PlayerFranchiseDays[];
}) {
  const total = entries.reduce((sum, entry) => sum + entry.days, 0);
  let cursor = 0;
  const slices = entries.map((entry, index) => {
    const start = cursor;
    cursor += (entry.days / total) * 100;
    return `${colors[index % colors.length]} ${start}% ${cursor}%`;
  });
  return (
    <section className="rounded-2xl border p-4 sm:p-5">
      <h4 className="font-semibold">Roster days by franchise</h4>
      <p className="mt-1 text-xs text-slate-500">
        All recorded seasons and phases · {total.toLocaleString()} total days
      </p>
      {total > 0 ? (
        <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
          <div
            role="img"
            aria-label={`Roster days: ${entries.map((entry) => `${entry.name}, ${entry.days} days`).join("; ")}`}
            className="h-44 w-44 shrink-0 rounded-full border-4 border-white shadow-sm sm:h-48 sm:w-48"
            style={{ background: `conic-gradient(${slices.join(",")})` }}
          />
          <ul className="grid w-full flex-1 gap-2 sm:grid-cols-2">
            {entries.map((entry, index) => (
              <li
                key={entry.franchiseId}
                className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2"
              >
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: colors[index % colors.length] }}
                />
                <PlayerTeamLogo
                  src={entry.logoUrl}
                  name={entry.name}
                  size={28}
                />
                <span className="sr-only">{entry.name}</span>
                <div className="ml-auto text-right">
                  <span className="text-sm font-semibold tabular-nums">
                    {entry.days.toLocaleString()}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      days
                    </span>
                  </span>
                  <p className="text-xs tabular-nums text-slate-500">
                    {((entry.days / total) * 100).toFixed(1)}%
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          No recorded franchise-day totals are available.
        </p>
      )}
    </section>
  );
}
