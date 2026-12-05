"use client";
import { usePlayerStats } from "@gshl-hooks/main/usePlayerStats";
import { useWeeks } from "@gshl-hooks/main/useWeek";
import { useContracts } from "@gshl-hooks/main/useContract";
import { formatMoney } from "@gshl-utils/core/format";
import { useState } from "react";
import { usePlayerHistory } from "@gshl-hooks/main/usePlayerHistory";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import { PlayerAwardHistory } from "./PlayerAwardHistory";
import type { Season } from "@gshl-types";
import { gshlHistoryRows } from "@gshl-utils/features/player-gshl-history";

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
  const [phase, setPhase] = useState("RS");
  if (summaryQuery.error) return <p role="alert">{summaryQuery.error}</p>;
  if (!summary || days.queries.daily.isLoading || weeks.isLoading)
    return <p role="status">Loading GSHL career history…</p>;
  const columns = goalie
    ? ["GP", "GS", "W", "GA", "GAA", "SV", "SA", "SVP", "SO", "Rating"]
    : [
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
      ];
  const rows = gshlHistoryRows(
    summary,
    phase,
    activeSeason
      ? { season: activeSeason, days: days.daily, weeks: weeks.data }
      : undefined,
  );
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
                <th scope="col" className="px-2 py-1.5" key={key}>
                  {key === "PM" ? "+/−" : key === "SVP" ? "SV%" : key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const team = summary.teams.find((t) => t.id === row.teamId);
              return (
                <tr key={row.id} className="border-t">
                  <th scope="row" className="px-2 py-1.5 text-left">
                    <div className="flex items-center gap-2">
                      {row.teamId ? (
                        <PlayerTeamLogo
                          size={22}
                          src={team?.logoUrl}
                          name={team?.name ?? "Unknown team"}
                        />
                      ) : (
                        <span
                          className="inline-block w-[22px] text-center text-slate-600"
                          aria-label="No team recorded"
                        >
                          -
                        </span>
                      )}
                      <span>
                        {seasons.find((s) => s.id === row.seasonId)?.name ??
                          "Historical season"}
                      </span>
                    </div>
                  </th>
                  {columns.map((key) => (
                    <td key={key} className="px-2 py-1.5 tabular-nums">
                      {formatPlayerProfileStat(
                        row.stats[key],
                        key === "SVP"
                          ? 3
                          : key === "GAA"
                            ? 2
                            : key === "Rating"
                              ? 1
                              : 0,
                      ).replace("—", "-")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.some((row) => row.teamId) && (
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
