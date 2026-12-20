"use client";
import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { useState } from "react";
import type { NhlPlayerProfile } from "@gshl-lib/types/nhl-player-profile";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { nhlHistoryRows } from "@gshl-utils/features/nhl-player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";

export function PlayerNhlDetails({
  data,
  loading,
  ratings,
  error,
}: {
  data?: NhlPlayerProfile;
  loading: boolean;
  ratings: ReadonlyMap<number | undefined, string>;
  error?: string;
}) {
  const [phase, setPhase] = useState(2);
  if (loading) return <p role="status">Loading NHL information…</p>;
  if (!data)
    return (
      <p role="status" className="text-sm text-slate-500">
        {error ?? "No NHL player ID is available for this player."}
      </p>
    );
  const goalie = data.position === "G";
  const rawColumns = goalie
    ? ([
        "gamesPlayed",
        "wins",
        "goalsAgainst",
        "goalsAgainstAvg",
        "saves",
        "shotsAgainst",
        "savePctg",
        "shutouts",
      ] as const)
    : ([
        "gamesPlayed",
        "goals",
        "assists",
        "points",
        "powerPlayPoints",
        "shots",
        "hits",
        "blockedShots",
        "plusMinus",
        "pim",
      ] as const);
  const labels: Record<string, string> = {
    gamesPlayed: "GP",
    gamesStarted: "GS",
    goals: "G",
    assists: "A",
    points: "P",
    plusMinus: "+/−",
    pim: "PIM",
    powerPlayPoints: "PPP",
    shots: "SOG",
    shootingPctg: "SH%",
    wins: "W",
    losses: "L",
    goalsAgainst: "GA",
    goalsAgainstAvg: "GAA",
    hits: "HIT",
    blockedShots: "BLK",
    saves: "SV",
    shotsAgainst: "SA",
    savePctg: "SV%",
    shutouts: "SO",
  };
  const rows = nhlHistoryRows(data.seasonTotals, phase);
  const columns = groupStats<(typeof rawColumns)[number]>(
    rawColumns,
    (key) => labels[key] ?? key,
  );
  return (
    <section className="space-y-4">
      <div
        role="group"
        aria-label="NHL season type"
        className="inline-flex rounded-lg bg-slate-100 p-1"
      >
        {[
          { id: 2, label: "Regular season" },
          { id: 3, label: "Playoffs" },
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
          <caption className="sr-only">NHL season statistics</caption>
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="px-2 py-1.5 text-left">
                Season / team
              </th>
              {columns.map((c) => (
                <th
                  data-stat-group={statGroup(labels[c] ?? c)}
                  scope="col"
                  key={c}
                  className="px-2 py-1.5"
                >
                  {labels[c]}
                </th>
              ))}
              <th data-stat-group="rating" scope="col" className="px-2 py-1.5">
                Rating
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                className="border-t"
                key={`${row.season}:${row.gameTypeId}:${row.sequence ?? index}:${index}`}
              >
                <th scope="row" className="px-2 py-1.5 text-left">
                  <div className="flex items-center gap-2">
                    {(row.teamName ?? row.teamLogo) ? (
                      <PlayerTeamLogo
                        size={22}
                        src={row.teamLogo}
                        name={row.teamName?.default ?? "NHL team"}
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
                      {String(row.season).slice(0, 4)}–
                      {String(row.season).slice(6)}
                    </span>
                  </div>
                </th>
                {columns.map((c) => (
                  <td
                    data-stat-group={statGroup(labels[c] ?? c)}
                    key={c}
                    className="px-2 py-1.5 tabular-nums"
                  >
                    {formatPlayerProfileStat(
                      row[c],
                      c === "savePctg" ? 3 : c === "goalsAgainstAvg" ? 2 : 0,
                    ).replace("—", "-")}
                  </td>
                ))}
                {rows[index - 1]?.season !== row.season && (
                  <td
                    data-stat-group="rating"
                    className="px-2 py-1.5 tabular-nums"
                    rowSpan={rows.filter((r) => r.season === row.season).length}
                    title="Full regular-season rating"
                  >
                    {formatPlayerProfileStat(
                      phase === 2 && row.gamesPlayed != null
                        ? ratings.get(row.season % 10000)
                        : null,
                      1,
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="text-sm text-slate-500">
          No NHL totals available for this season type.
        </p>
      )}
      <p className="text-xs text-slate-500">
        Source: NHL API · Cached for up to one hour.
      </p>
    </section>
  );
}
