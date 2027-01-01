"use client";

import { displayPositions } from "@gshl-utils/domain/player-positions";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { CircleDollarSign } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerInjuryBadge } from "@gshl-components/player/PlayerInjuryBadge";
import { PlayerTradeBlockBadge } from "@gshl-components/player/PlayerTradeBlockBadge";
import type { Contract, NHLTeam, Player } from "@gshl-types";
import { RATING_NAMES } from "@gshl-utils/domain/rating-names";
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
}: {
  player: Player;
  contract?: Contract;
  isUnderContract: boolean;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  className?: string;
  seasonId?: string;
}) {
  const playerNhlAbbr = getPlayerNhlAbbreviation(player);
  const playerNhlTeam = playerNhlAbbr
    ? nhlTeamByAbbr.get(playerNhlAbbr)
    : undefined;
  const playerSalary = toNumber(player.salary, 0);
  const shouldShowSalaryBadge =
    showSalaries && player.isSignable && playerSalary > 0;
  const ratingValue =
    typeof player.currentRating === "number" &&
    Number.isFinite(player.currentRating)
      ? formatNumber(player.currentRating, 2)
      : "--";

  return (
    <div className={cn("grid grid-cols-3 px-2 text-center", className)}>
      <div className="col-span-3 flex min-w-0 items-center justify-center gap-1 text-sm">
        <PlayerProfileTrigger
          playerId={player.id}
          name={player.fullName}
          context={{ seasonId: seasonId ?? contract?.seasonId }}
        />
        {isUnderContract && (
          <span
            className="inline-block shrink-0 align-middle text-emerald-700"
            title="Under contract"
          >
            <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Under contract</span>
          </span>
        )}
        <PlayerTradeBlockBadge playerId={player.id} />
        <PlayerInjuryBadge name={player.fullName} teams={player.nhlTeam} />
      </div>
      <div className="text-2xs">{displayPositions(player).join(",")}</div>
      <div>
        <NHLLogo team={playerNhlTeam} size={16} />
      </div>
      <div
        className={cn(
          "max-w-fit place-self-center rounded-lg px-2 text-2xs",
          getRosterRatingClass(player.currentRk),
        )}
        title={RATING_NAMES.overall.description}
      >
        OVR {ratingValue}
      </div>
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
