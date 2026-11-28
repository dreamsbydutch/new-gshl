"use client";

import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { WeekDisplay } from "./WeekDisplay";
import Link from "next/link";
import type { TeamScheduleItemProps } from "@gshl-types";
import {
  getTeamMatchupResult,
  getScheduleGameLocation,
  getScheduleGameTypeDisplay,
} from "@gshl-utils";
import { GameResult } from "./GameResult";
import { ScheduleTeamIdentity } from "./ScheduleTeamIdentity";
import { scheduleGrid } from "./TeamScheduleHeader";

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function TeamScheduleItem({
  matchup,
  week,
  teams,
  selectedTeamId,
  matchupHref,
  today,
}: TeamScheduleItemProps) {
  const homeTeam = teams.find((team) => team.id === matchup.homeTeamId);
  const awayTeam = teams.find((team) => team.id === matchup.awayTeamId);
  const gameLocation = getScheduleGameLocation({ matchup, selectedTeamId });
  const gameDisplay = getScheduleGameTypeDisplay({
    awayTeam,
    gameType: String(matchup.gameType),
    homeTeam,
    location: gameLocation,
    week: week ?? undefined,
  });
  const away = gameLocation !== "HOME";

  const start = normalizeDateOnlyValue(week?.startDate);
  const end = normalizeDateOnlyValue(week?.endDate);
  const current = Boolean(
    today && start && end && start <= today && today <= end,
  );
  const result = getTeamMatchupResult(matchup, selectedTeamId);
  const venue =
    homeTeam?.arenaName ??
    (homeTeam?.name ? homeTeam.name + " Arena" : "Venue TBD");
  const tone = current
    ? "bg-sky-50 ring-1 ring-inset ring-sky-300"
    : result === "W"
      ? "bg-emerald-50/50"
      : result === "L"
        ? "bg-rose-50/50"
        : "";
  return (
    <div className="border-b">
      <Link
        href={matchupHref ?? `/matchup/${matchup.id}`}
        aria-current={current ? "date" : undefined}
        className={`${scheduleGrid} ${tone} w-full py-1 text-center hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 ${gameDisplay.className}`}
      >
        <WeekDisplay label={gameDisplay.label} />
        <span className="hidden text-xs text-slate-600 lg:block">
          {start && end && start <= end
            ? shortDate.formatRange(new Date(start), new Date(end))
            : end
              ? shortDate.format(new Date(end))
              : "—"}
        </span>
        <div className="min-w-0 font-varela text-sm sm:text-base">
          <ScheduleTeamIdentity
            team={away ? homeTeam : awayTeam}
            rank={away ? matchup.homeRank : matchup.awayRank}
            fallbackName={away ? "Home Team" : "Away Team"}
            away={away}
          />
        </div>
        <span className="hidden min-w-0 break-words text-sm text-slate-600 sm:block">
          {venue}
        </span>
        <GameResult matchup={matchup} selectedTeamId={selectedTeamId} />
      </Link>
    </div>
  );
}
