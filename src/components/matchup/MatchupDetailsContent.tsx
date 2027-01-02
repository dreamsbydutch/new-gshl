"use client";

import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { MatchupRankBadge, MatchupRanksContext } from "./MatchupRankBadge";
import { usePowerRankingsPreview } from "@gshl-hooks/main/usePowerRankings";
import { useTeams } from "@gshl-hooks/main/useTeam";
import { useMatchupRecords } from "@gshl-hooks/main/useMatchupRecords";

import { PerformanceRecordBadge } from "./PerformanceRecordBadge";
import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import { MatchupSkeleton } from "@gshl-skeletons";
import {
  lighten,
  readableText,
  useAuthSession,
  useMatchupContextNavigation,
  useMatchupDetails,
  useTeamColor,
} from "@gshl-hooks";
import type {
  CategoryResult,
  MatchupDetailsContentProps,
  MatchupDetailsTeam,
} from "@gshl-types";
import {
  buildCategoryResults,
  formatMatchupPlayerName,
  getStarPlayers,
  isMatchupDetailsComplete,
  resolveMatchupCategories,
  resolveMatchupScore,
  toStatNumber,
} from "@gshl-utils";
import { canShareOwnerContent } from "@gshl-utils/features/whatsapp-share";
import { latestMatchupStatsUpdatedAt } from "@gshl-utils/features/matchup-details";
import { buildMatchupWhatsAppShareMessage } from "@gshl-utils/features/whatsapp-messages";
import { StarsCard } from "./StarsCard";
import { MatchupHeroHeader } from "./MatchupHeroHeader";
import { WeekMatchupScroller } from "./WeekMatchupScroller";
import { PlayerStatsTable } from "./PlayerStatsTable";
import { MatchupNHLGames } from "./MatchupNHLGames";
import { useMatchupActivity } from "@gshl-hooks/features/useMatchupActivity";
import { useMatchupNHLGames } from "@gshl-hooks/features/useMatchupNHLGames";
import { MatchupTodayValue } from "./MatchupTodaySummary";
import { MatchupPlayersToWatch } from "./MatchupPlayersToWatch";
import { ArrowLeftIcon, Columns2 } from "lucide-react";
import type {
  CategoryResultsCardProps,
  MatchupSummaryLayoutProps,
} from "@gshl-lib/types/matchup-props";

