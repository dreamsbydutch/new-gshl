import type { HealthDashboard, HealthIncident, HealthTab } from "@gshl-types";
import { BROWSER_ERRORS, timeAgo } from "@gshl-utils/features/health-dashboard";
import { HealthStateIcon } from "./HealthStateIcon";

const areaTabs: Record<HealthIncident["area"], HealthTab> = {
  stats: "data",
  totals: "data",
  standings: "data",
  publishing: "data",
  rosters: "rosters",
  worker: "functions",
  functions: "functions",
  website: "speed",
};
const groups = {
  Data: "Data",
  App: "App",
  Visitors: "Visitors, last 24 hours",
};

export function HealthProblems({
  issues,
  now,
  onOpen,
}: {
  issues: HealthIncident[];
  now: number;
  onOpen: (tab: HealthTab) => void;
}) {
  return (
    <ul className="divide-y border-y" aria-label="Current problems">
      {issues.map((issue) => (
        <li key={issue.key}>
          <button
            onClick={() =>
              onOpen(
                issue.key === BROWSER_ERRORS ? "errors" : areaTabs[issue.area],
              )
            }
            className="flex w-full items-start gap-3 px-1 py-3 text-left hover:bg-muted"
          >
            <span className="mt-0.5">
              <HealthStateIcon state={issue.severity} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{issue.title}</span>
              <span className="block break-words text-xs leading-relaxed text-muted-foreground">
                {issue.detail}
              </span>
            </span>
            {now - issue.firstSeenAt > 60_000 && (
              <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">
                Found {timeAgo(issue.firstSeenAt, now).toLowerCase()}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function HealthTiles({
  tiles,
  onOpen,
}: {
  tiles: HealthDashboard["tiles"];
  onOpen: (tab: HealthTab) => void;
}) {
  const shown = (group: string) => tiles.filter((tile) => tile.group === group);
  return Object.entries(groups).map(([group, title]) => (
    <section key={group}>
      <h3 className="pb-2 text-xs font-semibold text-muted-foreground">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border lg:grid-cols-4">
        {shown(group).map((tile) => (
          <button
            key={tile.key}
            onClick={() => onOpen(tile.tab)}
            className="flex min-w-0 flex-col bg-white p-3 text-left hover:bg-slate-50 sm:p-4"
          >
            <span className="flex w-full items-start justify-between gap-2 text-xs text-muted-foreground">
              {tile.label}
              {tile.state && <HealthStateIcon state={tile.state} />}
            </span>
            <span className="my-1 block break-words text-xl font-semibold tracking-tight sm:text-2xl">
              {tile.value}
            </span>
            <span className="block text-xs text-muted-foreground">
              {tile.detail}
            </span>
          </button>
        ))}
      </div>
    </section>
  ));
}
