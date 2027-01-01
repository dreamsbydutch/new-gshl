import { rosterState, shortDate } from "@gshl-utils/features/health-checks";
import type { HealthRostersProps } from "@gshl-lib/types/admin-props";

const cells = {
  ok: "text-foreground",
  short: "bg-amber-100 font-semibold text-amber-900",
  missing: "bg-red-600 font-semibold text-white",
  none: "text-slate-400",
};
const names = {
  ok: "",
  short: "Two or more players short",
  missing: "Missing roster",
  none: "No roster expected",
};

export function HealthRosters({ data }: HealthRostersProps) {
  const grid = data.overview.check.report?.rosters;
  if (!grid?.teams.length)
    return <p className="text-muted-foreground">No season in progress.</p>;
  // Newest first, so recent days show without scrolling on a phone.
  const columns = grid.dates.map((date, index) => ({ date, index })).reverse();
  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-semibold">Players rostered each day</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {grid.capacity
            ? `A full roster is ${grid.capacity} players, plus injured reserve. `
            : ""}
          Today fills in after the morning Yahoo update.
        </p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-center text-xs">
          <caption className="sr-only">
            Players on each team&apos;s roster by day
          </caption>
          <thead>
            <tr className="text-muted-foreground">
              <th
                scope="col"
                className="sticky left-0 bg-background pr-2 text-left font-medium"
              >
                Team
              </th>
              {columns.map(({ date }) => (
                <th
                  key={date}
                  scope="col"
                  className="whitespace-nowrap px-1 font-medium"
                >
                  {shortDate(date)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...grid.teams]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((team) => (
                <tr key={team.id}>
                  <th
                    scope="row"
                    className="sticky left-0 max-w-36 truncate bg-background pr-2 text-left font-normal sm:max-w-none"
                  >
                    {team.name}
                  </th>
                  {columns.map(({ date, index }) => {
                    const count = team.counts[index];
                    const state = rosterState(count, grid.capacity);
                    return (
                      <td
                        key={date}
                        title={names[state] || undefined}
                        className={"h-8 min-w-11 rounded " + cells[state]}
                      >
                        {count ?? "-"}
                        {names[state] && (
                          <span className="sr-only"> {names[state]}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {(["missing", "short", "none"] as const).map((state) => (
          <span key={state} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={
                "grid h-5 min-w-5 place-items-center rounded px-1 " +
                cells[state]
              }
            >
              {state === "missing"
                ? 0
                : state === "none"
                  ? "-"
                  : (grid.capacity ?? 2) - 2}
            </span>
            {names[state]}
          </span>
        ))}
      </div>
    </section>
  );
}
