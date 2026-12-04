"use client";
import { useState } from "react";
import { usePlayerHistory } from "@gshl-hooks/main/usePlayerHistory";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import { PlayerFranchiseDaysChart } from "./PlayerFranchiseDaysChart";
import {
  gshlHistoryRows,
  playerFranchiseDays,
} from "@gshl-utils/features/player-gshl-history";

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
  const [phase, setPhase] = useState("RS");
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
    ? ["GP", "GS", "W", "GA", "GAA", "SV", "SA", "SVP", "SO", "Rating"]
    : [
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
  const rows = gshlHistoryRows(summary, phase);
  const franchiseDays = playerFranchiseDays(summary);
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
          { id: "LT", label: "Losers tournament" },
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
                  {key === "Rating"
                    ? "Rating / 100"
                    : key === "PM"
                      ? "+/−"
                      : key === "SVP"
                        ? "SV%"
                        : key}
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
                        {summary.seasons.find((s) => s.id === row.seasonId)
                          ?.name ?? "Historical season"}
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
      {!summary.splits.length && (
        <p className="text-sm text-slate-500">
          No team-season aggregate records are available.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Transaction timeline</h4>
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
      <ol className="ml-2 border-l-2 border-slate-200">
        {events.map((event) => {
          const team = summary.teams.find((t) => t.id === event.teamId);
          return (
            <li
              key={event.id}
              className="relative flex items-center gap-3 py-4 pl-5"
            >
              <span
                aria-hidden="true"
                className={`absolute -left-[7px] top-6 h-3 w-3 rounded-full border-2 border-white ${event.type === "trade" ? "bg-violet-600" : event.type === "drop" ? "bg-rose-600" : event.type === "add" ? "bg-emerald-600" : "bg-cyan-700"}`}
              />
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
                  {event.date ? (
                    <time dateTime={event.date}>
                      {new Date(`${event.date}T12:00:00Z`).toLocaleDateString(
                        "en-US",
                        {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          timeZone: "UTC",
                        },
                      )}
                    </time>
                  ) : (
                    "Date unavailable"
                  )}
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
      <PlayerFranchiseDaysChart entries={franchiseDays} />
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
