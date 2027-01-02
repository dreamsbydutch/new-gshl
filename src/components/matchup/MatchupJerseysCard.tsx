"use client";

import Image from "next/image";
import type { MatchupJerseysCardProps } from "@gshl-lib/types/matchup-props";
import { resolveTeamJerseyUrl } from "@gshl-utils";

export function MatchupJerseysCard({
  awayTeam,
  homeTeam,
}: MatchupJerseysCardProps) {
  const awayJerseyUrl = resolveTeamJerseyUrl(awayTeam, "away");
  const homeJerseyUrl = resolveTeamJerseyUrl(homeTeam, "home");

  if (!awayJerseyUrl && !homeJerseyUrl) {
    return null;
  }

  const sides = [
    {
      side: "away" as const,
      badge: "Away",
      team: awayTeam,
      jerseyUrl: awayJerseyUrl,
      backdropClass: "bg-slate-800/90 border-slate-700/70",
      badgeClass: "bg-white/90 text-slate-800",
    },
    {
      side: "home" as const,
      badge: "Home",
      team: homeTeam,
      jerseyUrl: homeJerseyUrl,
      backdropClass: "bg-slate-100/90 border-slate-200/80",
      badgeClass: "bg-slate-900 text-white",
    },
  ];

  return (
    <section
      aria-labelledby="matchup-jerseys-heading"
      className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm sm:rounded-2xl sm:p-4 lg:mx-auto lg:w-full lg:max-w-5xl"
    >
      <div className="mb-2 flex items-center justify-between px-1 sm:mb-3">
        <h2
          id="matchup-jerseys-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-500"
        >
          Uniform Matchup
        </h2>
        <span className="text-[11px] font-medium text-slate-400">
          Away vs. Home
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
        {sides.map(({ side, badge, team, jerseyUrl, backdropClass, badgeClass }, index) => {
          const teamName = team?.name ?? `${badge} Team`;
          const teamAbbr = team?.abbr ?? "";
          return (
            <div key={side} className="contents">
              {index === 1 ? (
                <div
                  aria-hidden="true"
                  className="font-oswald text-lg font-normal text-slate-400 sm:text-2xl"
                >
                  @
                </div>
              ) : null}
              <div className="flex min-w-0 flex-col items-center">
                <div
                  className={`relative flex w-full max-w-[220px] items-center justify-center rounded-xl border px-3 pb-2.5 pt-6 sm:px-5 sm:pb-3 sm:pt-7 ${backdropClass}`}
                >
                  <span
                    className={`absolute left-2 top-2 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider sm:text-[10px] ${badgeClass}`}
                  >
                    {badge}
                  </span>
                  {jerseyUrl ? (
                    <Image
                      src={jerseyUrl}
                      alt={`${teamName} ${side} jersey`}
                      width={180}
                      height={194}
                      className="h-28 w-auto object-contain sm:h-36"
                    />
                  ) : team?.logoUrl ? (
                    <Image
                      src={team.logoUrl}
                      alt={`${teamName} logo`}
                      width={96}
                      height={96}
                      className="h-20 w-20 object-contain sm:h-24 sm:w-24"
                    />
                  ) : (
                    <div className="flex h-28 items-center justify-center font-oswald text-xl text-slate-400 sm:h-36">
                      {teamAbbr || "?"}
                    </div>
                  )}
                </div>
                <div className="mt-1.5 w-full truncate text-center text-xs font-semibold text-slate-800 sm:text-sm">
                  {teamName}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
