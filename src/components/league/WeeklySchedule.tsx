"use client";

import { MatchupRankBadge } from "@gshl-components/matchup/MatchupRankBadge";
import { StarsCard } from "@gshl-components/matchup/StarsCard";
import { CONFERENCE_ABBR } from "@gshl-utils/domain/schedule";
import Image from "next/image";
import Link from "next/link";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import {
  WeeklyMatchupRowSkeleton,
  WeeklyScheduleSkeleton,
} from "@gshl-skeletons";
import type {
  WeeklyTeamUsage,
  ScoreDisplayProps,
  TeamDisplayProps,
  WeekScheduleItemProps,
} from "@gshl-types";
import {
  buildMatchupNavigationHref,
  buildScheduleNavigationHref,
  getMatchupOutcomeClass,
  isScheduleItemComplete,
  isValidScheduleMatchup,
  TEAM_LOGO_DIMENSIONS,
} from "@gshl-utils";
import { useAuthSession, useWeeklyScheduleData } from "@gshl-hooks";
import {
  buildWhatsAppShareMessage,
  canShareCommissionerContent,
} from "@gshl-utils/features/whatsapp-share";

const ScheduleHeader = () => (
  <div className="mx-auto mb-2 grid grid-cols-10 text-center font-varela text-xs font-semibold">
    <div className="col-span-4">Away Team</div>
    <div className="col-span-2">Score</div>
    <div className="col-span-4">Home Team</div>
  </div>
);

const ScoreDisplay = ({ matchup }: ScoreDisplayProps) => {
  if (!isScheduleItemComplete({ matchup, mode: "scores" })) {
    return (
      <div className="xs:text-lg col-span-2 text-center font-oswald text-xl">
        @
      </div>
    );
  }

  return (
    <div className="xs:text-lg col-span-2 text-center font-oswald text-xl">
      <span
        className={getMatchupOutcomeClass({
          isLoser: !!matchup.homeWin,
          isWinner: !!matchup.awayWin,
          lossClass: "text-rose-800",
          winClass: "font-bold text-emerald-700",
        })}
      >
        {matchup.awayScore}
      </span>
      {" - "}
      <span
        className={getMatchupOutcomeClass({
          isLoser: !!matchup.awayWin,
          isWinner: !!matchup.homeWin,
          lossClass: "text-rose-800",
          winClass: "font-bold text-emerald-700",
        })}
      >
        {matchup.homeScore}
      </span>
    </div>
  );
};

const TeamDisplay = ({ team, rank, isAway = false }: TeamDisplayProps) => {
  const logoAlt = `${team.name ?? (isAway ? "Away team" : "Home team")} logo`;

  return (
    <div className="col-span-4 flex min-w-0 items-center justify-center gap-1.5 p-1 text-center">
      <MatchupRankBadge rank={rank}>
        {team.logoUrl ? (
          <Image
            className="h-9 w-9 object-contain"
            src={team.logoUrl}
            alt={logoAlt}
            width={TEAM_LOGO_DIMENSIONS.width}
            height={TEAM_LOGO_DIMENSIONS.height}
          />
        ) : (
          <div className="flex h-9 w-9 items-center justify-center rounded bg-gray-100" />
        )}
      </MatchupRankBadge>
      <span className="sr-only font-oswald text-sm sm:not-sr-only sm:max-w-28 sm:truncate">
        {team.name}
      </span>
    </div>
  );
};

const WeekScheduleItem = ({
  matchup,
  teams,
  matchupHref,
  highlighted,
}: WeekScheduleItemProps & { highlighted: boolean }) => {
  const homeTeam = teams.find((team) => team.id === matchup.homeTeamId);
  const awayTeam = teams.find((team) => team.id === matchup.awayTeamId);

  if (
    !homeTeam ||
    !awayTeam ||
    !isValidScheduleMatchup({ matchup, homeTeam, awayTeam })
  ) {
    return <WeeklyMatchupRowSkeleton />;
  }

  return (
    <Link
      href={matchupHref}
      className={`flex flex-col items-center py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 ${highlighted ? "bg-sky-50 shadow-[inset_3px_0_0_#0284c7] hover:bg-sky-100" : "hover:bg-slate-50"}`}
    >
      {highlighted && <span className="sr-only">Your matchup. </span>}
      <div className="grid w-full grid-cols-10 items-center">
        <TeamDisplay
          team={awayTeam}
          rank={matchup.awayRank?.toString()}
          isAway
        />
        <ScoreDisplay matchup={matchup} />
        <TeamDisplay team={homeTeam} rank={matchup.homeRank?.toString()} />
      </div>
    </Link>
  );
};

