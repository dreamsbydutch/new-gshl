"use client";

import { RATING_NAMES } from "@gshl-utils/domain/rating-names";
import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { formatMoney } from "@gshl-utils/core/format";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import { Banknote } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import type { PlayerProfileStatLine } from "@gshl-lib/types/player-profile";
import { usePlayerProfile } from "@gshl-hooks/features/usePlayerProfile";
import { gshlPerformanceRating } from "@gshl-utils/domain/gshl-performance-rating";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerGshlHistory } from "./PlayerGshlHistory";
import { PlayerTransactionList } from "./PlayerTransactionList";
import { PlayerNhlDetails } from "./PlayerNhlDetails";
import dynamic from "next/dynamic";
import { PlayerNewsNotes } from "./PlayerNewsNotes";
import { PlayerRecentNews } from "./PlayerRecentNews";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import { WeeklyRatingChart } from "./WeeklyRatingChart";
import { RatingLegend } from "../team/roster/RatingLegend";
import { GameLogBoundary, PlayerGameLog } from "./PlayerGameLog";
import { PlayerProfileHeader } from "./PlayerProfileHeader";
import { PlayerInternationalHistory } from "./PlayerInternationalHistory";

const PlayerHockeyRatings = dynamic(
  () => import("./PlayerHockeyRatings").then((m) => m.PlayerHockeyRatings),
  { loading: () => <p role="status">Loading hockey ratings&hellip;</p> },
);

