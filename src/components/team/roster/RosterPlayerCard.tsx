"use client";

import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerInjuryBadge } from "@gshl-components/player/PlayerInjuryBadge";
import type { Contract, NHLTeam, Player } from "@gshl-types";
import {
  cn,
  ContractStatus,
  formatMoney,
  formatNumber,
  getDisplayedRosterSalary,
  getPlayerNhlAbbreviation,
  getRosterRatingClass,
  toNumber,
} from "@gshl-utils";

export function RosterPlayerCard({
  player,
  contract,
  isUnderContract,
  showSalaries,
  nhlTeamByAbbr,
  className,
  seasonId,
  selection,
  schedule,
}: {
  player: Pick<
    Player,
    "id" | "fullName" | "overallRating" | "overallRk" | "salary"
  > & {
    nhlPos: string[];
    nhlTeam: string | string[];
    isSignable?: boolean;
  };
  contract?: Contract;
  isUnderContract: boolean;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  className?: string;
  seasonId?: string;
  schedule?: readonly {
    date: string;
    header?: { date: string; today: boolean };
    today: boolean;
    opponents: ReadonlyMap<string, string>;
  }[];
  selection?: {
    label: string;
    pressed: boolean;
    disabled: boolean;
    onToggle: () => void;
  };
}) {
  const playerNhlAbbr = getPlayerNhlAbbreviation(player.nhlTeam);
  const playerNhlTeam = playerNhlAbbr
    ? nhlTeamByAbbr.get(playerNhlAbbr)
    : undefined;
  const playerSalary = toNumber(player.salary, 0);
  const shouldShowSalaryBadge =
    showSalaries && player.isSignable && playerSalary > 0;
  const ratingValue =
    typeof player.overallRating === "number" &&
    Number.isFinite(player.overallRating)
      ? formatNumber(player.overallRating, 2)
      : "--";

  const details = (
    <>
      <span className="text-2xs">{player.nhlPos?.toString() ?? ""}</span>
      <NHLLogo team={playerNhlTeam} size={16} />
      <span
        className={cn(
          "max-w-fit place-self-center whitespace-nowrap rounded-lg px-2 text-2xs",
          selection && "px-1",
          getRosterRatingClass(player.overallRk),
        )}
      >
        <span className="sr-only">Overall rating </span>
        {ratingValue}
      </span>
      {shouldShowSalaryBadge ? (
        <span
          className={cn(
            "col-span-3 my-1 w-full rounded-xl px-2 py-1 text-2xs font-semibold tracking-wide shadow-sm",
            contract?.expiryStatus === ContractStatus.RFA
              ? "bg-orange-100 text-orange-900 ring-1 ring-orange-300"
              : "bg-slate-100 text-slate-900 ring-1 ring-slate-200",
          )}
        >
          {formatMoney(getDisplayedRosterSalary(playerSalary, contract))}
        </span>
      ) : null}
      {schedule && schedule.length > 0 && (
        <span className="col-span-3 mt-0.5 grid w-full grid-cols-7 border-t border-slate-200 pt-0.5 text-[9px] tabular-nums leading-3">
          {schedule.map(({ date, header, today, opponents }) => {
            const opponent = opponents.get(playerNhlAbbr ?? "");
            const team = opponent && nhlTeamByAbbr.get(opponent);
            const label = `${date} · ${opponent ?? "No game"}`;
            return (
              <span
                key={date}
                className="flex min-w-0 flex-col items-center justify-end text-slate-500"
              >
                {header && (
                  <span
                    title={header.date}
                    className={cn(
                      "w-full rounded-sm",
                      header.today && "bg-sky-100 font-bold text-slate-950",
                    )}
                  >
                    {Number(header.date.slice(-2))}
                  </span>
                )}
                <span
                  title={label}
                  aria-label={label}
                  aria-current={today ? "date" : undefined}
                  className={cn(
                    "flex h-3 w-full items-center justify-center rounded-sm text-[8px]",
                    today && "bg-sky-100",
                  )}
                >
                  {team ? (
                    <NHLLogo team={team} size={12} className="max-w-full" />
                  ) : (
                    opponent
                  )}
                </span>
              </span>
            );
          })}
        </span>
      )}
    </>
  );

  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-2 px-2 text-center",
        isUnderContract && !selection?.pressed && "rounded-lg bg-green-50",
        className,
      )}
      title={isUnderContract ? "Under contract" : undefined}
    >
      <div className="col-span-3 flex min-w-0 items-center justify-center text-sm">
        <PlayerProfileTrigger
          playerId={player.id}
          name={player.fullName}
          context={{ seasonId: seasonId ?? contract?.seasonId }}
        />
        {isUnderContract && <span className="sr-only">Under contract</span>}
        <PlayerInjuryBadge name={player.fullName} teams={player.nhlTeam} />
      </div>
      {selection ? (
        <button
          type="button"
          aria-label={selection.label}
          aria-pressed={selection.pressed}
          disabled={selection.disabled}
          onClick={selection.onToggle}
          className="col-span-3 grid min-h-11 w-full grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-x-0.5 pb-0.5 pt-1 focus-visible:ring-2 focus-visible:ring-blue-600 enabled:cursor-pointer"
        >
          {details}
        </button>
      ) : (
        details
      )}
    </div>
  );
}
