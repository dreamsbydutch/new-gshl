"use client";

import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { CircleDollarSign } from "lucide-react";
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
}: {
  player: Player;
  contract?: Contract;
  isUnderContract: boolean;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  className?: string;
  seasonId?: string;
  selection?: {
    label: string;
    pressed: boolean;
    disabled: boolean;
    onToggle: () => void;
  };
}) {
  const playerNhlAbbr = getPlayerNhlAbbreviation(player);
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
    </>
  );

  return (
    <div className={cn("grid grid-cols-2 px-2 text-center", className)}>
      <div className="col-span-3 text-sm">
        <PlayerProfileTrigger
          playerId={player.id}
          name={player.fullName}
          context={{ seasonId: seasonId ?? contract?.seasonId }}
        />
        {isUnderContract && (
          <span
            className="ml-1 inline-block align-middle text-emerald-700"
            title="Under contract"
          >
            <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Under contract</span>
          </span>
        )}
        <PlayerInjuryBadge name={player.fullName} teams={player.nhlTeam} />
      </div>
      {selection ? (
        <button
          type="button"
          aria-label={selection.label}
          aria-pressed={selection.pressed}
          disabled={selection.disabled}
          onClick={selection.onToggle}
          className="col-span-3 mt-2 grid min-h-12 w-full grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 enabled:cursor-pointer enabled:hover:border-sky-600 disabled:opacity-60 aria-pressed:border-current aria-pressed:bg-transparent"
        >
          {details}
        </button>
      ) : (
        details
      )}
      {shouldShowSalaryBadge ? (
        <div
          className={cn(
            "col-span-3 my-1 rounded-xl px-2 py-1 text-2xs font-semibold tracking-wide shadow-sm",
            contract?.expiryStatus === ContractStatus.RFA
              ? "bg-orange-100 text-orange-900 ring-1 ring-orange-300"
              : "bg-slate-100 text-slate-900 ring-1 ring-slate-200",
          )}
        >
          {formatMoney(getDisplayedRosterSalary(playerSalary, contract))}
        </div>
      ) : null}
    </div>
  );
}
