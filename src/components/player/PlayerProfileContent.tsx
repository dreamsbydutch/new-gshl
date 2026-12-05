"use client";

import { useState, type ReactNode } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import type { PlayerProfileStatLine } from "@gshl-lib/types/player-profile";
import { usePlayerProfile } from "@gshl-hooks/features/usePlayerProfile";
import { gshlPerformanceRating } from "@gshl-utils/domain/gshl-performance-rating";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerGshlHistory } from "./PlayerGshlHistory";
import { PlayerNhlDetails } from "./PlayerNhlDetails";
import { PlayerRecentNews } from "./PlayerRecentNews";
import { PlayerGameLog } from "./PlayerGameLog";
import { PlayerProfileHeader } from "./PlayerProfileHeader";

const skaterColumns = [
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
  rows: { key: string; label: ReactNode; stats: PlayerProfileStatLine }[];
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
              Rating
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
  const [tab, setTab] = useState(context.weekId ? "performance" : "overview");
  const profile = usePlayerProfile(playerId, context, tab);
  const { player, seasonId } = profile;
  const contextual = context.weekId && seasonId === context.seasonId;
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "games", label: "Game Logs" },
    { id: "history", label: "GSHL Stats" },
    { id: "nhl", label: "NHL Stats" },
    { id: "news", label: "News" },
    ...(context.weekId ? [{ id: "performance", label: "This week" }] : []),
  ];

  return (
    <>
      {player ? (
        <PlayerProfileHeader
          player={player}
          nhl={profile.nhl.data}
          context={context}
        />
      ) : (
        <div aria-hidden="true" className="h-14 shrink-0 bg-slate-950" />
      )}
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
            {["overview", "performance"].includes(tab) && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {tab === "performance"
                    ? (context.weekLabel ?? "Selected week")
                    : "Season overview"}
                </h3>
                {tab === "overview" && (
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
            {tab === "overview" &&
              (
                [
                  ["GSHL", profile.snapshot],
                  ["NHL", profile.nhlSnapshot],
                ] as const
              ).map(([league, snapshot]) =>
                snapshot ? (
                  <section key={league} className="space-y-4">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <h4 className="text-sm font-medium">
                        {league} regular-season rating
                      </h4>
                      <p className="mt-1 text-3xl font-bold tabular-nums">
                        {formatPlayerProfileStat(snapshot.rating?.value, 1)}
                      </p>
                      <p className="text-sm text-slate-600">
                        {snapshot.rating
                          ? `#${snapshot.rating.rank} of ${snapshot.rating.count} rated ${league} ${snapshot.group} · `
                          : ""}
                        {snapshot.appearances}{" "}
                        {league === "GSHL" ? "counted starts" : "games played"}
                      </p>
                    </div>
                    {snapshot.categories.length > 0 && (
                      <table className="w-full text-right text-sm tabular-nums">
                        <caption className="pb-2 text-left font-semibold">
                          Scoring categories vs. {league} {snapshot.group}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col" className="text-left">
                              Category
                            </th>
                            <th scope="col">Season stat</th>
                            <th scope="col">Peer rank</th>
                          </tr>
                        </thead>
                        <tbody>
                          {snapshot.categories.map(
                            ({ field, label, precision, result }) => (
                              <tr key={field} className="border-t">
                                <th
                                  scope="row"
                                  className="py-2 text-left font-medium"
                                >
                                  {label}
                                </th>
                                <td>
                                  {formatPlayerProfileStat(
                                    result?.value,
                                    precision ?? 0,
                                  )}
                                </td>
                                <td>
                                  {result
                                    ? `#${result.rank} of ${result.count}`
                                    : "—"}
                                </td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    )}
                  </section>
                ) : (
                  <p key={league} className="text-sm text-slate-500">
                    {league === "GSHL"
                      ? "No counted GSHL starts"
                      : "No recorded NHL appearances"}{" "}
                    for this player in the selected regular season.
                  </p>
                ),
              )}
            {tab === "news" && <PlayerRecentNews nhlApiId={player.nhlApiId} />}
            {tab === "games" && (
              <PlayerGameLog
                playerId={playerId}
                nhlApiId={player.nhlApiId}
                goalie={player.posGroup === "G"}
                seasons={profile.seasons}
              />
            )}
            {tab === "history" && (
              <PlayerGshlHistory
                playerId={playerId}
                goalie={player.posGroup === "G"}
              />
            )}
            {tab === "nhl" && (
              <PlayerNhlDetails
                ratings={profile.nhlSeasonRatings}
                data={profile.nhlStats.data}
                loading={profile.nhlStats.isLoading}
                error={profile.nhlStats.error}
              />
            )}
            {tab === "performance" && (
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
