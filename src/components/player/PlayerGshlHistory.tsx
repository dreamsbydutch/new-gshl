"use client";
import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { usePlayerStats } from "@gshl-hooks/main/usePlayerStats";
import { useWeeks } from "@gshl-hooks/main/useWeek";
import { useContracts } from "@gshl-hooks/main/useContract";
import { formatMoney } from "@gshl-utils/core/format";
import { getTorontoDate } from "@gshl-utils/domain/contracts";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { usePlayerHistory } from "@gshl-hooks/main/usePlayerHistory";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import { PlayerAwardHistory } from "./PlayerAwardHistory";
import type { Season } from "@gshl-types";
import {
  gshlHistoryRows,
  sumHistoryStats,
} from "@gshl-utils/features/player-gshl-history";

export function PlayerGshlHistory({
  playerId,
  goalie,
  seasons,
}: {
  playerId: string;
  goalie: boolean;
  seasons: readonly Pick<Season, "id" | "name" | "year" | "isActive">[];
}) {
  const contracts = useContracts({
    filters: { playerIds: [playerId] },
    sort: { by: "signingDate", direction: "desc" },
  });
  const activeSeason = seasons.find((s) => s.isActive);
  const weeks = useWeeks({
    seasonId: activeSeason?.id,
    enabled: !!activeSeason,
  });
  const days = usePlayerStats({
    playerId,
    seasonId: activeSeason?.id,
    enabled: !!activeSeason,
    includeWeekly: false,
    includeSplits: false,
    includeTotals: false,
  });
  const summaryQuery = usePlayerHistory(playerId, undefined, true);
  const summary =
    summaryQuery.data && "splits" in summaryQuery.data
      ? summaryQuery.data
      : undefined;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [phase, setPhase] = useState("RS");
  if (summaryQuery.error) return <p role="alert">{summaryQuery.error}</p>;
  if (!summary || days.queries.daily.isLoading || weeks.isLoading)
    return <p role="status">Loading GSHL career history…</p>;
  const columns = groupStats(
    goalie
      ? [
          "days",
          "GP",
          "GS",
          "W",
          "GA",
          "GAA",
          "SV",
          "SA",
          "SVP",
          "SO",
          "Rating",
        ]
      : [
          "days",
          "GP",
          "GS",
          "G",
          "A",
          "P",
          "PPP",
          "SOG",
          "HIT",
          "BLK",
          "PM",
          "PIM",
          "Rating",
        ],
    (key) => key,
  );
  const rows = gshlHistoryRows(
    summary,
    phase,
    activeSeason
      ? {
          season: activeSeason,
          days: days.daily,
          weeks: weeks.data,
          today: getTorontoDate(),
        }
      : undefined,
  );
  const hasData = rows.some((row) => row.hasData);
  const teamsById = new Map(summary.teams.map((team) => [team.id, team]));
  const statCells = (stats: (typeof rows)[number]["stats"]) =>
    columns.map((key) => (
      <td
        data-stat-group={statGroup(key)}
        key={key}
        className="px-2 py-1.5 tabular-nums"
      >
        {formatPlayerProfileStat(
          stats[key],
          key === "SVP" ? 3 : key === "GAA" ? 2 : key === "Rating" ? 1 : 0,
        ).replace("—", "-")}
      </td>
    ));
  return (
    <section className="space-y-5">
      <h3 className="text-lg font-semibold">GSHL career history</h3>
      <div
        role="group"
        aria-label="GSHL season type"
        className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1"
      >
        {[
          { id: "RS", label: "Regular season" },
          { id: "PO", label: "Playoffs" },
        ].map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={phase === option.id}
            onClick={() => setPhase(option.id)}
            className={`rounded-md px-3 py-2 text-xs font-medium ${phase === option.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right text-xs">
          <caption className="sr-only">
            GSHL statistics by season and team
          </caption>
          <thead className="bg-slate-50">
            <tr>
              <th className="px-2 py-1.5 text-left" scope="col">
                Season / team
              </th>
              {columns.map((key) => (
                <th
                  data-stat-group={statGroup(key)}
                  scope="col"
                  className="px-2 py-1.5"
                  key={key}
                >
                  {key === "days"
                    ? "Roster days"
                    : key === "PM"
                      ? "+/−"
                      : key === "SVP"
                        ? "SV%"
                        : key}
                </th>
              ))}
            </tr>
          </thead>
          {rows.map(({ season, stats, teams }) => {
            const key = [playerId, phase, season.id].join(":");
            const open = !!expanded[key];
            const single = teams[0] && teamsById.get(teams[0].teamId);
            return (
              <tbody key={key}>
                <tr className="border-t">
                  <th scope="row" className="px-2 py-1.5 text-left">
                    {teams.length > 1 ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [key]: !prev[key],
                          }))
                        }
                        className="flex min-h-9 w-full items-center gap-2 rounded text-left hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-500"
                      >
                        <span className="grid w-[22px] shrink-0 grid-cols-2 place-items-center gap-0.5">
                          {teams.map((split) => {
                            const team = teamsById.get(split.teamId);
                            return (
                              <PlayerTeamLogo
                                key={split.id}
                                size={10}
                                src={team?.logoUrl}
                                name={team?.name ?? "Unknown team"}
                              />
                            );
                          })}
                        </span>
                        {season.name}
                        <span className="sr-only">{teams.length} teams</span>
                        <ChevronRight
                          aria-hidden="true"
                          size={16}
                          className={open ? "rotate-90" : ""}
                        />
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        {teams.length ? (
                          <PlayerTeamLogo
                            size={22}
                            src={single?.logoUrl}
                            name={single?.name ?? "Unknown team"}
                          />
                        ) : (
                          <span className="w-[22px] text-center">-</span>
                        )}
                        {season.name}
                      </div>
                    )}
                  </th>
                  {statCells(stats)}
                </tr>
                {open &&
                  teams.length > 1 &&
                  teams.map((split) => {
                    const team = teamsById.get(split.teamId);
                    return (
                      <tr
                        key={split.id}
                        className="border-t bg-slate-50 text-slate-600"
                      >
                        <th
                          scope="row"
                          className="py-1.5 pl-6 pr-2 text-left font-medium"
                        >
                          <div className="flex items-center gap-2">
                            <PlayerTeamLogo
                              size={20}
                              src={team?.logoUrl}
                              name={team?.name ?? "Unknown team"}
                            />
                            {team?.name ?? "Unknown team"}
                          </div>
                        </th>
                        {statCells(split.stats)}
                      </tr>
                    );
                  })}
              </tbody>
            );
          })}
          {hasData && (
            <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-950">
              <tr>
                <th scope="row" className="px-2 py-2 text-left">
                  {summary.truncated ? "Recorded totals" : "Career totals"}
                </th>
                {statCells(sumHistoryStats(rows))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!hasData && (
        <p className="text-sm text-slate-500">
          No team-season aggregate records are available.
        </p>
      )}
      {summary.truncated && (
        <p>Additional history may exist beyond the read limit.</p>
      )}
      {contracts.data.length > 0 && (
        <section className="rounded-xl border bg-slate-50 p-3">
          <h3 className="text-lg font-semibold">GSHL contract history</h3>
          <ul className="divide-y">
            {contracts.data.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-baseline gap-x-4 py-2 text-sm"
              >
                <strong>
                  {seasons.find((s) => s.id === c.seasonId)?.name}
                </strong>
                <span>{c.signingStatus}</span>
                {c.contractLength != null && <span>{c.contractLength} yr</span>}
                {formatMoney(c.contractSalary) !== "-" && (
                  <span>Salary {formatMoney(c.contractSalary)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <PlayerAwardHistory
        playerId={playerId}
        seasons={seasons}
        splits={summary.splits}
      />
    </section>
  );
}