function CategoryResultsCard({
  records,
  title,
  scores,
  updatedAt,
  categories: sourceCategories,
  homeTeam,
  awayTeam,
  details,
}: CategoryResultsCardProps) {
  const categories = groupStats(sourceCategories, (c) => c.label);
  const activity = useMatchupActivity(details);
  const { data: hosts, isLoading: venueLoading } = useTeams({
    teamId: details.matchup.homeTeamId,
    enabled: Boolean(details.matchup.homeTeamId),
  });
  const host = hosts[0];
  const hostName = host?.name ?? homeTeam?.name;
  const venue =
    host?.arenaName ?? (hostName ? hostName + " Arena" : "Venue TBD");

  const awayLabel = awayTeam?.abbr ?? awayTeam?.name ?? "Away";
  const homeLabel = homeTeam?.abbr ?? homeTeam?.name ?? "Home";
  const outcomeFor = (
    category: CategoryResult,
    side: "away" | "home",
  ): "Win" | "Loss" | "Tie" => {
    if (category.winner === "tie") return "Tie";
    return category.winner === side ? "Win" : "Loss";
  };
  const valueClassFor = (category: CategoryResult, side: "away" | "home") => {
    const outcome = outcomeFor(category, side);
    if (outcome === "Win") return "font-semibold text-emerald-700";
    if (outcome === "Tie") return "font-medium text-slate-700";
    return "text-slate-500";
  };

  const categoryValue = (category: CategoryResult, side: "away" | "home") => {
    const value = side === "away" ? category.awayValue : category.homeValue;
    return (
      <>
        {value}
        <MatchupTodayValue
          activity={activity}
          categories={details.season?.categories}
          stat={category.key}
          side={side}
        />
        <PerformanceRecordBadge
          records={records}
          entityId={details.teams[side]?.id ?? ""}
          value={value}
          stat={category.key}
        />
        <span className="sr-only">, {outcomeFor(category, side)}</span>
      </>
    );
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm sm:rounded-2xl sm:p-4 lg:mx-auto lg:w-full lg:max-w-5xl lg:p-2">
      <h2 className="sr-only">{title}</h2>
      <div className="overflow-hidden lg:hidden">
        <table className="w-full table-fixed border-collapse text-xs sm:text-sm">
          <caption className="sr-only">
            {awayLabel} (away) and {homeLabel} (home) matchup category
            comparison
          </caption>
          <colgroup>
            <col className="w-2/5" />
            <col className="w-1/5" />
            <col className="w-2/5" />
          </colgroup>
          <thead className="bg-slate-50">
            <tr>
              {(["away", "category", "home"] as const).map((side) => {
                if (side === "category") {
                  return (
                    <th key={side} scope="col">
                      <span
                        aria-hidden="true"
                        className="font-oswald text-lg font-normal text-slate-800 sm:text-2xl"
                      >
                        @
                      </span>
                      <span className="sr-only">Category</span>
                    </th>
                  );
                }
                const team = side === "away" ? awayTeam : homeTeam;
                const label = side === "away" ? awayLabel : homeLabel;
                return (
                  <th key={side} scope="col" className="px-2 py-2 text-center">
                    <div
                      className={`flex min-h-[69px] min-w-0 items-center justify-center gap-1.5 sm:min-h-[79px] sm:gap-2 ${side === "home" ? "flex-row-reverse" : ""}`}
                    >
                      {team?.logoUrl ? (
                        <MatchupRankBadge teamId={team.id}>
                          <Image
                            src={team.logoUrl}
                            alt=""
                            width={64}
                            height={64}
                            className="h-12 w-12 shrink-0 object-contain sm:h-16 sm:w-16"
                          />
                        </MatchupRankBadge>
                      ) : null}
                      <div className="min-w-0">
                        <div
                          className="truncate font-semibold text-slate-700"
                          title={team?.name ?? label}
                        >
                          {label}
                        </div>
                        <div className="mt-1 font-oswald text-2xl font-normal leading-none text-slate-900 sm:text-3xl">
                          {scores[side]}
                        </div>
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {categories.length === 0 ? (
              <tr>
                <td
                  colSpan={3}
                  className="px-4 py-6 text-center text-sm text-slate-500"
                >
                  No category data available yet.
                </td>
              </tr>
            ) : null}
            {categories.map((category) => (
              <tr
                data-stat-group={statGroup(category.label)}
                key={category.key}
                className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/50"
              >
                <td
                  className={`px-2 py-1.5 text-center tabular-nums ${valueClassFor(category, "away")}`}
                >
                  {categoryValue(category, "away")}
                </td>
                <th
                  scope="row"
                  className="px-1 py-1.5 text-center text-[10px] font-semibold text-slate-600 sm:text-xs"
                >
                  <span className="inline-block rounded bg-slate-100 px-2 py-1">
                    {category.label}
                  </span>
                </th>
                <td
                  className={`px-2 py-1.5 text-center tabular-nums ${valueClassFor(category, "home")}`}
                >
                  {categoryValue(category, "home")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-center text-sm tabular-nums">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Team
              </th>
              {categories.map((category) => (
                <th
                  data-stat-group={statGroup(category.label)}
                  key={category.key}
                  scope="col"
                  className="px-3 py-2"
                >
                  {category.label}
                </th>
              ))}
              <th data-stat-group="game" scope="col" className="px-3 py-2">
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {(["away", "home"] as const).map((side) => {
              const team = details.teams[side];
              return (
                <tr key={side} className="border-t border-slate-200">
                  <th
                    scope="row"
                    className="min-w-[10.5rem] px-3 py-2 text-left"
                  >
                    <div className="flex items-center gap-2">
                      {team?.logoUrl && (
                        <MatchupRankBadge teamId={team.id}>
                          <Image
                            src={team.logoUrl}
                            alt=""
                            width={28}
                            height={28}
                            className="h-7 w-7 shrink-0 object-contain"
                          />
                        </MatchupRankBadge>
                      )}
                      <span className="leading-tight">
                        {team?.name ?? side}
                      </span>
                    </div>
                  </th>
                  {categories.map((category) => (
                    <td
                      data-stat-group={statGroup(category.label)}
                      key={category.key}
                      className={
                        category.winner === side
                          ? "bg-sky-50 px-3 py-2 font-bold text-slate-900"
                          : "px-3 py-2 text-slate-600"
                      }
                    >
                      {categoryValue(category, side)}
                    </td>
                  ))}
                  <td
                    data-stat-group="game"
                    className="bg-slate-50 px-3 py-2 text-lg font-bold"
                  >
                    {scores[side]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!categories.length && (
          <p className="py-2 text-center text-sm text-slate-500">
            No category data available yet.
          </p>
        )}
      </div>
      <div className="border-t border-slate-200 px-2 py-1 text-center text-xs text-slate-600">
        {!venueLoading && (
          <span className="inline-block font-medium text-slate-700">
            <span className="sr-only">Venue: </span>
            {venue}
          </span>
        )}
        {updatedAt ? (
          <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-slate-500">
            Data last updated{" "}
            {new Intl.DateTimeFormat("en-CA", {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
              timeZone: "America/Toronto",
              timeZoneName: "short",
            }).format(updatedAt)}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function MatchupSummaryLayout({
  details,
  categoryPanel,
}: MatchupSummaryLayoutProps) {
  const games = useMatchupNHLGames(details);

  if (!games.isActive) {
    return (
      <>
        {categoryPanel}
        <div className="mt-3 sm:mt-6">
          <MatchupNHLGames details={details} />
        </div>
      </>
    );
  }

  return (
    <div className="grid gap-3 sm:gap-6 md:grid-cols-[minmax(0,1fr)_min(42%,24rem)] md:items-start md:gap-4">
      {categoryPanel}
      <MatchupNHLGames details={details} showActivePreview={false} />
      <MatchupPlayersToWatch
        details={details}
        previewOnly
        className="md:col-span-2"
      />
    </div>
  );
}

export function MatchupDetailsContent({
  matchupId,
}: MatchupDetailsContentProps) {
  const { session } = useAuthSession();
  const matchupQuery = useMatchupDetails(matchupId);
  const details = matchupQuery.data;
  const matchup = details?.matchup ?? null;
  const season = details?.season ?? null;
  const { data: powerRankings } = usePowerRankingsPreview(
    matchup?.seasonId,
    8,
    matchup?.weekId,
  );
  const week = details?.week ?? null;
  const comparison = useMatchupRecords(
    matchupId,
    week?.startDate,
    week?.endDate,
  );
  const { records } = comparison;
  const isComplete = isMatchupDetailsComplete(matchup, week);
  const homeTeam = details?.teams.home ?? null;
  const awayTeam = details?.teams.away ?? null;
  const homeTeamStats = details?.teamStats.home ?? null;
  const awayTeamStats = details?.teamStats.away ?? null;
  const matchupNavigation = useMatchupContextNavigation(
    matchup?.seasonId ?? "",
    matchup?.weekId ?? "",
  );
  const teamLookup = useMemo(() => {
    return new Map(
      [homeTeam, awayTeam]
        .filter((team): team is MatchupDetailsTeam => Boolean(team))
        .map((team) => [String(team.id), team]),
    );
  }, [awayTeam, homeTeam]);
  const selectedSide = matchupNavigation.selectedSide;

  const { teamColor: awayTeamColor } = useTeamColor(awayTeam?.logoUrl);
  const { teamColor: homeTeamColor } = useTeamColor(homeTeam?.logoUrl);

  const matchupCategories = useMemo(
    () => resolveMatchupCategories(season?.categories),
    [season?.categories],
  );

  const categoryResults = useMemo<CategoryResult[]>(() => {
    if (!homeTeamStats || !awayTeamStats) return [];

    return buildCategoryResults(
      homeTeamStats,
      awayTeamStats,
      matchupCategories,
    );
  }, [awayTeamStats, homeTeamStats, matchupCategories]);

  const matchupScore = resolveMatchupScore(matchup, categoryResults);

  const homePlayers = useMemo(() => {
    const players = details?.players.home ?? [];

    return [...players].sort((left, right) => {
      const ratingDelta =
        toStatNumber(right.Rating) - toStatNumber(left.Rating);
      if (ratingDelta !== 0) return ratingDelta;
      return formatMatchupPlayerName(left).localeCompare(
        formatMatchupPlayerName(right),
      );
    });
  }, [details?.players.home]);

  const awayPlayers = useMemo(() => {
    const players = details?.players.away ?? [];

    return [...players].sort((left, right) => {
      const ratingDelta =
        toStatNumber(right.Rating) - toStatNumber(left.Rating);
      if (ratingDelta !== 0) return ratingDelta;
      return formatMatchupPlayerName(left).localeCompare(
        formatMatchupPlayerName(right),
      );
    });
  }, [details?.players.away]);

  const stars = useMemo(
    () => getStarPlayers([...awayPlayers, ...homePlayers], teamLookup),
    [awayPlayers, homePlayers, teamLookup],
  );
  const matchupShareMessage = buildMatchupWhatsAppShareMessage({
    awayTeam: {
      name: awayTeam?.name ?? "Away team",
      score: matchupScore.away,
      isWinner: matchup?.awayWin === true,
    },
    homeTeam: {
      name: homeTeam?.name ?? "Home team",
      score: matchupScore.home,
      isWinner: matchup?.homeWin === true,
    },
    isComplete,
    isTie: matchup?.tie === true,
    stars,
  });

  const [compareBoth, setCompareBoth] = useState(false);
  const selectedTeam = selectedSide === "away" ? awayTeam : homeTeam;
  const selectedPlayers = selectedSide === "away" ? awayPlayers : homePlayers;

  if (matchupQuery.isLoading) {
    return <MatchupSkeleton />;
  }

  if (matchupQuery.error) {
    return (
      <main
        aria-labelledby="matchup-error-heading"
        className="mx-auto max-w-3xl px-4 py-10"
      >
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
          <h1 id="matchup-error-heading" className="text-xl font-bold">
            Matchup unavailable
          </h1>
          <p className="mt-2">Couldn&apos;t load this matchup right now.</p>
        </div>
      </main>
    );
  }

  if (!matchup) {
    return (
      <main
        aria-labelledby="matchup-not-found-heading"
        className="mx-auto max-w-3xl px-4 py-10"
      >
        <div className="border-y border-slate-200 py-6 text-slate-600">
          <h1
            id="matchup-not-found-heading"
            className="text-xl font-bold text-slate-900"
          >
            Matchup not found
          </h1>
          <p className="mt-2">Matchup details were not found for this week.</p>
        </div>
      </main>
    );
  }

  return (
    <MatchupRanksContext.Provider
      value={
        new Map(
          powerRankings?.entries.map((entry) => [entry.team.id, entry.rank]),
        )
      }
    >
      <main
        aria-labelledby="matchup-page-heading"
        className={`mx-auto px-2 py-3 sm:px-4 sm:py-5 ${compareBoth ? "max-w-6xl xl:max-w-[96rem]" : "max-w-6xl"}`}
      >
        <h1 id="matchup-page-heading" className="sr-only">
          {awayTeam?.name ?? "Away team"} at {homeTeam?.name ?? "Home team"}
        </h1>
        {comparison.available && (
          <div className="mb-2 flex items-center justify-end gap-2 text-xs">
            <span role="status">
              {comparison.loading
                ? "Comparing records..."
                : comparison.error
                  ? "Comparison unavailable"
                  : records && !records.badges.length
                    ? "No records matched"
                    : ""}
            </span>
            <button
              type="button"
              className="min-h-11 rounded-full border bg-white px-3"
              aria-pressed={comparison.enabled}
              onClick={comparison.toggle}
            >
              {comparison.error
                ? "Retry comparison"
                : comparison.enabled
                  ? "Hide records"
                  : "Compare records"}
            </button>
          </div>
        )}
        <div className="mb-3 flex items-center justify-between gap-2 sm:mb-6">
          <Link
            href={matchupNavigation.backHref}
            aria-label={matchupNavigation.backLabel}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 underline-offset-4 shadow-sm hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 lg:text-sm"
          >
            <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
            <span className="hidden lg:inline">
              {matchupNavigation.backLabel}
            </span>
          </Link>
          <WeekMatchupScroller
            seasonId={matchup.seasonId}
            weekId={matchup.weekId}
            matchupId={matchupId}
          />
          {canShareOwnerContent(session?.user.role) ? (
            <WhatsAppShareButton
              message={matchupShareMessage}
              path={`/matchup/${encodeURIComponent(matchupId)}`}
              label=""
              ariaLabel="Share matchup to WhatsApp"
              className="h-11 w-11 shrink-0 !px-0"
            />
          ) : null}
        </div>

        {details ? (
          <>
            <MatchupHeroHeader
              details={details}
              categories={categoryResults}
              scores={matchupScore}
              isComplete={isComplete}
              updatedAt={latestMatchupStatsUpdatedAt(
                details.teamStatsUpdatedAt,
              )}
            />
            <MatchupSummaryLayout
              details={details}
              categoryPanel={
                <div className="space-y-2 sm:space-y-4">
                  <CategoryResultsCard
                    records={records}
                    details={details}
                    title="Matchup Breakdown"
                    scores={matchupScore}
                    updatedAt={latestMatchupStatsUpdatedAt(
                      details.teamStatsUpdatedAt,
                    )}
                    categories={categoryResults}
                    homeTeam={homeTeam}
                    awayTeam={awayTeam}
                  />
                  {isComplete ? (
                    <StarsCard
                      stars={stars}
                      profileContext={
                        details
                          ? {
                              seasonId: details.matchup.seasonId,
                              weekId: details.matchup.weekId,
                              weekLabel: `Week ${details.week?.weekNum ?? "?"}`,
                            }
                          : undefined
                      }
                    />
                  ) : null}
                </div>
              }
            />
          </>
        ) : (
          <div className="space-y-2 sm:space-y-4">
            {isComplete ? <StarsCard stars={stars} /> : null}
          </div>
        )}

        <section className="mt-3 space-y-2 sm:mt-6 sm:space-y-4">
          <div className="hidden items-center justify-end xl:flex">
            <button
              type="button"
              aria-pressed={compareBoth}
              onClick={() => setCompareBoth((current) => !current)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none ${compareBoth ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950"}`}
            >
              <Columns2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {compareBoth ? "Comparing both teams" : "Compare both teams"}
              </span>
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div
              role="tablist"
              aria-label="Select a team for player statistics"
              className="grid grid-cols-2"
            >
              {[
                { side: "away" as const, team: awayTeam, label: "Away Team" },
                { side: "home" as const, team: homeTeam, label: "Home Team" },
              ].map(({ side, team, label }) => {
                const isSelected = compareBoth || selectedSide === side;
                const isActiveTab = selectedSide === side;
                const teamColor =
                  side === "away" ? awayTeamColor : homeTeamColor;
                const base = teamColor ? lighten(teamColor, 0.82) : "#f8fafc";
                const textColor = readableText(base);
                const accent = teamColor ?? "#cbd5e1";

                return (
                  <button
                    key={side}
                    id={`matchup-${side}-players-tab`}
                    type="button"
                    role="tab"
                    aria-controls="matchup-player-statistics-panel"
                    aria-selected={isActiveTab}
                    tabIndex={isActiveTab ? 0 : -1}
                    onClick={() => {
                      setCompareBoth(false);
                      matchupNavigation.selectSide(side);
                    }}
                    onKeyDown={(event) => {
                      const nextSide =
                        event.key === "ArrowLeft" || event.key === "Home"
                          ? "away"
                          : event.key === "ArrowRight" || event.key === "End"
                            ? "home"
                            : null;
                      if (!nextSide) return;
                      event.preventDefault();
                      matchupNavigation.selectSide(nextSide);
                      document
                        .getElementById(`matchup-${nextSide}-players-tab`)
                        ?.focus({ preventScroll: true });
                    }}
                    className={[
                      "relative flex min-h-12 min-w-0 items-center justify-center gap-1.5 px-2 py-2 text-left transition-all sm:min-h-24 sm:gap-4 sm:px-4 sm:py-5",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400",
                      side === "away" ? "border-r border-slate-200" : "",
                    ].join(" ")}
                    style={{
                      backgroundColor: base,
                      color: textColor,
                      borderColor: accent,
                      opacity: isSelected ? 1 : 0.68,
                      transform: isSelected ? "translateY(-1px)" : "none",
                      boxShadow: isSelected
                        ? `inset 0 0 0 3px ${accent}, 0 12px 24px -18px ${accent}`
                        : `inset 0 0 0 1px ${accent}33`,
                    }}
                  >
                    {team?.logoUrl ? (
                      <MatchupRankBadge teamId={team.id}>
                        <Image
                          src={team.logoUrl}
                          alt={team.name ?? label}
                          width={48}
                          height={48}
                          className="h-7 w-7 shrink-0 object-contain sm:h-12 sm:w-12"
                          style={{
                            filter: isSelected ? "none" : "grayscale(0.15)",
                          }}
                        />
                      </MatchupRankBadge>
                    ) : (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/50 text-[10px] font-semibold sm:h-12 sm:w-12 sm:text-sm">
                        {team?.abbr?.slice(0, 3) ?? "?"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-oswald text-sm leading-none sm:text-2xl">
                        {team?.name ?? label}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {compareBoth ? (
            <div className="hidden gap-4 xl:grid xl:grid-cols-2">
              <div className="min-w-0">
                <PlayerStatsTable
                  matchup={matchup}
                  week={week}
                  records={records}
                  team={awayTeam}
                  headline={awayTeam?.name ?? "Away Team"}
                  nhlTeams={details?.nhlTeams ?? []}
                  players={awayPlayers}
                  opponentDays={details?.playerDays?.home ?? []}
                  playerDays={details?.playerDays?.away ?? []}
                  currentRoster={details?.currentRosters?.away}
                  seasonCategories={season?.categories}
                />
              </div>
              <div className="min-w-0">
                <PlayerStatsTable
                  matchup={matchup}
                  week={week}
                  records={records}
                  team={homeTeam}
                  headline={homeTeam?.name ?? "Home Team"}
                  nhlTeams={details?.nhlTeams ?? []}
                  players={homePlayers}
                  opponentDays={details?.playerDays?.away ?? []}
                  playerDays={details?.playerDays?.home ?? []}
                  currentRoster={details?.currentRosters?.home}
                  seasonCategories={season?.categories}
                />
              </div>
            </div>
          ) : null}

          <div
            id="matchup-player-statistics-panel"
            role="tabpanel"
            aria-labelledby={`matchup-${selectedSide}-players-tab`}
            className={compareBoth ? "xl:hidden" : undefined}
          >
            <PlayerStatsTable
              matchup={matchup}
              week={week}
              records={records}
              team={selectedTeam}
              nhlTeams={details?.nhlTeams ?? []}
              players={selectedPlayers}
              opponentDays={
                details?.playerDays?.[
                  selectedSide === "away" ? "home" : "away"
                ] ?? []
              }
              playerDays={details?.playerDays?.[selectedSide] ?? []}
              currentRoster={details?.currentRosters?.[selectedSide]}
              seasonCategories={season?.categories}
            />
          </div>
        </section>
      </main>
    </MatchupRanksContext.Provider>
  );
}
