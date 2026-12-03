"use client";

import { useState } from "react";
import Image from "next/image";
import type { Player } from "@gshl-types";
import type { NhlPlayerProfile } from "@gshl-lib/types/nhl-player-profile";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { playerHeadshotUrl } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import { PlayerInjuryBadge } from "./PlayerInjuryBadge";

export function PlayerProfileHeader({
  player,
  nhl,
  context,
}: {
  player: Player;
  nhl?: NhlPlayerProfile;
  context: PlayerProfileContext;
}) {
  const photo = playerHeadshotUrl(player.nhlApiId);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const initials = `${player.firstName?.[0] ?? ""}${player.lastName?.[0] ?? ""}`;
  const jersey = nhl?.sweaterNumber;
  return (
    <section
      aria-label="Player identity"
      className="relative isolate shrink-0 overflow-hidden bg-slate-950 text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-cyan-900/60 via-slate-900 to-slate-950"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -top-10 select-none text-[180px] font-black leading-none text-white/5 sm:text-[240px]"
      >
        {jersey}
      </div>
      <div className="relative flex items-center gap-4 px-4 pt-4 sm:gap-6 sm:px-6 sm:pt-5 [@media(max-height:500px)]:gap-3 [@media(max-height:500px)]:pt-2">
        <div className="relative flex h-28 w-24 shrink-0 items-center justify-center self-end sm:h-40 sm:w-40 [@media(max-height:500px)]:h-16 [@media(max-height:500px)]:w-16">
          {photo && photo !== failedPhoto ? (
            <Image
              unoptimized
              src={photo}
              alt={`${player.fullName} headshot`}
              width={320}
              height={320}
              onError={() => setFailedPhoto(photo)}
              className="absolute bottom-0 h-full w-full object-contain object-bottom drop-shadow-xl"
            />
          ) : (
            <span
              aria-label="Player photo unavailable"
              className="mb-4 flex h-20 w-20 items-center justify-center rounded-full border border-white/20 bg-white/10 text-2xl font-semibold sm:h-28 sm:w-28 sm:text-4xl [@media(max-height:500px)]:mb-1 [@media(max-height:500px)]:h-14 [@media(max-height:500px)]:w-14 [@media(max-height:500px)]:text-xl"
            >
              {initials || "—"}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 pb-4 sm:pb-6 [@media(max-height:500px)]:pb-2">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-cyan-100/80 [@media(max-height:500px)]:hidden">
            {nhl && (
              <PlayerTeamLogo
                src={nhl.teamLogo}
                name={nhl.fullTeamName?.default ?? "NHL team"}
                size={28}
              />
            )}
          </div>
          <h3 className="text-2xl font-bold leading-tight tracking-tight sm:text-4xl [@media(max-height:500px)]:text-lg">
            {player.fullName}
          </h3>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300 sm:text-sm [@media(max-height:500px)]:mt-1 [@media(max-height:500px)]:text-xs">
            {jersey != null && <span>#{jersey}</span>}
            <span>
              {nhl?.position ?? player.nhlPos?.join(" / ") ?? player.posGroup}
            </span>
            {nhl?.birthCountry && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] tracking-wide">
                {nhl.birthCountry}
              </span>
            )}
            <PlayerInjuryBadge name={player.fullName} teams={player.nhlTeam} />
          </div>
          {context.weekId && (
            <p className="mt-3 text-xs font-medium text-amber-200 [@media(max-height:500px)]:mt-1">
              {context.weekLabel ?? "Selected week"}
              {context.starRank ? ` · Star #${context.starRank}` : ""}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
