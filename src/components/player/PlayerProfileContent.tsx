"use client";

import { useState } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import type { PlayerProfileStatLine } from "@gshl-lib/types/player-profile";
import { usePlayerProfile } from "@gshl-hooks/features/usePlayerProfile";
import { formatMoney, getPlayerNhlAbbreviation } from "@gshl-utils";
import { gshlPerformanceRating } from "@gshl-utils/domain/gshl-performance-rating";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerInjuryBadge } from "./PlayerInjuryBadge";

const skaterColumns = [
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
] as const;
const goalieColumns = [
  "GP",
  "GS",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
] as const;

function StatsTable({
  rows,
  goalie,
  period,
  caption,
}: {
  rows: { key: string; label: string; stats: PlayerProfileStatLine }[];
  goalie: boolean;
  period: "playerDayStatLines" | "playerWeekStatLines" | "playerTotalStatLines";
  caption: string;
}) {
  const columns = goalie ? goalieColumns : skaterColumns;
  if (!rows.length)
    return (
      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
        No recorded stats for this period.
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full whitespace-nowrap text-right text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th scope="col" className="p-3 text-left">
              Period
            </th>
            {columns.map((column) => (
              <th scope="col" className="p-3" key={column}>
                {column === "PM" ? "+/−" : column}
              </th>
            ))}
            <th scope="col" className="p-3">
              Rating / 100
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, stats }) => (
            <tr key={key} className="border-t">
              <th scope="row" className="p-3 text-left font-medium">
                {label}
              </th>
              {columns.map((column) => (
                <td className="p-3 tabular-nums" key={column}>
                  {formatPlayerProfileStat(
                    stats[column],
                    column === "SVP" ? 3 : column === "GAA" ? 2 : 0,
                  )}
                </td>
              ))}
              <td className="p-3 tabular-nums">
                {formatPlayerProfileStat(
                  gshlPerformanceRating(stats, period),
                  1,
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PlayerProfileContent({
  playerId,
  context,
}: {
  playerId: string;
  context: PlayerProfileContext;
}) {
  const profile = usePlayerProfile(playerId, context);
  const [tab, setTab] = useState(context.weekId ? "performance" : "overview");
  const { player, seasonId } = profile;
  const contextual = context.weekId && seasonId === context.seasonId;
  const tabs = [
    ...(context.weekId ? [{ id: "performance", label: "This week" }] : []),
    { id: "overview", label: "Overview" },
    { id: "stats", label: "Stats" },
    { id: "history", label: "GSHL history" },
    { id: "bio", label: "Bio" },
  ];
  const seasonName = (id: string) =>
    profile.seasons.find((season) => season.id === id)?.name ??
    "Historical season";
  const phaseName = (phase: string) =>
    phase === "RS"
      ? "Regular season"
      : phase === "PO"
        ? "Playoffs"
        : phase === "LT"
          ? "Losers tournament"
          : phase;
  const totalRows = profile.seasonTotals.map((stats) => ({
    key: stats.id,
    label: phaseName(stats.seasonType),
    stats,
  }));
  const weeklyRows = profile.weekly.map((stats) => ({
    key: stats.id,
    label: `Week ${profile.weeks.find((week) => week.id === stats.weekId)?.weekNum ?? "—"} · ${profile.teams.find((team) => team.id === stats.gshlTeamId)?.abbr ?? "Team"}`,
    stats,
  }));
  return (
    <>
      <nav
        aria-label="Player profile sections"
        className="flex shrink-0 gap-1 overflow-x-auto border-b px-3 py-2"
      >
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              if (id === "performance")
                profile.setSelectedSeason(context.seasonId);
              setTab(id);
            }}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${tab === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
        aria-busy={profile.isLoading}
      >
        {profile.isLoading ? (
          <p role="status" className="py-8 text-sm text-slate-500">
            Loading player details…
          </p>
        ) : !player ? (
          <p role="status">This player is no longer available.</p>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span>
                {getPlayerNhlAbbreviation(player) ?? "NHL team unavailable"}
              </span>
              <span>·</span>
              <span>{player.nhlPos?.join(" / ") || player.posGroup}</span>
              <PlayerInjuryBadge
                name={player.fullName}
                teams={player.nhlTeam}
              />
            </div>
            {tab !== "bio" && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {tab === "performance"
                    ? (context.weekLabel ?? "Selected week")
                    : tab === "history"
                      ? "GSHL season history"
                      : tab === "stats"
                        ? "GSHL stats"
                        : "Season overview"}
                </h3>
                {tab !== "history" && tab !== "performance" && (
                  <label className="text-xs text-slate-500">
                    Season{" "}
                    <select
                      value={seasonId ?? ""}
                      onChange={(event) =>
                        profile.setSelectedSeason(event.target.value)
                      }
                      className="ml-2 rounded-lg border bg-white p-2 text-sm text-slate-900"
                    >
                      {profile.seasons.map((season) => (
                        <option key={season.id} value={season.id}>
                          {season.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            {tab === "performance" && (
              <>
                {context.starRank && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 font-medium">
                    Star #{context.starRank} ·{" "}
                    {context.weekLabel ?? "Selected week"}
                  </p>
                )}
                <StatsTable
                  rows={profile.focusedWeekly.map((stats) => ({
                    key: stats.id,
                    label: context.weekLabel ?? "Selected week",
                    stats,
                  }))}
                  goalie={player.posGroup === "G"}
                  period="playerWeekStatLines"
                  caption="Selected week performance"
                />
                <h4 className="font-semibold">Daily contributions</h4>
                <StatsTable
                  rows={profile.daily.map((stats) => ({
                    key: stats.id,
                    label: `${stats.date} · ${stats.dailyPos ?? "—"}`,
                    stats,
                  }))}
                  goalie={player.posGroup === "G"}
                  period="playerDayStatLines"
                  caption="Daily GSHL contributions"
                />
                {!contextual && (
                  <p className="text-sm text-slate-500">
                    Return to the original season to view this performance.
                  </p>
                )}
              </>
            )}
            {tab === "overview" && (
              <>
                <StatsTable
                  rows={totalRows}
                  goalie={player.posGroup === "G"}
                  period="playerTotalStatLines"
                  caption="Season GSHL totals"
                />
                <h4 className="font-semibold">Recent weeks</h4>
                <StatsTable
                  rows={weeklyRows.slice(0, 5)}
                  goalie={player.posGroup === "G"}
                  period="playerWeekStatLines"
                  caption="Recent GSHL weeks"
                />
                <div className="rounded-xl bg-slate-50 p-4 text-sm">
                  <h4 className="mb-2 font-semibold">
                    Current player information
                  </h4>
                  <p>
                    GSHL salary:{" "}
                    {player.salary == null
                      ? "Unavailable"
                      : formatMoney(player.salary)}
                  </p>
                  <p>Season rank: {player.seasonRk ?? "Unavailable"}</p>
                  <p>
                    Selected-season teams:{" "}
                    {[
                      ...new Set(
                        profile.seasonTotals.flatMap(
                          (row) => row.gshlTeamIds ?? [],
                        ),
                      ),
                    ]
                      .map(
                        (id) =>
                          profile.teams.find((team) => team.id === id)?.name ??
                          "Unknown team",
                      )
                      .join(", ") || "No recorded team"}
                  </p>
                  {profile.contracts.map((contract) => (
                    <p key={contract.id}>
                      GSHL contract: {formatMoney(contract.contractSalary)} ·{" "}
                      {contract.contractLength} year(s) ·{" "}
                      {contract.expiryStatus} · expires {contract.expiryDate}
                    </p>
                  ))}
                  <p className="mt-2 text-xs text-slate-500">
                    Current salary and rank may differ from the selected
                    historical season.
                  </p>
                </div>
              </>
            )}
            {tab === "stats" && (
              <>
                <StatsTable
                  rows={totalRows}
                  goalie={player.posGroup === "G"}
                  period="playerTotalStatLines"
                  caption="Season GSHL totals"
                />
                <h4 className="font-semibold">Weekly results</h4>
                <StatsTable
                  rows={weeklyRows}
                  goalie={player.posGroup === "G"}
                  period="playerWeekStatLines"
                  caption="Weekly GSHL results"
                />
              </>
            )}
            {tab === "history" && (
              <>
                <p className="text-sm text-slate-500">
                  Recorded GSHL season totals. Draft, transaction, and award
                  timelines will follow as historical coverage is verified.
                </p>
                <StatsTable
                  rows={[...profile.history]
                    .sort(
                      (a, b) =>
                        (profile.seasons.find(
                          (season) => season.id === b.seasonId,
                        )?.year ?? 0) -
                        (profile.seasons.find(
                          (season) => season.id === a.seasonId,
                        )?.year ?? 0),
                    )
                    .map((stats) => ({
                      key: stats.id,
                      label: `${seasonName(stats.seasonId)} · ${phaseName(stats.seasonType)}`,
                      stats,
                    }))}
                  goalie={player.posGroup === "G"}
                  period="playerTotalStatLines"
                  caption="GSHL career season totals"
                />
              </>
            )}
            {tab === "bio" && (
              <>
                <h3 className="text-lg font-semibold">Player bio</h3>
                <dl className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm">
                  {[
                    ["Birthday", player.birthday],
                    ["Nationality", player.country],
                    ["Height", player.height],
                    ["Weight (lb)", player.weight],
                    ["Shoots / catches", player.handedness],
                    ["Jersey", player.jerseyNum],
                    ["NHL contract status", player.nhlContractStatus],
                    [
                      "NHL cap hit",
                      player.nhlCapHit == null
                        ? null
                        : formatMoney(player.nhlCapHit),
                    ],
                  ].map(([label, value]) => (
                    <div key={String(label)}>
                      <dt className="text-xs text-slate-500">{label}</dt>
                      <dd className="mt-1 font-medium">
                        {value ?? "Unavailable"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {tab !== "bio" && (
              <p className="text-xs text-slate-500">
                GSHL lineup stats, not full NHL totals. GP = games played; GS =
                counted starts. Missing records display as —.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
