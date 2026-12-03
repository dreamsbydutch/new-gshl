"use client";
import { useState } from "react";
import { usePlayerHistory } from "@gshl-hooks/main/usePlayerHistory";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";

export function PlayerGshlHistory({
  playerId,
  goalie,
  initialSeasonId,
}: {
  playerId: string;
  goalie: boolean;
  initialSeasonId?: string;
}) {
  const summaryQuery = usePlayerHistory(playerId, undefined, true);
  const summary =
    summaryQuery.data && "splits" in summaryQuery.data
      ? summaryQuery.data
      : undefined;
  const [chosenSeason, setChosenSeason] = useState(initialSeasonId);
  const seasonId = summary?.seasons.some((s) => s.id === chosenSeason)
    ? chosenSeason
    : summary?.seasons[0]?.id;
  const activityQuery = usePlayerHistory(playerId, seasonId, Boolean(seasonId));
  const activity =
    activityQuery.data && "rosterDays" in activityQuery.data
      ? activityQuery.data
      : undefined;
  if (summaryQuery.error) return <p role="alert">{summaryQuery.error}</p>;
  if (!summary) return <p role="status">Loading GSHL career history…</p>;
  const columns = goalie
    ? ["days", "GP", "GS", "W", "GA", "GAA", "SV", "SA", "SVP", "SO", "Rating"]
    : [
        "days",
        "GP",
        "GS",
        "G",
        "A",
        "P",
        "PM",
        "PIM",
        "PPP",
        "SOG",
        "HIT",
        "BLK",
        "Rating",
      ];
  const events = [
    ...summary.events.filter((e) => e.seasonId === seasonId),
    ...(activity?.events ?? []),
  ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return (
    <section className="space-y-5">
      <h3 className="text-lg font-semibold">GSHL career history</h3>
      <div>
        <h4 className="mb-2 text-sm font-semibold">Teams played for</h4>
        <div className="flex flex-wrap gap-2">
          {summary.teams
            .filter((team) =>
              summary.splits.some((row) => row.teamId === team.id),
            )
            .map((team) => (
              <div
                key={team.id}
                className="flex flex-col items-center rounded-xl border p-2"
              >
                <PlayerTeamLogo src={team.logoUrl} name={team.name} size={36} />
                <span className="mt-1 text-[10px] text-slate-500">
                  {summary.seasons.find((s) => s.id === team.seasonId)?.name}
                </span>
              </div>
            ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right text-xs">
          <caption className="sr-only">
            GSHL statistics by season and team
          </caption>
          <thead className="bg-slate-50">
            <tr>
              <th className="p-3 text-left" scope="col">
                Season / team
              </th>
              <th scope="col" className="p-3">
                Phase
              </th>
              {columns.map((key) => (
                <th scope="col" className="p-3" key={key}>
                  {key === "Rating"
                    ? "Rating / 100"
                    : key === "days"
                      ? "Roster days"
                      : key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.splits.map((row) => {
              const team = summary.teams.find((t) => t.id === row.teamId);
              return (
                <tr key={row.id} className="border-t">
                  <th scope="row" className="p-3 text-left">
                    <div className="flex items-center gap-2">
                      <PlayerTeamLogo
                        src={team?.logoUrl}
                        name={team?.name ?? "Unknown team"}
                      />
                      <span>
                        {summary.seasons.find((s) => s.id === row.seasonId)
                          ?.name ?? "Historical season"}
                      </span>
                    </div>
                  </th>
                  <td className="p-3">
                    {row.phase === "RS"
                      ? "Regular season"
                      : row.phase === "PO"
                        ? "Playoffs"
                        : "Losers tournament"}
                  </td>
                  {columns.map((key) => (
                    <td key={key} className="p-3 tabular-nums">
                      {formatPlayerProfileStat(
                        row.stats[key],
                        key === "SVP"
                          ? 3
                          : key === "GAA"
                            ? 2
                            : key === "Rating"
                              ? 1
                              : 0,
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!summary.splits.length && (
        <p className="text-sm text-slate-500">
          No team-season aggregate records are available.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Transactions</h4>
        <label className="text-xs">
          Season{" "}
          <select
            value={seasonId ?? ""}
            onChange={(e) => setChosenSeason(e.target.value)}
            className="ml-2 rounded-lg border p-2"
          >
            {summary.seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {activityQuery.isLoading && (
        <p role="status" className="text-sm text-slate-500">
          Loading this season’s roster moves…
        </p>
      )}
      {activityQuery.error && (
        <p role="alert" className="text-sm text-slate-500">
          {activityQuery.error}
        </p>
      )}
      <ol className="divide-y rounded-xl border">
        {events.map((event) => {
          const team = summary.teams.find((t) => t.id === event.teamId);
          return (
            <li key={event.id} className="flex items-center gap-3 p-3">
              {event.fromTeamId && (
                <>
                  <span className="sr-only">From</span>
                  <PlayerTeamLogo
                    src={
                      summary.teams.find((t) => t.id === event.fromTeamId)
                        ?.logoUrl ?? event.fromTeamLogoUrl
                    }
                    name={
                      summary.teams.find((t) => t.id === event.fromTeamId)
                        ?.name ??
                      event.fromTeamName ??
                      "Previous team"
                    }
                  />
                  <span aria-label="to">→</span>
                </>
              )}
              <PlayerTeamLogo
                src={team?.logoUrl ?? event.teamLogoUrl}
                name={team?.name ?? event.teamName ?? "Team unavailable"}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {event.type === "trade" ? "Traded" : event.detail}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {event.date ?? "Draft date not recorded"}
                  {event.type === "signing" && !event.teamId
                    ? " · Original signing team unverified"
                    : ""}
                  {event.inferred
                    ? " · Inferred roster departure, not a recorded drop/trade timestamp"
                    : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {!events.length && !activityQuery.isLoading && (
        <p className="text-sm text-slate-500">
          No recorded transactions in this season.
        </p>
      )}
      <p className="text-xs text-slate-500">
        GSHL roster days and counted stats. Transactions are shown for the
        selected season.{" "}
        {activity?.rosterDays
          ? `Daily coverage: ${activity.firstDate} to ${activity.lastDate} (${activity.rosterDays} recorded roster days).`
          : "Daily snapshots may be archived or unavailable; missing history does not imply no transactions."}{" "}
        {summary.truncated || activity?.truncated
          ? "This history reached its read limit; additional records may exist."
          : ""}
      </p>
    </section>
  );
}
