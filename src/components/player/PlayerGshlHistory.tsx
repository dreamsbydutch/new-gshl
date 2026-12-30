"use client";
import { usePlayerStats } from "@gshl-hooks/main/usePlayerStats";
import { useWeeks } from "@gshl-hooks/main/useWeek";
import { useContracts } from "@gshl-hooks/main/useContract";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { formatMoney } from "@gshl-utils/core/format";
import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import { useState } from "react";
import { usePlayerHistory } from "@gshl-hooks/main/usePlayerHistory";
import { PlayerSeasonHistory } from "./PlayerSeasonHistory";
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
  const today = useLeagueToday();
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
  const rows = gshlHistoryRows(
    summary,
    phase,
    activeSeason
      ? {
          season: activeSeason,
          days: days.daily,
          weeks: weeks.data,
          today,
        }
      : undefined,
  );
  const regularSeasonLive = weeks.data.some(
    (w) =>
      w.weekType === "RS" && (normalizeDateOnlyValue(w.endDate) ?? "") >= today,
  );
  const hasData = rows.some((row) => row.hasData);
  const teamsById = new Map(summary.teams.map((team) => [team.id, team]));
  return (
    <section className="space-y-5">
      <PlayerSeasonHistory
        key={playerId}
        league="GSHL"
        goalie={goalie}
        rows={rows}
        teamsById={teamsById}
        phase={phase}
        setPhase={setPhase}
        totals={hasData ? sumHistoryStats(rows) : undefined}
        truncated={summary.truncated}
        inProgressSeasonId={
          phase === "RS" && regularSeasonLive ? activeSeason?.id : undefined
        }
      />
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
