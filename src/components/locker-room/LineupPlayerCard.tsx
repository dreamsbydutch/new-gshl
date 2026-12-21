"use client";

import { FittedPlayerName } from "@gshl-components/player/FittedPlayerName";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerInjuryBadge } from "@gshl-components/player/PlayerInjuryBadge";
import {
  categories,
  goalieCategories,
  type indexCategories,
  type indexRosterRatings,
} from "@gshl-utils/features/roster-categories";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import type { rosterContractOutlook } from "@gshl-utils/features/team-roster";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { formatNHLLeaderStat } from "@gshl-utils/features/nhl-leaders";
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

function formatCardStat(label: string, value: number | null | undefined) {
  if (value == null) return "–";
  if (label === "TOI") return Math.round(value / 60);
  if (label === "SV%")
    return formatPlayerProfileStat(value, 3).replace(/^0\./, ".");
  return formatPlayerProfileStat(value, label === "GAA" ? 2 : 0);
}

function skaterStatSize(value: string) {
  if (value.length >= 5) return "text-[length:min(11px,4.3cqw)]";
  if (value.length === 4) return "text-[length:min(11px,5cqw)]";
  if (value.length === 3) return "text-[length:min(11px,6.7cqw)]";
  return "text-[length:min(11px,9cqw)]";
}

