import {
  accuracy,
  percent,
  shortDate,
} from "@gshl-utils/features/health-checks";
import { timeAgo } from "@gshl-utils/features/health-dashboard";
import { HealthStateIcon } from "./HealthStateIcon";
import { HealthTable } from "./HealthTable";
import type {
  DayStatusProps,
  HealthDataProps,
} from "@gshl-lib/types/admin-props";
import { formatHealthCount } from "@gshl-utils/features/health-dashboard";

function DayStatus({ day }: DayStatusProps) {
  if (day.differing)
    return day.closed ? (
      <>Week finalized</>
    ) : (
      <HealthStateIcon state="warning" label="Differs" />
    );
  if (day.live || day.inPlay.players) return <>In progress</>;
  if (!day.games) return <>No games</>;
  return day.checked ? (
    <HealthStateIcon state="ok" label="Matches" />
  ) : (
    <>Not started</>
  );
}

export function HealthData({ data }: HealthDataProps) {
  const { days, resolved, check } = data.overview;
  const { report } = check;
  const team = (id: string) =>
    report?.rosters.teams.find((row) => row.id === id)?.name ?? "Unknown team";
  const differences = days.flatMap((day) =>
    day.differences.map((row) => ({ ...row, date: day.date })),
  );
  const totals = days.flatMap((day) =>
    day.totals.map((row) => ({ ...row, date: day.date })),
  );
  const standings = report?.standings;
  return (
    <div className="space-y-8">
      <HealthTable
        title="Our stats against the NHL"
        note="Each rostered player's scoring stats are compared with the NHL box score once a game has been over long enough for an hourly refresh. Power-play points are not in box scores, so they are only checked in team totals. Weeks are frozen once finalized, so later NHL corrections there are expected."
        head={["Date", "Games", "Players", "Values checked", "Match", "Status"]}
        rows={days.map((day) => ({
          key: day.date,
          cells: [
            shortDate(day.date),
            day.live ? `${day.games} (${day.live} live)` : day.games,
            day.players,
            day.checked.toLocaleString("en-CA"),
            percent(accuracy([day]).share, 2),
            <DayStatus key="status" day={day} />,
          ],
        }))}
        limit={7}
        empty="No days have been checked yet."
      />
      {differences.length > 0 && (
        <HealthTable
          title="Values that differ"
          head={["Player", "Date", "Game", "Stat", "Ours", "NHL"]}
          rows={differences.map((row) => ({
            key: [row.date, row.playerId, row.stat].join("/"),
            cells: [
              <span key="player">
                {row.name}
                <span className="block text-muted-foreground">
                  {team(row.teamId)}
                </span>
              </span>,
              shortDate(row.date),
              row.game || "-",
              row.stat,
              row.stat === "Stat line"
                ? row.stored
                  ? "Yes"
                  : "Missing"
                : formatHealthCount(row.stored),
              row.stat === "Stat line"
                ? row.official
                  ? "Played"
                  : "Did not play"
                : formatHealthCount(row.official),
            ],
          }))}
          empty=""
        />
      )}
      {totals.length > 0 && (
        <HealthTable
          title="Team totals that do not add up"
          head={["Team", "Date", "Stat", "Saved total", "Starters add to"]}
          rows={totals.map((row) => ({
            key: [row.date, row.teamId, row.stat].join("/"),
            cells: [
              team(row.teamId),
              shortDate(row.date),
              row.stat,
              formatHealthCount(row.stored),
              row.expected,
            ],
          }))}
          empty=""
        />
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        <HealthTable
          title="Data feeds"
          head={["Feed", "Last updated", "Status"]}
          rows={[
            ...(report?.sources ?? []).map((source) => ({
              key: source.key,
              cells: [
                source.label,
                timeAgo(source.at, data.now),
                source.at &&
                data.now - source.at <= source.maxAgeHours * 3_600_000 ? (
                  <HealthStateIcon key="state" state="ok" label="Current" />
                ) : (
                  <HealthStateIcon key="state" state="warning" label="Late" />
                ),
              ],
            })),
            ...(standings
              ? [
                  {
                    key: "standings",
                    cells: [
                      "Standings against results",
                      `Checked ${timeAgo(standings.checkedAt, data.now).toLowerCase()}`,
                      standings.differences.length ? (
                        <HealthStateIcon
                          key="state"
                          state="critical"
                          label={`${standings.differences.length} differ`}
                        />
                      ) : (
                        <HealthStateIcon key="state" state="ok" label="Match" />
                      ),
                    ],
                  },
                ]
              : []),
          ]}
          empty="No season in progress."
        />
        <HealthTable
          title="Recently fixed"
          head={["Problem", "Lasted", "Fixed"]}
          rows={resolved.map((row) => ({
            key: row.key + row.firstSeenAt,
            cells: [
              row.title,
              timeAgo(row.firstSeenAt, row.resolvedAt!).replace(
                /Just now| ago/,
                (text) => (text === " ago" ? "" : "Under a minute"),
              ),
              timeAgo(row.resolvedAt, data.now),
            ],
          }))}
          limit={6}
          empty="No data problems in the last 30 days."
        />
      </div>
    </div>
  );
}
