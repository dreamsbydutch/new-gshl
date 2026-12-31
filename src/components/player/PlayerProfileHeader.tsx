"use client";

import { displayPositions } from "@gshl-utils/domain/player-positions";
import { useState } from "react";
import Image from "next/image";
import type { Player } from "@gshl-types";
import type { NhlPlayerProfile } from "@gshl-lib/types/nhl-player-profile";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import {
  formatPlayerHeight,
  playerAge,
  playerBirthplace,
  playerCountryFlag,
  playerHeadshotUrl,
} from "@gshl-utils/features/player-profile";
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
  const [now] = useState(() => Date.now());
  const [failedFlag, setFailedFlag] = useState<string | null>(null);
  const height = formatPlayerHeight(nhl?.heightInInches);
  const measurements = [
    height,
    nhl?.weightInPounds ? `${nhl.weightInPounds} lbs` : null,
  ]
    .filter(Boolean)
    .join(" / ");
  const age = playerAge(nhl?.birthDate, now);
  const birthplace = playerBirthplace(
    nhl?.birthCity?.default,
    nhl?.birthStateProvince?.default,
  );
  const flag = playerCountryFlag(nhl?.birthCountry);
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
      <div className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 pt-3 sm:gap-x-5 sm:px-6">
        <div className="col-span-full flex min-w-0 items-center justify-start gap-2 pr-12 text-left">
          {nhl && (
            <PlayerTeamLogo
              src={nhl.teamLogo}
              name={nhl.fullTeamName?.default ?? "NHL team"}
              size={36}
            />
          )}
          <h3 className="text-xl font-bold leading-tight tracking-tight sm:text-3xl lg:text-4xl [@media(max-height:500px)]:text-lg">
            {player.fullName}
          </h3>
        </div>
        <div className="relative flex min-h-20 w-24 items-center justify-center self-stretch sm:w-28 [@media(max-height:500px)]:w-20">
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
              className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-white/10 text-2xl font-semibold sm:h-20 sm:w-20 sm:text-3xl [@media(max-height:500px)]:mb-1 [@media(max-height:500px)]:h-14 [@media(max-height:500px)]:w-14 [@media(max-height:500px)]:text-xl"
            >
              {initials || "—"}
            </span>
          )}
        </div>
        <div className="min-w-0 py-2">
          <div className="grid gap-1.5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 sm:text-sm [@media(max-height:500px)]:mt-1 [@media(max-height:500px)]:text-xs">
                {jersey != null && <span>#{jersey}</span>}
                <span>
                  {player.nhlPos?.length
                    ? displayPositions(player).join(", ")
                    : "-"}
                </span>
                {nhl?.shootsCatches && (
                  <span>
                    {nhl.position === "G" ? "Catches" : "Shoots"}{" "}
                    {nhl.shootsCatches === "L"
                      ? "left"
                      : nhl.shootsCatches === "R"
                        ? "right"
                        : nhl.shootsCatches}
                  </span>
                )}
                <PlayerInjuryBadge
                  name={player.fullName}
                  teams={player.nhlTeam}
                />
              </div>
            </div>
            <div
              aria-label="Player bio"
              className="space-y-1 text-xs leading-snug text-slate-300 sm:text-sm md:max-w-64 [@media(max-height:500px)]:flex [@media(max-height:500px)]:flex-wrap [@media(max-height:500px)]:gap-x-3 [@media(max-height:500px)]:space-y-0 [@media(max-height:500px)]:text-xs"
            >
              {measurements && (
                <p className="font-medium text-white">{measurements}</p>
              )}
              {(birthplace ?? nhl?.birthCountry) && (
                <p className="flex items-center gap-1.5">
                  {flag && flag.src !== failedFlag ? (
                    <Image
                      unoptimized
                      src={flag.src}
                      alt={flag.name}
                      title={flag.name}
                      width={20}
                      height={14}
                      className="h-3.5 w-5 shrink-0 object-contain"
                      onError={() => setFailedFlag(flag.src)}
                    />
                  ) : nhl?.birthCountry ? (
                    <span>{nhl.birthCountry}</span>
                  ) : null}
                  {birthplace && <span>{birthplace}</span>}
                </p>
              )}
              {age && <p title={nhl?.birthDate ?? undefined}>Age {age}</p>}
            </div>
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
