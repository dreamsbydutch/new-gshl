"use client";

import { Fragment, useState } from "react";
import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { StandingsTeamCard } from "@gshl-components/standings/StandingsTeamCard";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import { useAuthSession } from "@gshl-hooks";
import type {
  Season,
  StandingsGroupTableProps,
  StandingsTableProps,
  StandingsTeamRow,
} from "@gshl-types";
import {
  calculateStandingsPoints,
  buildStandingsNavigationHref,
  cn,
  formatStandingsDetailStat,
} from "@gshl-utils";
import { standingsMatchupSummary } from "@gshl-utils/features/standings-container";
import {
  buildWhatsAppShareMessage,
  canShareCommissionerContent,
} from "@gshl-utils/features/whatsapp-share";

const METRIC_VISIBILITY = {
  pointsPercentage: "hidden [@container(min-width:30rem)]:table-cell",
  streak: "hidden [@container(min-width:21rem)]:table-cell",
  power: "hidden [@container(min-width:25rem)]:table-cell",
} as const;

const STANDINGS_PURPOSES = {
  overall: {
    label: "League table",
    description:
      "The full league ordered 1–16 for the clearest playoff picture.",
  },
  conference: {
    label: "Conference race",
    description: "Each conference shown independently",
  },
  wildcard: {
    label: "Playoff race",
    description:
      "The top three in each conference, two wildcards, and the six teams outside the field.",
  },
} as const;

const GSHL_LEAGUE_LOGO_URL = "/favicon.ico";

function getRank(
  team: StandingsTeamRow,
  standingsType: string,
  groupTitle: string,
  fallbackRank: number,
): number | string {
  if (
    standingsType === "conference" ||
    (standingsType === "wildcard" && groupTitle !== "Wildcard")
  ) {
    return fallbackRank;
  }

  const stats = team.seasonStats;
  if (!stats) return fallbackRank;

  const rank =
    standingsType === "wildcard" && groupTitle === "Wildcard"
      ? stats.wildcardRk
      : stats.overallRk;
  const numericRank = Number(rank);
  return Number.isFinite(numericRank) && numericRank > 0
    ? numericRank
    : fallbackRank;
}

function getStandingValue(
  key: "wins" | "losses" | "ties" | "points",
  team: StandingsTeamRow,
  season: Season,
): string | number {
  const stats = team.seasonStats;
  if (!stats) return "-";

  if (key === "wins") return formatStandingsDetailStat(stats.teamW);
  if (key === "losses") return formatStandingsDetailStat(stats.teamL);
  if (key === "ties") return formatStandingsDetailStat(stats.teamT);

  return formatStandingsDetailStat(calculateStandingsPoints(stats, season));
}

function getStandingRecord(team: StandingsTeamRow, season: Season): string {
  const wins = getStandingValue("wins", team, season);
  const losses = getStandingValue("losses", team, season);

  if (wins === "-" || losses === "-") return "–";

  const ties = season.usesLegacyTies
    ? `–${getStandingValue("ties", team, season)}`
    : "";
  return `${wins}–${losses}${ties}`;
}

function getGroupDescription(standingsType: string, groupTitle: string) {
  if (standingsType === "wildcard") {
    if (groupTitle === "Wildcard") return "Top two qualify for the playoffs";
    return "Top three playoff seeds";
  }

  if (standingsType === "conference") return "Conference standings";
  return "League standings";
}