function PlayerMoneyCard({
  title,
  salary,
  team,
  details,
}: {
  title: string;
  salary: string;
  team?: { name?: string | null; logoUrl?: string | null };
  details: [string, string | null | undefined][];
}) {
  const visible = details.filter(
    ([, value]) => value && value !== "-" && value !== "\u2014",
  );
  if (salary === "-" && !team?.name && !visible.length) return null;
  return (
    <section
      aria-label={title}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-emerald-800 bg-gradient-to-r from-slate-950 to-emerald-950 px-4 py-3 text-white"
    >
      <div className="flex items-center gap-3">
        <span className="rounded-lg border border-emerald-300/30 bg-emerald-300/10 p-2 text-emerald-200">
          <Banknote aria-hidden="true" size={24} />
        </span>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
            {title}
          </h3>
          {salary !== "-" && (
            <p className="text-xl font-bold tabular-nums">
              <span className="sr-only">GSHL salary </span>
              {salary}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {team?.name && (
          <div className="flex items-center gap-2 text-sm font-semibold">
            <PlayerTeamLogo src={team.logoUrl} name={team.name} size={28} />
            {team.name}
          </div>
        )}
        {visible.length > 0 && (
          <dl className="flex flex-wrap gap-3">
            {visible.map(([label, value]) => (
              <div key={label} className="border-l border-emerald-200/30 pl-3">
                <dt className="text-xs text-emerald-100">{label}</dt>
                <dd className="text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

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
  const columns = groupStats(
    [...(goalie ? goalieColumns : skaterColumns)],
    (key) => key,
  );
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
              <th
                data-stat-group={statGroup(column)}
                scope="col"
                className="p-3"
                key={column}
              >
                {column === "PM" ? "+/−" : column}
              </th>
            ))}
            <th data-stat-group="rating" scope="col" className="p-3">
              GSHL Grade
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
                <td
                  data-stat-group={statGroup(column)}
                  className="p-3 tabular-nums"
                  key={column}
                >
                  {formatPlayerProfileStat(
                    stats[column],
                    column === "SVP" ? 3 : column === "GAA" ? 2 : 0,
                  )}
                </td>
              ))}
              <td data-stat-group="rating" className="p-3 tabular-nums">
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
  const profile = usePlayerProfile(playerId, context, tab, showRanks);
  const { player, seasonId, nhlSnapshot } = profile;
  const categories = groupStats(
    (nhlSnapshot?.categories ?? []).map((category, index) => ({
      ...category,
      metricIndex: index + 1,
    })),
    (c) => c.field,
  );
  const metricsInOrder = [
    { field: "GP", metricIndex: 0, precision: 0 },
    ...categories,
  ];
  const contextual = context.weekId && seasonId === context.seasonId;
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "games", label: "Game Logs" },
    { id: "history", label: "GSHL Stats" },
    { id: "nhl", label: "NHL Stats" },
    { id: "international", label: "International" },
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
            {tab === "overview" && profile.currentContract && (
              <div className="md:w-fit md:max-w-full">
                <PlayerMoneyCard
                  title="Current GSHL contract"
                  salary={formatMoney(profile.currentContract.contractSalary)}
                  team={profile.currentTeam}
                  details={[
                    [
                      "Years remaining",
                      profile.remainingContractYears?.toString(),
                    ],
                    [
                      "Expires",
                      normalizeDateOnlyValue(
                        profile.currentContract.expiryDate,
                      ),
                    ],
                  ]}
                />
              </div>
            )}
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
                            <th data-stat-group="rating" scope="col">
                              Grade
                            </th>
                            {showRanks && (
                              <th scope="col">{nhlSnapshot.position} rank</th>
                            )}
                            <th data-stat-group="usage" scope="col">
                              GP
                            </th>
                            {categories.map((c) => (
                              <th
                                data-stat-group={statGroup(c.field)}
                                scope="col"
                                key={c.field}
                              >
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {profile.rows.map(
                            ({ label, played, rating, ratingLabel, metrics }) => {
                              const tier = playerRatingTier(
                                showRanks ? rating?.rank : undefined,
                                nhlSnapshot.position === "TEAM"
                                  ? "overall"
                                  : nhlSnapshot.position,
                              );
                              return (
                                <tr key={label} className="border-t">
                                  <th scope="row" className="text-left">
                                    {label}
                                  </th>
                                  <td
                                    data-stat-group="rating"
                                    className={`font-semibold ${tier?.subtle ?? ""}`}
                                    title={tier?.range}
                                  >
                                    {formatPlayerProfileStat(rating?.value, 1)}
                                    <span className="block font-normal text-slate-500">
                                      {ratingLabel}
                                    </span>
                                  </td>
                                  {showRanks && (
                                    <td
                                      className={tier?.subtle}
                                      title={
                                        rating?.rank === null
                                          ? "Too few games to rank"
                                          : tier?.range
                                      }
                                    >
                                      {rating?.rank != null
                                        ? `#${rating.rank}`
                                        : "\u2014"}
                                    </td>
                                  )}
                                  {metricsInOrder.map(
                                    ({ field, metricIndex: i, precision }) => {
                                      const metric = metrics[i];
                                      return (
                                        <td
                                          data-stat-group={statGroup(field)}
                                          key={i}
                                        >
                                          {formatPlayerProfileStat(
                                            metric?.value ??
                                              (played === false && i === 0
                                                ? 0
                                                : null),
                                            precision,
                                          )}
                                          {showRanks &&
                                            metric?.rank != null && (
                                              <small
                                                className="block text-slate-500"
                                                aria-label={`Rank ${metric.rank} of ${metric.count}`}
                                              >
                                                #{metric.rank}/{metric.count}
                                              </small>
                                            )}
                                        </td>
                                      );
                                    },
                                  )}
                                </tr>
                              );
                            },
                          )}
                        </tbody>
                      </table>
                    </div>
                    <RatingLegend />
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={showRanks}
                        onChange={(event) => setShowRanks(event.target.checked)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="relative h-5 w-9 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-slate-900 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600 peer-focus-visible:ring-offset-2"
                      />
                      Compare NHL ranks
                    </label>
                    {profile.trendAvailable &&
                      profile.periodUrl &&
                      profile.trendStartDate &&
                      profile.trendEndDate && (
                        <WeeklyRatingChart
                          key={profile.periodUrl}
                          periodUrl={profile.periodUrl}
                          through={profile.through}
                          trendStartDate={profile.trendStartDate}
                          trendEndDate={profile.trendEndDate}
                        />
                      )}
                    {(profile.recentError ?? profile.recentLoading) && (
                      <p className="text-xs text-slate-500" role="status">
                        {profile.recentError ?? "Loading recent games..."}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500">
                    No recorded NHL appearances for this regular season.
                  </p>
                )}
              </>
            )}
            {tab === "international" && (
              <PlayerInternationalHistory {...profile.international} />
            )}
            {tab === "news" && (
              <div className="space-y-8">
                <PlayerNewsNotes playerId={playerId} />
                <PlayerRecentNews nhlApiId={player.nhlApiId} />
              </div>
            )}
            {tab === "games" && (
              <GameLogBoundary key={playerId}>
                <PlayerGameLog
                  playerId={playerId}
                  nhlApiId={player.nhlApiId}
                  goalie={player.posGroup === "G"}
                  seasons={profile.seasons}
                />
              </GameLogBoundary>
            )}
            {tab === "history" && (
              <div className="space-y-5">
                <PlayerGshlHistory
                  seasons={profile.seasons}
                  playerId={playerId}
                  goalie={player.posGroup === "G"}
                />
                <PlayerTransactionList
                  key={playerId}
                  seasons={profile.seasons}
                  playerId={playerId}
                  initialSeasonId={seasonId}
                />
              </div>
            )}
            {tab === "nhl" && (
              <>
                {" "}
                {Number(player.nhlApiId) > 0 && (
                  <PlayerHockeyRatings
                    key={"ratings:" + playerId}
                    nhlPlayerId={Number(player.nhlApiId)}
                  />
                )}
                <PlayerNhlDetails
                  key={playerId}
                  ratings={profile.nhlSeasonRatings}
                  inProgressSeasonId={profile.inProgressNhlSeasonId}
                  data={profile.nhlStats.data}
                  loading={profile.nhlStats.isLoading}
                  error={profile.nhlStats.error}
                />
                <PlayerMoneyCard
                  title="GSHL valuation"
                  salary={formatMoney(player.salary)}
                  details={[
                    [
                      RATING_NAMES.overall.label,
                      formatPlayerProfileStat(player.currentRating, 1),
                    ],
                    [
                      RATING_NAMES.contractValue.label,
                      formatPlayerProfileStat(player.overallRating, 1),
                    ],
                  ]}
                />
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
