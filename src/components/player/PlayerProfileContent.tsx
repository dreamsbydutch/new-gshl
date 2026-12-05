"use client";

import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { formatMoney } from "@gshl-utils/core/format";
import { useState, type ReactNode } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import type { PlayerProfileStatLine } from "@gshl-lib/types/player-profile";
import { usePlayerProfile } from "@gshl-hooks/features/usePlayerProfile";
import { gshlPerformanceRating } from "@gshl-utils/domain/gshl-performance-rating";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerGshlHistory } from "./PlayerGshlHistory";
import { PlayerNhlDetails } from "./PlayerNhlDetails";
import { PlayerRecentNews } from "./PlayerRecentNews";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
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
  const [showRanks, setShowRanks] = useState(false);
  const profile = usePlayerProfile(playerId, context, tab);
  const { player, seasonId, nhlSnapshot, snapshot: gshlSnapshot } = profile;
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
          <div className={tab === "overview" ? "space-y-2" : "space-y-5"}>
            {["overview", "performance"].includes(tab) && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {tab === "performance"
                    ? (context.weekLabel ?? "Selected week")
                    : "NHL regular season"}
                </h3>
                {tab === "overview" && (
                  <label className="text-xs text-slate-500">
                    <span className="sr-only">Season</span>
                    <select
                      value={seasonId ?? ""}
                      onChange={(event) =>
                        profile.setSelectedSeason(event.target.value)
                      }
                      className="rounded-lg border bg-white px-2 py-1 text-sm text-slate-900"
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
                {nhlSnapshot ? (
                  <>
                    <div
                      className="overflow-x-auto rounded-lg border"
                      role="region"
                      aria-label="NHL performance by period"
                      tabIndex={0}
                    >
                      <table className="w-full whitespace-nowrap text-right text-xs tabular-nums [&_td]:px-2 [&_td]:py-1.5 [&_th]:px-2 [&_th]:py-1.5">
                        <caption className="sr-only">
                          NHL regular-season performance through{" "}
                          {profile.through}
                        </caption>
                        <thead className="bg-slate-50">
                          <tr>
                            <th scope="col" className="text-left">
                              Period
                            </th>
                            <th scope="col">Rating</th>
                            <th scope="col">Peer rank</th>
                            <th scope="col">GP</th>
                            {nhlSnapshot.categories.map((c) => (
                              <th scope="col" key={c.field}>
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            ...(
                              [
                                ["Last week", profile.recent.week],
                                ["Last 2 weeks", profile.recent.fortnight],
                                ["Last 4 weeks", profile.recent.month],
                              ] as const
                            ).map(([label, report]) => ({
                              label,
                              played: report?.played,
                              rating: report?.metrics.Rating,
                              metrics: [
                                report?.metrics.GP,
                                ...nhlSnapshot.categories.map(
                                  (c) => report?.metrics[c.field],
                                ),
                              ],
                            })),
                            {
                              label: "Season",
                              rating: nhlSnapshot.rating,
                              played: true,
                              metrics: [
                                nhlSnapshot.appearanceRank,
                                ...nhlSnapshot.categories.map((c) => c.result),
                              ],
                            },
                          ].map(({ label, played, rating, metrics }) => (
                            <tr key={label} className="border-t">
                              <th scope="row" className="text-left">
                                {label}
                              </th>
                              <td className="font-semibold">
                                {formatPlayerProfileStat(rating?.value, 1)}
                              </td>
                              <td>
                                {rating
                                  ? `#${rating.rank} of ${rating.count}`
                                  : "\u2014"}
                              </td>
                              {metrics.map((metric, i) => (
                                <td key={i}>
                                  {formatPlayerProfileStat(
                                    metric?.value ??
                                      (played === false && i === 0 ? 0 : null),
                                    i === 0
                                      ? 0
                                      : nhlSnapshot.categories[i - 1]
                                          ?.precision,
                                  )}
                                  {showRanks && metric && (
                                    <small
                                      className="block text-slate-500"
                                      aria-label={`Rank ${metric.rank} of ${metric.count}`}
                                    >
                                      #{metric.rank}/{metric.count}
                                    </small>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      type="button"
                      aria-pressed={showRanks}
                      className="text-xs font-medium underline"
                      onClick={() => setShowRanks(!showRanks)}
                    >
                      {showRanks
                        ? "Hide category ranks"
                        : "Show category ranks"}
                    </button>
                    <details className="text-xs text-slate-600">
                      <summary>How ratings work</summary>Weekly ratings average
                      position-group percentiles for points, shots, hits and
                      blocks for skaters, or wins, saves, save percentage and
                      GAA for goalies. Season uses the recorded NHL season
                      rating.
                    </details>
                    <p className="text-xs text-slate-500" role="status">
                      {profile.recentError ??
                        (profile.recentLoading
                          ? "Loading recent games..."
                          : `Through ${profile.through} | ranks among NHL ${nhlSnapshot.group}`)}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">
                    No recorded NHL appearances for this regular season.
                  </p>
                )}
                <section
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                  aria-label="Current GSHL contract"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Current GSHL contract
                  </h3>
                  {profile.contractsLoading ? (
                    <p role="status">Loading contract...</p>
                  ) : profile.currentContract ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <div className="flex items-center gap-2">
                        <PlayerTeamLogo
                          src={profile.currentTeam?.logoUrl}
                          name={profile.currentTeam?.name ?? "Team unavailable"}
                        />
                        <strong>
                          {profile.currentTeam?.name ?? "Team unavailable"}
                        </strong>
                      </div>
                      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {[
                          [
                            "Salary",
                            formatMoney(profile.currentContract.contractSalary),
                          ],
                          [
                            "Cap hit",
                            formatMoney(profile.currentContract.capHit),
                          ],
                          [
                            "Term",
                            profile.currentContract.contractLength == null
                              ? "-"
                              : profile.currentContract.contractLength + " yr",
                          ],
                          [
                            "Expires",
                            normalizeDateOnlyValue(
                              profile.currentContract.expiryDate,
                            ),
                          ],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-xs text-slate-500">{label}</dt>
                            <dd className="font-medium">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ) : (
                    <p className="text-sm">No current contract recorded.</p>
                  )}
                </section>
                {gshlSnapshot?.rating && (
                  <p className="border-t pt-2 text-xs text-slate-600">
                    GSHL rating{" "}
                    <strong>
                      {formatPlayerProfileStat(gshlSnapshot.rating.value, 1)}
                    </strong>
                    {" | "}#{gshlSnapshot.rating.rank} of{" "}
                    {gshlSnapshot.rating.count} rated {gshlSnapshot.group}
                  </p>
                )}
              </>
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
                seasons={profile.seasons}
                playerId={playerId}
                goalie={player.posGroup === "G"}
              />
            )}
            {tab === "nhl" && (
              <>
                {" "}
                <PlayerNhlDetails
                  ratings={profile.nhlSeasonRatings}
                  data={profile.nhlStats.data}
                  loading={profile.nhlStats.isLoading}
                  error={profile.nhlStats.error}
                />
                <section>
                  <h3 className="font-semibold">Current player details</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    {[
                      [
                        "Overall rating",
                        formatPlayerProfileStat(player.overallRating, 1),
                      ],
                      ["NHL salary", formatMoney(player.nhlSalary)],
                      ["NHL cap hit", formatMoney(player.nhlCapHit)],
                      ["Contract expiry", player.nhlExpiryYear ?? "\u2014"],
                    ].map(([name, value]) => (
                      <div key={name}>
                        <dt className="text-slate-500">{name}</dt>
                        <dd className="font-semibold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </>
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