function UsageTable({
  entries,
  conference,
  className = "",
}: {
  entries: WeeklyTeamUsage[];
  conference: string;
  className?: string;
}) {
  if (!entries.length) return null;
  return (
    <table
      className={`w-full table-fixed text-center text-xs tabular-nums ${className}`}
    >
      <caption className="sr-only">
        {conference} weekly adds and goalie starts
      </caption>
      <thead>
        <tr>
          <td className="w-14" />
          {entries.map(({ team }) => (
            <th key={team.id} scope="col" title={team.name ?? "Team"}>
              {team.logoUrl ? (
                <Image
                  src={team.logoUrl}
                  alt={team.name ?? "Team"}
                  width={24}
                  height={24}
                  className="mx-auto size-6 object-contain"
                />
              ) : (
                <span>{team.abbr ?? team.name}</span>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(["adds", "starts"] as const).map((metric) => (
          <tr key={metric}>
            <th
              scope="row"
              className="text-left text-[11px] font-medium text-slate-600"
            >
              {metric === "adds" ? "Adds" : "G starts"}
            </th>
            {entries.map((entry) => {
              const count = entry[metric];
              const tone =
                count == null
                  ? "text-slate-400"
                  : metric === "adds" && count >= 4
                    ? "bg-slate-100 font-bold"
                    : metric === "starts" && count < 2
                      ? "bg-amber-50 font-bold text-amber-800"
                      : "";
              return (
                <td key={entry.team.id} className={tone}>
                  {count ?? "\u2014"}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function WeeklySchedule() {
  const { session } = useAuthSession();
  const {
    matchups,
    teams,
    error,
    isLoading,
    selectedSeasonId,
    selectedWeekId,
    usage,
    hasWeekStarted,
    stars,
    starsLabel,
    weeklyStars,
  } = useWeeklyScheduleData();
  const ownTeamId = session?.user.ownerId
    ? usage.find(({ team }) => team.ownerId === session.user.ownerId)?.team.id
    : undefined;
  const sunview = usage.filter(
    ({ team }) => team.confAbbr === CONFERENCE_ABBR.SUNVIEW,
  );
  const hickory = usage.filter(
    ({ team }) => team.confAbbr === CONFERENCE_ABBR.HICKORY_HOTEL,
  );
  const other = usage.filter(
    ({ team }) =>
      team.confAbbr !== CONFERENCE_ABBR.SUNVIEW &&
      team.confAbbr !== CONFERENCE_ABBR.HICKORY_HOTEL,
  );
  const shareLines = matchups.map((matchup, index) => {
    const awayTeam = teams.find((team) => team.id === matchup.awayTeamId);
    const homeTeam = teams.find((team) => team.id === matchup.homeTeamId);
    const awayName = awayTeam?.name ?? "Away team";
    const homeName = homeTeam?.name ?? "Home team";
    const matchupLabel = isScheduleItemComplete({ matchup, mode: "scores" })
      ? `${awayName} ${matchup.awayScore} - ${matchup.homeScore} ${homeName}`
      : `${awayName} at ${homeName}`;
    return `${index + 1}. ${matchupLabel}`;
  });
  const shareMessage = buildWhatsAppShareMessage({
    title: "GSHL Weekly Schedule",
    lines: shareLines,
  });
  const sharePath = buildScheduleNavigationHref("", {
    view: "week",
    season: selectedSeasonId,
    week: selectedWeekId,
  });

  if (isLoading) {
    return <WeeklyScheduleSkeleton />;
  }

  if (error) {
    return (
      <div className="mx-2 mt-4 border-y border-rose-200 py-4 text-center text-sm text-rose-700">
        The weekly schedule could not be loaded.
      </div>
    );
  }

  return (
    <div className="mx-2 mb-6 mt-3">
      {canShareCommissionerContent(session?.user.role) ? (
        <div className="mb-3 flex justify-end">
          <WhatsAppShareButton
            message={shareMessage}
            path={sharePath}
            label="Share schedule"
            disabled={matchups.length === 0}
          />
        </div>
      ) : null}
      <ScheduleHeader />
      <div className="divide-y divide-slate-200 border-y border-slate-200">
        {matchups.map((matchup) => (
          <WeekScheduleItem
            key={`week-${matchup.id}`}
            highlighted={
              matchup.homeTeamId === ownTeamId ||
              matchup.awayTeamId === ownTeamId
            }
            matchup={matchup}
            teams={teams}
            matchupHref={buildMatchupNavigationHref(String(matchup.id), {
              from: "schedule",
              view: "week",
              season: selectedSeasonId,
              week: selectedWeekId,
              side: matchup.homeTeamId === ownTeamId ? "home" : "away",
            })}
          />
        ))}
      </div>
      {hasWeekStarted && usage.length > 0 && (
        <div className="mb-2 mt-5 grid gap-x-4 gap-y-1 sm:mt-6 sm:grid-cols-2">
          <UsageTable conference="Sunview" entries={sunview} />
          <UsageTable
            conference="Hickory Hotel"
            entries={hickory}
            className="sm:col-start-2"
          />
          <UsageTable
            conference="Other teams"
            entries={other}
            className="sm:col-span-2"
          />
        </div>
      )}
      {stars.length > 0 && (
        <StarsCard
          stars={stars}
          title={starsLabel}
          period={weeklyStars ? "Week" : "Day"}
        />
      )}
    </div>
  );
}
