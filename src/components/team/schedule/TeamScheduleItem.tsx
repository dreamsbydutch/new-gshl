"use client";

import { normalizeDateOnlyValue } from "@gshl-utils/core/date";
import { WeekDisplay } from "./WeekDisplay";
import Link from "next/link";
import type { TeamScheduleItemProps } from "@gshl-types";
import {
  formatScheduleOpponent,
  getTeamMatchupResult,
  getScheduleGameLocation,
  getScheduleGameTypeDisplay,
} from "@gshl-utils";
import { GameResult } from "./GameResult";
import { OpponentDisplay } from "./OpponentDisplay";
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
  const opponentText = formatScheduleOpponent({
    awayTeam,
    homeTeam,
    location: gameLocation,
    matchup,
  });

  const start = normalizeDateOnlyValue(week?.startDate);
  const end = normalizeDateOnlyValue(week?.endDate);
  const current = Boolean(
    today && start && end && start <= today && today <= end,
  );
  const result = getTeamMatchupResult(matchup, selectedTeamId);
  const opponent = gameLocation === "HOME" ? awayTeam : homeTeam;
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
        className={`${scheduleGrid} ${tone} w-full py-2 text-center hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 ${gameDisplay.className}`}
      >
        <div>
          <WeekDisplay label={gameDisplay.label} />
          {current && (
            <span className="block text-[10px] font-bold leading-3 text-sky-800">
              Current
            </span>
          )}
        </div>
        <span className="hidden text-xs text-slate-600 lg:block">
          {start && end && start <= end
            ? shortDate.formatRange(new Date(start), new Date(end))
            : end
              ? shortDate.format(new Date(end))
              : "—"}
        </span>
        <OpponentDisplay opponentText={opponentText} />
        <span className="hidden text-sm text-slate-600 sm:block">
          {gameLocation === "HOME" ? "Home" : "Away"}
        </span>
        <span className="hidden text-sm text-slate-600 lg:block">
          {opponent?.confAbbr === "SV"
            ? "Sunview"
            : opponent?.confAbbr === "HH"
              ? "Hickory Hotel"
              : (opponent?.confAbbr ?? "—")}
        </span>
        <GameResult matchup={matchup} selectedTeamId={selectedTeamId} />
      </Link>
    </div>
  );
}
