"use client";

import { statGroup } from "@gshl-utils/features/stat-sections";
import { MatchupRankBadge } from "@gshl-components/matchup/MatchupRankBadge";
import { CONFERENCE_ABBR } from "@gshl-utils/domain/schedule";
import Image from "next/image";
import Link from "next/link";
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
  getMatchupOutcomeClass,
  isScheduleItemComplete,
  isValidScheduleMatchup,
  TEAM_LOGO_DIMENSIONS,
} from "@gshl-utils";
import { useAuthSession, useWeeklyScheduleData } from "@gshl-hooks";
import type {
  GoalieMaskProps,
  UsageTableProps,
} from "@gshl-lib/types/league-props";

const ScheduleHeader = () => (
  <div className="mx-auto mb-2 grid grid-cols-10 text-center font-varela text-xs font-semibold">
    <div className="col-span-4">Away Team</div>
    <div className="col-span-2">Score</div>
    <div className="col-span-4">Home Team</div>
  </div>
);

function GoalieMask({ label }: GoalieMaskProps) {
  return (
    <svg
      className="size-4 shrink-0 text-red-600"
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <path
        fill="currentColor"
        d="M12 1C6 1 3 5 3 11l2 7 5 5h4l5-5 2-7c0-6-3-10-9-10Z"
      />
      <path fill="white" d="m5 9 6 2-1 3-4-1zm14 0-1 4-4 1-1-3z" />
      <path
        fill="none"
        stroke="white"
        strokeWidth="1.3"
        d="M8 16h8m-7 3h6m-4-4v6m2-6v6M8 5l1 2m7-2-1 2"
      />
    </svg>
  );
}

const ScoreDisplay = ({
  matchup,
  awayWarning,
  homeWarning,
}: ScoreDisplayProps & { awayWarning?: string; homeWarning?: string }) => {
  return (
    <div className="xs:text-lg col-span-2 text-center font-oswald text-xl">
      <span className="relative inline-block whitespace-nowrap">
        {awayWarning && (
          <span className="absolute right-full top-1/2 mr-1.5 -translate-y-1/2">
            <GoalieMask label={awayWarning} />
          </span>
        )}
        {isScheduleItemComplete({ matchup, mode: "scores" }) ? (
          <>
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
          </>
        ) : (
          "@"
        )}
        {homeWarning && (
          <span className="absolute left-full top-1/2 ml-1.5 -translate-y-1/2">
            <GoalieMask label={homeWarning} />
          </span>
        )}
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
      <span className="sr-only font-oswald text-sm sm:not-sr-only sm:min-w-0 sm:break-words">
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
  goalieWarnings,
  warningLabel,
}: WeekScheduleItemProps & {
  highlighted: boolean;
  goalieWarnings: Set<string>;
  warningLabel: string;
}) => {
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
        <ScoreDisplay
          matchup={matchup}
          awayWarning={
            goalieWarnings.has(awayTeam.id) ? warningLabel : undefined
          }
          homeWarning={
            goalieWarnings.has(homeTeam.id) ? warningLabel : undefined
          }
        />
        <TeamDisplay team={homeTeam} rank={matchup.homeRank?.toString()} />
      </div>
    </Link>
  );
};