export function LineupPlayerCard({
  player,
  contract,
  isUnderContract,
  outlook,
  showSalaries,
  nhlTeamByAbbr,
  className,
  layout = "roster",
  seasonId,
  selection,
  categoryLookup,
  ratingLookup,
  categoryRanks = false,
  schedule,
}: {
  player: Pick<
    Player,
    "id" | "fullName" | "overallRating" | "overallRk" | "salary"
  > & {
    nhlPos: string[];
    nhlApiId?: string | null;
    posGroup?: string;
    nhlTeam: string | string[];
    isSignable?: boolean;
  };
  contract?: Contract;
  isUnderContract: boolean;
  outlook?: ReturnType<typeof rosterContractOutlook>;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  className?: string;
  layout?: "roster" | "waiver";
  seasonId?: string;
  categoryRanks?: boolean;
  categoryLookup?: ReturnType<typeof indexCategories>;
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  schedule?: readonly {
    date: string;
    header?: { date: string; today: boolean; past: boolean };
    today: boolean;
    past: boolean;
    opponents: ReadonlyMap<string, string>;
  }[];
  selection: {
    label: string;
    pressed: boolean;
    disabled: boolean;
    onToggle: () => void;
  };
}) {
  const playerNhlAbbr = getPlayerNhlAbbreviation(player.nhlTeam);
  const goalie = player.posGroup === "G" || player.nhlPos?.includes("G");
  const labels = goalie ? goalieCategories : categories;
  const values = categoryLookup?.(
    player.nhlApiId,
    player.fullName,
    playerNhlAbbr,
    goalie,
  );
  const iceTime =
    goalie && !categoryRanks ? values?.[goalieCategories.indexOf("TOI")] : null;
  const iceTimeTitle =
    iceTime == null ? undefined : formatNHLLeaderStat("TOI", iceTime);
  const playerNhlTeam = playerNhlAbbr
    ? nhlTeamByAbbr.get(playerNhlAbbr)
    : undefined;
  const playerSalary = toNumber(player.salary, 0);
  const shouldShowSalaryBadge =
    showSalaries && player.isSignable && playerSalary > 0;
  const metric = ratingLookup?.(
    player.id,
    player.nhlApiId,
    player.fullName,
    playerNhlAbbr,
    goalie,
  );
  const rating = ratingLookup ? metric?.value : player.overallRating;
  const ratingValue =
    typeof rating === "number" && Number.isFinite(rating)
      ? formatNumber(rating, 2)
      : "--";

  const summary = (
    <>
      <span className="text-2xs">{player.nhlPos?.toString() ?? ""}</span>
      <NHLLogo team={playerNhlTeam} size={16} />
      <span
        className={cn(
          "max-w-fit place-self-center whitespace-nowrap rounded-lg px-1 text-2xs",
          ratingLookup
            ? (playerRatingTier(metric?.rank, metric?.group)?.class ??
                getRosterRatingClass(null))
            : getRosterRatingClass(player.overallRk),
        )}
      >
        <span className="sr-only">
          {ratingLookup ? "NHL rating " : "Overall rating "}
        </span>
        {ratingValue}
        {metric && (
          <span className="sr-only">
            , rank {metric.rank} among{" "}
            {metric.group === "G"
              ? "goalies"
              : metric.group === "D"
                ? "defensemen"
                : "forwards"}
          </span>
        )}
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
    </>
  );
  const waiver = layout === "waiver";
  const breakdown = (
    <>
      {categoryLookup && (
        <span
          className={cn(
            "col-span-3 mt-0.5 grid w-full whitespace-nowrap border-t border-slate-200 pt-0.5 tabular-nums leading-[14px] [container-type:inline-size]",
            goalie
              ? "auto-cols-max grid-flow-col justify-around"
              : cn("grid-cols-7", !waiver && "gap-x-0.5"),
          )}
        >
          {labels.map((label, i) => {
            const secondary =
              goalie && ["GA", "SV", "SA", "TOI"].includes(label);
            const value = String(
              categoryRanks && values?.[i] != null
                ? values[i]
                : formatCardStat(label, values?.[i]),
            );
            return (
              <span
                key={label}
                className={cn(
                  "flex min-w-0 flex-col items-center",
                  label === "TOI" && "[@container(max-width:179px)]:hidden",
                )}
              >
                <span
                  className={cn(
                    "font-medium tracking-tighter text-slate-500",
                    secondary
                      ? "text-[length:min(8px,5cqw)]"
                      : waiver
                        ? "text-[length:min(9px,6cqw)]"
                        : "text-[length:min(9px,6.1cqw)]",
                  )}
                >
                  {label}
                </span>
                <span
                  title={
                    categoryRanks
                      ? label + " rank: " + value
                      : label === "TOI"
                        ? iceTimeTitle
                        : undefined
                  }
                  className={cn(
                    "font-semibold tracking-tight text-slate-900",
                    !goalie
                      ? skaterStatSize(value)
                      : secondary
                        ? "text-[length:min(8px,5cqw)]"
                        : "text-[length:min(11px,8cqw)]",
                  )}
                >
                  {value}
                </span>
              </span>
            );
          })}
        </span>
      )}
      {schedule && schedule.length > 0 && (
        <span
          className={cn(
            "col-span-3 mt-0.5 grid w-full grid-cols-7 border-t border-slate-200 pt-0.5 tabular-nums",
            waiver ? "text-[11px] leading-[14px]" : "text-[9px] leading-3",
          )}
        >
          {schedule.map(({ date, header, today, past, opponents }) => {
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
                      header.past && "opacity-20",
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
                    "flex w-full items-center justify-center rounded-sm",
                    waiver ? "h-4 text-[9px]" : "h-3 text-[8px]",
                    past && "opacity-20",
                    today && "bg-sky-100",
                  )}
                >
                  {team ? (
                    <NHLLogo
                      team={team}
                      size={waiver ? 16 : 12}
                      className="max-w-full"
                    />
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

  const profile = (
    <>
      <PlayerProfileTrigger
        playerId={player.id}
        name={player.fullName}
        context={{ seasonId: seasonId ?? contract?.seasonId }}
      >
        <FittedPlayerName name={player.fullName} className="max-w-full" />
      </PlayerProfileTrigger>
      {isUnderContract && (
        <span className="sr-only">{outlook?.label ?? "Under contract"}</span>
      )}
      <PlayerInjuryBadge name={player.fullName} teams={player.nhlTeam} />
    </>
  );

  if (waiver) {
    const hasBreakdown = Boolean(categoryLookup) || Boolean(schedule?.length);
    return (
      <div
        className={cn(
          "relative grid min-h-14 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-x-2 rounded-lg px-2 py-1.5 text-center",
          !selection.pressed && "hover:bg-slate-50",
        )}
      >
        <div
          className={cn(
            "relative z-10 flex min-w-0 max-w-full items-center justify-self-center text-sm",
            hasBreakdown && "self-end",
          )}
        >
          {profile}
        </div>
        <button
          type="button"
          aria-label={selection.label}
          aria-pressed={selection.pressed}
          title={iceTimeTitle && `TOI ${iceTimeTitle}`}
          disabled={selection.disabled}
          onClick={selection.onToggle}
          className={cn(
            "grid w-full min-w-0 grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-x-0.5 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-600",
            hasBreakdown && "col-start-1 row-start-2 self-start pt-1",
          )}
        >
          {summary}
        </button>
        {hasBreakdown && (
          <div className="pointer-events-none col-start-2 row-span-2 row-start-1 grid min-w-0 grid-cols-3 border-l border-slate-200 pl-2 [&>span:first-child]:mt-0 [&>span:first-child]:border-t-0 [&>span:first-child]:pt-0">
            {breakdown}
          </div>
        )}
      </div>
    );
  }

  const details = (
    <>
      {summary}
      {breakdown}
    </>
  );
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-2 px-2 text-center",
        isUnderContract &&
          !selection.pressed && ["rounded-lg", outlook?.shade ?? "bg-green-50"],
        className,
      )}
      title={isUnderContract ? (outlook?.label ?? "Under contract") : undefined}
    >
      <div className="col-span-3 flex min-w-0 items-center justify-center text-sm">
        {profile}
      </div>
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
    </div>
  );
}
