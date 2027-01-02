"use client";

import Image from "next/image";
import { useMatchupActivity } from "@gshl-hooks/features/useMatchupActivity";
import { useMatchupNHLGames } from "@gshl-hooks/features/useMatchupNHLGames";
import { useInjuryReport } from "@gshl-hooks/main/useInjuryReport";
import { useTeams } from "@gshl-hooks/main/useTeam";
import type { CategoryResult } from "@gshl-types";
import type { MatchupHeroHeaderProps } from "@gshl-lib/types/matchup-props";
import { resolveTeamJerseyUrl } from "@gshl-utils";
import { buildMatchupPulse } from "@gshl-utils/features/matchup-pulse";
import { groupStats, statGroup } from "@gshl-utils/features/stat-sections";
import { MatchupRankBadge } from "./MatchupRankBadge";
import { MatchupTodayValue } from "./MatchupTodaySummary";
import { PerformanceRecordBadge } from "./PerformanceRecordBadge";

export function MatchupHeroHeader({
  details,
  records,
  categories: sourceCategories,
  scores,
  isComplete,
  updatedAt,
}: MatchupHeroHeaderProps) {
  const schedule = useMatchupNHLGames(details);
  const activity = useMatchupActivity(details);
  const injuryReport = useInjuryReport();
  const injuries = injuryReport.data?.injuries ?? [];

  const { data: hosts } = useTeams({
    teamId: details.matchup.homeTeamId,
    enabled: Boolean(details.matchup.homeTeamId),
  });

  const categories = groupStats(sourceCategories, (c) => c.label);
  const awayTeam = details.teams.away;
  const homeTeam = details.teams.home;
  const awayLabel = awayTeam?.abbr ?? awayTeam?.name ?? "Away";
  const homeLabel = homeTeam?.abbr ?? homeTeam?.name ?? "Home";

  const host = hosts[0];
  const venue =
    host?.arenaName ?? (homeTeam?.name ? `${homeTeam.name} Arena` : null);

  const pulse = buildMatchupPulse({
    details,
    categories: sourceCategories,
    scores,
    isComplete,
    isActive: schedule.isActive,
    isUpcoming: schedule.isUpcoming,
    todayRows: schedule.rows,
    injuries,
    injuriesLoaded: Boolean(injuryReport.data),
  });

  const awayJerseyUrl = resolveTeamJerseyUrl(awayTeam, "away");
  const homeJerseyUrl = resolveTeamJerseyUrl(homeTeam, "home");

  const statusTone =
    pulse.statusLabel === "Live Now"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : pulse.statusLabel === "In Play"
        ? "bg-sky-50 text-sky-700 border-sky-200"
        : "bg-slate-100 text-slate-600 border-slate-200";

  const goaliesInPlay = [
    ...pulse.awayToday.goalieNames.map((name) => ({
      name,
      abbr: awayTeam?.abbr ?? "AWY",
    })),
    ...pulse.homeToday.goalieNames.map((name) => ({
      name,
      abbr: homeTeam?.abbr ?? "HME",
    })),
  ];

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

  const sides = [
    {
      side: "away" as const,
      badge: "Away",
      team: awayTeam,
      jerseyUrl: awayJerseyUrl,
      score: scores.away,
      today: pulse.awayToday,
      isLeading: !schedule.isUpcoming && scores.away > scores.home,
      backdropClass: "bg-slate-800/90 border-slate-700/70",
      badgeClass: "bg-white/95 text-slate-800",
    },
    {
      side: "home" as const,
      badge: "Home",
      team: homeTeam,
      jerseyUrl: homeJerseyUrl,
      score: scores.home,
      today: pulse.homeToday,
      isLeading: !schedule.isUpcoming && scores.home > scores.away,
      backdropClass: "bg-slate-100/90 border-slate-200/80",
      badgeClass: "bg-slate-900 text-white",
    },
  ];

  return (
    <section
      aria-labelledby="matchup-hero-heading"
      className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:mb-4 sm:rounded-2xl"
    >
      {/* Top status & venue strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2 text-xs sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusTone}`}
          >
            {pulse.statusLabel === "Live Now" ? (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-500"
              />
            ) : null}
            {pulse.statusLabel}
          </span>
          {details.week?.weekNum ? (
            <span className="font-semibold text-slate-700">
              Week {details.week.weekNum}
            </span>
          ) : null}
          {schedule.isActive && schedule.selectedDay?.dateLabel ? (
            <span className="text-slate-500">
              &bull; {schedule.selectedDay.dateLabel}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          {venue ? (
            <span className="font-medium text-slate-600">{venue}</span>
          ) : null}
          {updatedAt ? (
            <span className="hidden sm:inline">
              &bull; Updated{" "}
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
      </div>

      {/* Main scoreboard + symmetrical away/home jerseys */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3 sm:gap-5 sm:px-6 sm:py-4">
        {sides.map(
          (
            {
              side,
              badge,
              team,
              jerseyUrl,
              score,
              today,
              isLeading,
              backdropClass,
              badgeClass,
            },
            index,
          ) => {
            const teamName = team?.name ?? `${badge} Team`;
            const teamAbbr = team?.abbr ?? badge.toUpperCase();
            const isHome = side === "home";

            return (
              <div key={side} className="contents">
                {index === 1 ? (
                  <div className="flex flex-col items-center justify-center px-1 text-center">
                    <span
                      aria-hidden="true"
                      className="font-oswald text-xl text-slate-300 sm:text-3xl"
                    >
                      @
                    </span>
                  </div>
                ) : null}

                <div
                  className={`flex min-w-0 items-center justify-between gap-2 sm:gap-4 ${
                    isHome ? "flex-row-reverse text-right" : "text-left"
                  }`}
                >
                  {/* Jersey / Logo + Team Identity (mirrored on Home side) */}
                  <div
                    className={`flex min-w-0 items-center gap-2.5 sm:gap-3.5 ${
                      isHome ? "flex-row-reverse" : ""
                    }`}
                  >
                    <div
                      className={`relative hidden shrink-0 items-center justify-center rounded-xl border px-2 pb-1.5 pt-4 sm:flex ${backdropClass}`}
                    >
                      <span
                        className={`absolute left-1.5 top-1.5 rounded px-1 py-0.5 text-[8px] font-bold uppercase tracking-wider ${badgeClass}`}
                      >
                        {badge}
                      </span>
                      {team ? (
                        <MatchupRankBadge teamId={team.id}>
                          {jerseyUrl ? (
                            <Image
                              src={jerseyUrl}
                              alt={`${teamName} ${side} jersey`}
                              width={84}
                              height={91}
                              className="h-20 w-auto object-contain lg:h-22"
                            />
                          ) : team.logoUrl ? (
                            <Image
                              src={team.logoUrl}
                              alt={`${teamName} logo`}
                              width={64}
                              height={64}
                              className="h-16 w-16 object-contain"
                            />
                          ) : (
                            <div className="flex h-16 w-16 items-center justify-center font-oswald text-lg text-slate-400">
                              {teamAbbr}
                            </div>
                          )}
                        </MatchupRankBadge>
                      ) : null}
                    </div>

                    <div
                      className={`flex min-w-0 flex-col ${
                        isHome ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 sm:hidden ${
                          isHome ? "flex-row-reverse" : ""
                        }`}
                      >
                        {jerseyUrl ? (
                          <div
                            className={`rounded-lg border p-1 ${backdropClass}`}
                          >
                            <Image
                              src={jerseyUrl}
                              alt={`${teamName} ${side} jersey`}
                              width={40}
                              height={44}
                              className="h-10 w-auto object-contain"
                            />
                          </div>
                        ) : team?.logoUrl ? (
                          <Image
                            src={team.logoUrl}
                            alt={`${teamName} logo`}
                            width={36}
                            height={36}
                            className="h-9 w-9 object-contain"
                          />
                        ) : null}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-600">
                          {badge}
                        </span>
                      </div>

                      <div className="mt-1 truncate text-sm font-bold text-slate-900 sm:mt-0 sm:text-lg">
                        <span className="sm:hidden">{teamAbbr}</span>
                        <span className="hidden sm:inline">{teamName}</span>
                      </div>

                      {team?.ownerNickname ? (
                        <div className="hidden text-xs text-slate-500 sm:block">
                          {team.ownerNickname}
                          {team.confAbbr ? ` · ${team.confAbbr}` : ""}
                        </div>
                      ) : null}

                      {schedule.isActive && today.starters !== null ? (
                        <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 sm:text-[11px]">
                          <span className="tabular-nums">
                            {today.starters} playing today
                          </span>
                          {today.goalies > 0 ? (
                            <span className="text-slate-500">
                              &bull; {today.goalies}G
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Score */}
                  {!schedule.isUpcoming ? (
                    <div
                      className={`shrink-0 font-oswald text-3xl leading-none tabular-nums sm:text-5xl ${
                        isLeading ? "text-slate-950" : "text-slate-400"
                      }`}
                    >
                      {score}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          },
        )}
      </div>

      {/* Matchup Pulse & Today's Swing bar */}
      <div className="border-t border-slate-100 bg-slate-50/75 px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2
              id="matchup-hero-heading"
              className="text-xs font-bold text-slate-900 sm:text-sm"
            >
              {pulse.headline}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-600 sm:text-xs">
              {pulse.subline}
            </p>
          </div>

          {!schedule.isUpcoming && pulse.swingCategories.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Swing:
              </span>
              {pulse.swingCategories.map((pill) => {
                const tone =
                  pill.winner === "tie"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-700";
                return (
                  <span
                    key={pill.key}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone}`}
                    title={`${pill.label}: ${awayLabel} ${pill.awayValue} vs ${homeLabel} ${pill.homeValue}`}
                  >
                    <span className="font-bold">{pill.label}</span>
                    <span className="text-slate-500">{pill.marginLabel}</span>
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>

        {schedule.isActive &&
        (goaliesInPlay.length > 0 ||
          pulse.liveGamesCount > 0 ||
          pulse.upcomingGamesCount > 0) ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/60 pt-2 text-[11px] text-slate-600">
            {pulse.liveGamesCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
                {pulse.liveGamesCount} NHL{" "}
                {pulse.liveGamesCount === 1 ? "game" : "games"} live
              </span>
            ) : null}
            {pulse.upcomingGamesCount > 0 ? (
              <span>
                {pulse.upcomingGamesCount} NHL{" "}
                {pulse.upcomingGamesCount === 1 ? "game" : "games"} still to
                drop
              </span>
            ) : null}
            {goaliesInPlay.length > 0 ? (
              <span className="text-slate-700">
                <span className="font-semibold text-slate-800">
                  Goalies in play:
                </span>{" "}
                {goaliesInPlay.map((g) => `${g.name} (${g.abbr})`).join(", ")}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Integrated Category Breakdown */}
      {!schedule.isUpcoming ? (
        <div className="border-t border-slate-200 bg-white">
          {/* Mobile 3-column category comparison */}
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
              <tbody>
                {categories.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-4 text-center text-sm text-slate-500"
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
                      <span className="inline-block rounded bg-slate-100 px-2 py-0.5">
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

          {/* Desktop full-width 2-row category table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-center text-sm tabular-nums">
              <caption className="sr-only">Matchup Breakdown</caption>
              <thead className="bg-slate-50/80 text-xs text-slate-500">
                <tr>
                  <th scope="col" className="min-w-[11rem] px-4 py-2 text-left">
                    Team
                  </th>
                  {categories.map((category) => (
                    <th
                      data-stat-group={statGroup(category.label)}
                      key={category.key}
                      scope="col"
                      className="px-3 py-2 font-semibold"
                    >
                      {category.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(["away", "home"] as const).map((side) => {
                  const team = details.teams[side];
                  return (
                    <tr key={side} className="border-t border-slate-100">
                      <th
                        scope="row"
                        className="min-w-[11rem] px-4 py-2 text-left"
                      >
                        <div className="flex items-center gap-2">
                          {team?.logoUrl ? (
                            <Image
                              src={team.logoUrl}
                              alt=""
                              width={22}
                              height={22}
                              className="h-5.5 w-5.5 shrink-0 object-contain"
                            />
                          ) : null}
                          <span className="font-semibold text-slate-800">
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
                              ? "bg-sky-50/80 px-3 py-2 font-bold text-slate-900"
                              : "px-3 py-2 text-slate-600"
                          }
                        >
                          {categoryValue(category, side)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!categories.length ? (
              <p className="py-3 text-center text-sm text-slate-500">
                No category data available yet.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
