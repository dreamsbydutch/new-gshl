import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import Image from "next/image";
import { StarIcon } from "lucide-react";
import type { StarPlayer } from "@gshl-types";
import {
  formatMatchupPlayerName,
  formatMatchupPlayerPositions,
  formatStatValue,
} from "@gshl-utils";

const STAR_RANK_CONFIG = {
  1: {
    stars: "★",
    starClass: "text-2xl text-yellow-400 sm:text-4xl",
    label: "1st Star",
    cardClass: "border-yellow-200/60 bg-yellow-50/30",
  },
  2: {
    stars: "★★",
    starClass: "text-lg text-slate-300 sm:text-2xl",
    label: "2nd Star",
    cardClass: "border-slate-200/60 bg-slate-50/30",
  },
  3: {
    stars: "★★★",
    starClass: "text-xs text-amber-700/70 sm:text-sm",
    label: "3rd Star",
    cardClass: "border-amber-200/50 bg-amber-50/20",
  },
} as const;

function StarPodiumCard({
  star,
  period,
  profileContext,
}: {
  star: StarPlayer;
  period: "Day" | "Week";
  profileContext?: PlayerProfileContext;
}) {
  const config = STAR_RANK_CONFIG[star.starRank];
  const isGoalie = star.posGroup === "G";

  const statItems = isGoalie
    ? [
        { v: formatStatValue(star.W), l: "W" },
        { v: formatStatValue(star.GA), l: "GA" },
        { v: formatStatValue(star.SV), l: "SV" },
        { v: formatStatValue(star.SVP, 3), l: "SVP" },
        { v: formatStatValue(star.SO), l: "SO" },
      ]
    : [
        { v: formatStatValue(star.G), l: "G" },
        { v: formatStatValue(star.A), l: "A" },
        { v: formatStatValue(star.P), l: "P" },
        { v: formatStatValue(star.PPP), l: "PPP" },
        { v: formatStatValue(star.SOG), l: "SOG" },
        { v: formatStatValue(star.HIT), l: "HIT" },
      ];

  return (
    <div
      className={`grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 rounded-lg border px-2 py-2 text-left backdrop-blur-sm sm:flex sm:flex-col sm:items-center sm:gap-1 sm:rounded-2xl sm:p-3 sm:text-center ${config.cardClass}`}
    >
      <div
        aria-hidden="true"
        className={`relative row-span-3 self-center sm:hidden ${config.starClass}`}
      >
        <StarIcon className="h-10 w-10 fill-current" strokeWidth={1} />
        <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-slate-800">
          {star.starRank}
        </span>
      </div>
      <div
        aria-hidden="true"
        className={`hidden leading-none sm:block ${config.starClass}`}
      >
        {config.stars}
      </div>
      <div className="hidden text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400 sm:block">
        {config.label}
      </div>
      <div className="text-sm font-semibold leading-tight text-slate-800 sm:mt-1 sm:line-clamp-2">
        {profileContext ? (
          <PlayerProfileTrigger
            playerId={star.id}
            name={formatMatchupPlayerName(star)}
            context={{
              ...profileContext,
              teamId: star.gshlTeamId,
              starRank: star.starRank,
            }}
          />
        ) : (
          <PlayerProfileTrigger
            playerId={star.id}
            name={formatMatchupPlayerName(star)}
          />
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 sm:mt-0 sm:justify-center sm:text-slate-400">
        <span className="sm:hidden">{config.label} · </span>
        {star.team?.logoUrl ? (
          <Image
            src={star.team.logoUrl}
            alt={star.team.name ?? "Team"}
            width={24}
            height={24}
            className="size-5 shrink-0 object-contain sm:size-6"
          />
        ) : (
          star.team?.name
        )}
        {formatMatchupPlayerPositions(star)}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:mt-0 sm:contents">
        <div className="text-xs font-semibold tabular-nums text-slate-900 sm:mt-1 sm:text-sm">
          {formatStatValue(star.numericRating, 2)}
          <span className="ml-1 text-[10px] font-medium uppercase text-slate-600">
            {period} rating / 100
          </span>
        </div>
        <div className="contents sm:mt-0.5 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-2 sm:gap-y-0.5">
          {statItems.map(({ v, l }) => (
            <span
              key={l}
              className="whitespace-nowrap text-xs font-semibold tabular-nums text-slate-900"
            >
              {v}
              <span className="ml-0.5 font-normal text-slate-600">{l}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StarsCard({
  stars,
  title = "Three Stars",
  period = "Week",
  profileContext,
}: {
  stars: StarPlayer[];
  title?: string;
  period?: "Day" | "Week";
  profileContext?: PlayerProfileContext;
}) {
  const rankedStars = [...stars].sort((a, b) => a.starRank - b.starRank);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm sm:rounded-2xl sm:p-4">
      <div className="mb-2 sm:mb-4">
        <h2 className="font-oswald text-xl text-slate-900 sm:text-2xl">
          {title}
        </h2>
      </div>
      {stars.length === 0 ? (
        <div className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-500">
          No player performances available for this matchup yet.
        </div>
      ) : (
        <ol className="grid grid-cols-1 items-start gap-1.5 sm:grid-cols-3 sm:gap-2">
          {rankedStars.map((star) => (
            <li
              key={star.starRank}
              className={`min-w-0 ${
                star.starRank === 1
                  ? "sm:col-start-2 sm:row-start-1"
                  : star.starRank === 2
                    ? "sm:col-start-1 sm:row-start-1 sm:pt-4"
                    : "sm:col-start-3 sm:row-start-1 sm:pt-8"
              }`}
            >
              <StarPodiumCard
                star={star}
                period={period}
                profileContext={profileContext}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
