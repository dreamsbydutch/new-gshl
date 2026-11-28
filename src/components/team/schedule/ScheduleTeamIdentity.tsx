import Image from "next/image";
import type { TeamScheduleTeamSummary } from "@gshl-types";
import { shouldDisplayRank } from "@gshl-utils";

export function ScheduleTeamIdentity({
  team,
  fallbackName,
  rank,
  away = false,
}: {
  team?: TeamScheduleTeamSummary;
  fallbackName: string;
  rank?: number | null;
  away?: boolean;
}) {
  const name = team?.name ?? fallbackName;
  return (
    <span className="flex min-w-0 items-center gap-2.5 text-left">
      <span className="relative inline-flex size-8 shrink-0 items-center justify-center sm:size-10">
        {team?.logoUrl ? (
          <Image
            src={team.logoUrl}
            alt=""
            width={40}
            height={40}
            className="size-full object-contain"
          />
        ) : (
          <span
            aria-hidden="true"
            className="text-xs font-semibold text-slate-500"
          >
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
        {shouldDisplayRank(rank) && (
          <span className="absolute -right-1 -top-0.5 rounded bg-white px-1 text-[10px] font-bold tabular-nums leading-tight text-slate-900 ring-1 ring-slate-200">
            <span className="sr-only">Power rank </span>#{rank}
          </span>
        )}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {away && "@ "}
        {name}
      </span>
    </span>
  );
}