function StandingsGroupTable({
  group,
  season,
  standingsType,
}: StandingsGroupTableProps) {
  const [openTeamId, setOpenTeamId] = useState<string | null>(null);
  const isConferenceGroup =
    group.title === "Sunview" || group.title === "Hickory Hotel";
  const logoUrl = isConferenceGroup
    ? (group.teams.find((team) => team.confLogoUrl)?.confLogoUrl ?? null)
    : GSHL_LEAGUE_LOGO_URL;
  const purpose = getGroupDescription(standingsType, group.title);
  const showConference = standingsType === "overall";

  return (
    <section className="mx-auto w-full max-w-5xl overflow-hidden rounded-lg border border-slate-200">
      <div className="flex items-center gap-2.5 border-b border-slate-200 px-3 py-2 sm:px-4">
        {logoUrl ? (
          <Image
            src={logoUrl}
            alt={isConferenceGroup ? `${group.title} logo` : "GSHL league logo"}
            width={72}
            height={72}
            className="h-9 w-9 shrink-0 object-contain"
          />
        ) : null}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-950 sm:text-lg">
            {group.title}
          </h2>
          <p className="text-[11px] text-slate-500 sm:text-xs">{purpose}</p>
        </div>
      </div>

      <div className="overflow-x-auto bg-white [container-type:inline-size]">
        <table className="w-full table-auto border-collapse text-xs [@container(min-width:30rem)]:text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-[10px] uppercase tracking-[0.16em] text-slate-500">
              <th className="w-10 px-1.5 py-2.5 text-center font-semibold [@container(min-width:30rem)]:w-12 [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                Rank
              </th>
              <th className="min-w-0 px-1.5 py-2.5 text-left font-semibold [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                Team
              </th>
              {showConference ? (
                <th
                  scope="col"
                  className="hidden px-2 py-3 text-center font-semibold [@container(min-width:18rem)]:table-cell"
                >
                  Conf
                </th>
              ) : null}
              <th className="w-[4.5rem] px-1.5 py-2.5 text-center font-semibold text-slate-700 [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                Record
              </th>
              <th className="w-14 px-1.5 py-2.5 text-center font-semibold [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                PTS
              </th>
              {[
                [
                  "Pts %",
                  "Standings points divided by the maximum available points",
                  METRIC_VISIBILITY.pointsPercentage,
                ],
                ["Streak", "Current matchup streak", METRIC_VISIBILITY.streak],
                ["Power", "Season power rank", METRIC_VISIBILITY.power],
              ].map(([label, description, visibility]) => (
                <th
                  key={label}
                  scope="col"
                  title={description}
                  className={cn(
                    "px-2 py-3 text-center font-semibold",
                    visibility,
                  )}
                >
                  <abbr
                    title={description}
                    className="cursor-help no-underline"
                  >
                    {label}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {group.teams.map((team, index) => {
              const belowCutoff =
                standingsType === "wildcard" &&
                group.title === "Wildcard" &&
                index === 2;
              const isOpen = openTeamId === team.id;
              const summary = standingsMatchupSummary(team.seasonStats, season);
              const detailsId = `standings-team-${group.title
                .toLowerCase()
                .replaceAll(" ", "-")}-${team.id}`;

              return (
                <Fragment key={team.id}>
                  <tr
                    className={cn(
                      "group transition-colors hover:bg-slate-50",
                      belowCutoff &&
                        "[&>*]:border-t-2 [&>*]:border-dashed [&>*]:border-slate-400",
                      isOpen && "bg-slate-50",
                    )}
                  >
                    <td className="px-1.5 py-2.5 text-center font-mono text-[11px] font-semibold tabular-nums text-slate-500 [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3 [@container(min-width:30rem)]:text-xs">
                      {belowCutoff && (
                        <span className="sr-only">
                          Below the playoff cutoff.{" "}
                        </span>
                      )}
                      {getRank(team, standingsType, group.title, index + 1)}
                    </td>
                    <th className="min-w-0 px-1 py-1.5 text-left font-normal [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-2 [@container(min-width:42rem)]:py-0.5">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={detailsId}
                        onClick={() =>
                          setOpenTeamId((currentTeamId) =>
                            currentTeamId === team.id ? null : team.id,
                          )
                        }
                        className="flex w-full min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-0.5 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1 [@container(min-width:30rem)]:gap-2.5 [@container(min-width:30rem)]:px-1"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center [@container(min-width:30rem)]:h-8 [@container(min-width:30rem)]:w-8">
                          {team.logoUrl ? (
                            <Image
                              src={team.logoUrl}
                              alt=""
                              width={30}
                              height={30}
                              className="h-6 w-6 object-contain [@container(min-width:30rem)]:h-7 [@container(min-width:30rem)]:w-7"
                            />
                          ) : (
                            <span className="text-[9px] font-semibold text-slate-400 [@container(min-width:30rem)]:text-[10px]">
                              {(team.name ?? "TM").slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <span className="sr-only [overflow-wrap:anywhere] [@container(min-width:44rem)]:not-sr-only [@container(min-width:44rem)]:min-w-0 [@container(min-width:44rem)]:flex-1 [@container(min-width:44rem)]:font-semibold">
                          {team.name}
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "mr-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200",
                            isOpen && "rotate-180",
                          )}
                        />
                      </button>
                    </th>
                    {showConference ? (
                      <td className="hidden px-2 py-2 text-center [@container(min-width:18rem)]:table-cell">
                        <span className="relative inline-flex h-8 w-8 items-center justify-center align-middle">
                          {team.confLogoUrl ? (
                            <Image
                              src={team.confLogoUrl}
                              alt={team.confName ?? "Conference"}
                              width={32}
                              height={32}
                              className="h-8 w-8 object-contain"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-600">
                              {team.confName?.slice(0, 2) ?? "\u2014"}
                            </span>
                          )}
                          {team.seasonStats &&
                            team.seasonStats.conferenceRk > 0 && (
                              <span className="absolute -right-2 -top-1 rounded bg-white px-1 text-[10px] font-bold tabular-nums leading-tight text-slate-900 ring-1 ring-slate-200">
                                <span className="sr-only">
                                  Conference rank{" "}
                                </span>
                                #{team.seasonStats.conferenceRk}
                              </span>
                            )}
                        </span>
                      </td>
                    ) : null}
                    <td className="px-1.5 py-2.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-950 [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                      {getStandingRecord(team, season)}
                    </td>
                    <td className="px-1.5 py-2.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-950 [@container(min-width:30rem)]:px-2 [@container(min-width:30rem)]:py-3">
                      {getStandingValue("points", team, season)}
                    </td>
                    {[
                      [
                        summary.pointsPercentage,
                        METRIC_VISIBILITY.pointsPercentage,
                      ],
                      [
                        team.seasonStats?.streak ?? "-",
                        METRIC_VISIBILITY.streak,
                      ],
                      [
                        team.seasonStats && team.seasonStats.powerRk > 0
                          ? `#${team.seasonStats.powerRk}`
                          : "-",
                        METRIC_VISIBILITY.power,
                      ],
                    ].map(([value, visibility], metricIndex) => (
                      <td
                        key={metricIndex}
                        className={cn(
                          "px-2 py-2 text-center font-mono text-xs tabular-nums text-slate-600",
                          visibility,
                        )}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                  {isOpen ? (
                    <tr id={detailsId}>
                      <td
                        colSpan={7 + (showConference ? 1 : 0)}
                        className="bg-white px-2 pb-3 pt-1 [@container(min-width:30rem)]:px-4 [@container(min-width:30rem)]:pb-4"
                      >
                        <div className="w-full max-w-[calc(100cqi-1rem)] [@container(min-width:30rem)]:max-w-[calc(100cqi-2rem)]">
                          <StandingsTeamCard
                            seasonId={season.id}
                            seasonCategories={season.categories}
                            teamId={team.id}
                          />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StandingsTable({
  groups,
  selectedSeason,
  standingsType,
}: StandingsTableProps) {
  const { session } = useAuthSession();

  if (!selectedSeason) {
    return (
      <div className="border-y border-dashed py-6 text-center text-sm text-slate-500">
        Select a season to view its standings.
      </div>
    );
  }

  const purpose =
    STANDINGS_PURPOSES[standingsType as keyof typeof STANDINGS_PURPOSES] ??
    STANDINGS_PURPOSES.overall;
  const shareView =
    standingsType === "conference" || standingsType === "wildcard"
      ? standingsType
      : "overall";
  const shareMessage = buildWhatsAppShareMessage({
    title: `GSHL ${selectedSeason.name} ${purpose.label}`,
    lines: groups.flatMap((group) => [
      group.title,
      ...group.teams.map((team, index) => {
        const rank = getRank(team, standingsType, group.title, index + 1);
        const wins = getStandingValue("wins", team, selectedSeason);
        const losses = getStandingValue("losses", team, selectedSeason);
        const ties = selectedSeason.usesLegacyTies
          ? `-${getStandingValue("ties", team, selectedSeason)}`
          : "";
        const points = getStandingValue("points", team, selectedSeason);
        const cutoff =
          standingsType === "wildcard" &&
          group.title === "Wildcard" &&
          index === 2
            ? "Out of the Playoffs\n"
            : "";
        return `${cutoff}${rank}. ${team.name ?? team.abbr ?? "Team"} · ${wins}-${losses}${ties} · ${points} pts`;
      }),
    ]),
  });

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-3 px-2.5 py-3 sm:px-6 sm:py-4">
      <div className="border-b border-slate-300 pb-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold uppercase text-slate-500">
            {selectedSeason.name} {purpose.label}
          </p>
          {canShareCommissionerContent(session?.user.role) ? (
            <WhatsAppShareButton
              message={shareMessage}
              path={buildStandingsNavigationHref("", {
                view: shareView,
                season: selectedSeason.id,
              })}
              label="Share standings"
              disabled={groups.length === 0}
            />
          ) : null}
        </div>
      </div>

      <div
        className={cn(
          "grid grid-cols-1 items-start gap-3",
          (standingsType === "conference" || standingsType === "wildcard") &&
            "lg:grid-cols-2",
        )}
      >
        {groups.map((group) => (
          <div
            key={group.title}
            className={cn(
              "min-w-0",
              standingsType === "wildcard" &&
                group.title === "Wildcard" &&
                "lg:col-span-2",
            )}
          >
            <StandingsGroupTable
              group={group}
              season={selectedSeason}
              standingsType={standingsType}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// Backward-compatible export for older imports.
export const StandingsComponent = StandingsGroupTable;
