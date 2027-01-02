"use client";

import { MatchupRankBadge, MatchupRanksContext } from "./MatchupRankBadge";
import { usePowerRankingsPreview } from "@gshl-hooks/main/usePowerRankings";
import { useMatchupRecords } from "@gshl-hooks/main/useMatchupRecords";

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
import { ArrowLeftIcon, Columns2 } from "lucide-react";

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
          <div className="space-y-3 sm:space-y-4">
            <MatchupHeroHeader
              details={details}
              records={records}
              categories={categoryResults}
              scores={matchupScore}
              isComplete={isComplete}
              updatedAt={latestMatchupStatsUpdatedAt(
                details.teamStatsUpdatedAt,
              )}
            />
            {isComplete ? (
              <StarsCard
                stars={stars}
                profileContext={{
                  seasonId: details.matchup.seasonId,
                  weekId: details.matchup.weekId,
                  weekLabel: `Week ${details.week?.weekNum ?? "?"}`,
                }}
              />
            ) : null}
            <MatchupNHLGames details={details} />
          </div>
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