function UsageTable({ entries, conference, className = "" }: UsageTableProps) {
  if (!entries.length) return null;
  return (
    <table
      className={`w-full table-fixed text-center text-xs tabular-nums ${className}`}
    >
      <caption className="sr-only">{conference} weekly adds</caption>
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
      <tbody className="text-base leading-tight sm:text-lg">
        <tr>
          <th
            scope="row"
            className="text-left text-[11px] font-medium text-slate-600"
          >
            Adds
          </th>
          {entries.map(({ team, adds }) => (
            <td
              key={team.id}
              className={
                adds == null
                  ? "text-slate-400"
                  : adds >= 4
                    ? "bg-slate-100 font-bold"
                    : undefined
              }
            >
              {adds ?? "\u2014"}
            </td>
          ))}
        </tr>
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
    leaders,
    names,
    completed,
    loadingLeaders,
    goalieWarnings,
  } = useWeeklyScheduleData();
  const teamsById = new Map(usage.map(({ team }) => [team.id, team]));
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
      <div className="mx-auto max-w-2xl">
        <ScheduleHeader />
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {matchups.map((matchup) => (
            <WeekScheduleItem
              key={`week-${matchup.id}`}
              goalieWarnings={goalieWarnings}
              warningLabel={
                completed
                  ? "Missed the two goalie start minimum"
                  : "At risk of missing the two goalie start minimum"
              }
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
      </div>
      {hasWeekStarted &&
        (loadingLeaders ? (
          <p role="status" className="my-4 text-xs text-slate-500">
            Loading weekly leaders...
          </p>
        ) : (
          <div className="mx-auto mt-4 flex max-w-2xl flex-col items-stretch gap-4 xl:max-w-none xl:flex-row xl:flex-wrap xl:items-start">
            <WeeklyLeadersTable
              title="Top 10 skaters"
              rows={leaders.skaters}
              names={names}
              teamsById={teamsById}
              columns={["G", "A", "P", "PPP", "SOG", "HIT", "BLK"]}
            />
            <WeeklyLeadersTable
              title="Top 4 goalies"
              rows={leaders.goalies}
              names={names}
              teamsById={teamsById}
              columns={["W", "GAA", "SVP"]}
            />
          </div>
        ))}
      {hasWeekStarted && usage.length > 0 && (
        <div className="mx-auto mb-2 mt-5 grid max-w-2xl gap-x-4 gap-y-1 sm:mt-6 sm:grid-cols-2">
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
      )}{" "}
    </div>
  );
}

function WeeklyLeadersTable({
  title,
  rows,
  names,
  teamsById,
  columns,
}: {
  title: string;
  rows: ReturnType<typeof useWeeklyScheduleData>["leaders"]["skaters"];
  names: ReadonlyMap<string, string>;
  teamsById: ReadonlyMap<string, WeeklyTeamUsage["team"]>;
  columns: readonly (
    | "G"
    | "A"
    | "P"
    | "PPP"
    | "SOG"
    | "HIT"
    | "BLK"
    | "W"
    | "GAA"
    | "SVP"
  )[];
}) {
  return (
    <div className="min-w-0 max-w-full overflow-x-auto xl:flex-[1_1_max-content]">
      <table className="w-full text-center text-xs tabular-nums">
        <caption className="pb-1 text-left text-sm font-semibold">
          {title}
        </caption>
        <thead className="border-y bg-slate-50 text-slate-600">
          <tr>
            <th scope="col" className="px-1 py-1 text-left">
              Player
            </th>
            {columns.map((col) => (
              <th
                data-stat-group={statGroup(col)}
                scope="col"
                className="px-1"
                key={col}
              >
                {col === "SVP" ? "SV%" : col}
              </th>
            ))}
            <th data-stat-group="rating" scope="col" className="px-1">
              GSHL Grade
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map(({ row, rating }) => {
            const team = teamsById.get(row.gshlTeamId);
            return (
              <tr key={row.playerId}>
                <th scope="row" className="px-1 py-1 text-left font-medium">
                  <span className="flex items-center gap-1.5">
                    {team?.logoUrl ? (
                      <Image
                        src={team.logoUrl}
                        alt={team.name ?? "GSHL team"}
                        title={team.name ?? undefined}
                        width={20}
                        height={20}
                        className="size-5 shrink-0 object-contain"
                      />
                    ) : team ? (
                      <abbr title={team.name ?? undefined}>{team.abbr}</abbr>
                    ) : null}
                    <span>{names.get(row.playerId) ?? "Unknown player"}</span>
                  </span>
                </th>
                {columns.map((col) => (
                  <td
                    data-stat-group={statGroup(col)}
                    className="px-1"
                    key={col}
                  >
                    {row[col] == null || String(row[col]).trim() === ""
                      ? "\u2013"
                      : col === "SVP"
                        ? Number(row[col]).toFixed(3)
                        : col === "GAA"
                          ? Number(row[col]).toFixed(2)
                          : row[col]}
                  </td>
                ))}
                <td data-stat-group="rating" className="px-1 font-semibold">
                  {rating.toFixed(1)}
                </td>
              </tr>
            );
          })}
          {!rows.length && (
            <tr>
              <td
                colSpan={columns.length + 2}
                className="py-2 text-left text-slate-500"
              >
                No rated performances yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
