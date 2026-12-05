import type { ReactNode } from "react";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import Image from "next/image";
import dynamic from "next/dynamic";
import type { StandingsTeamCardProps } from "@gshl-types";
import { useStandingsTeamPerformance } from "../../hooks/features/useStandingsTeamPerformance";

const Chart = dynamic(
  () =>
    import("./StandingsPowerMiniChart").then((m) => m.StandingsPowerMiniChart),
  {
    ssr: false,
  },
);
export function StandingsTeamPerformance({
  season,
  teamId,
  children,
  powerRank,
}: StandingsTeamCardProps & { children: ReactNode; powerRank: number | null }) {
  const { journey, chartLoading, awards, awardsLoading, inProgress } =
    useStandingsTeamPerformance(season, teamId);
  return (
    <>
      <div className="grid gap-2 border-t border-slate-200 pt-1 [@container(min-width:36rem)]:grid-cols-2">
        {children}
        <section className="min-w-0 border-t border-slate-200 pt-1 [@container(min-width:36rem)]:border-l [@container(min-width:36rem)]:border-t-0 [@container(min-width:36rem)]:pl-3">
          <h5 className="flex items-center justify-between text-xs font-semibold text-slate-800">
            Weekly power rank
            {powerRank !== null && (
              <span className="rounded bg-slate-800 px-1.5 text-[10px] font-semibold text-white">
                Power #{powerRank}
              </span>
            )}
          </h5>
          {chartLoading ? (
            <p role="status" className="text-xs text-slate-500">
              Loading ranks…
            </p>
          ) : journey?.focused?.team.id === teamId &&
            journey.chartData.some(
              (point) => "weekId" in point && typeof point[teamId] === "number",
            ) ? (
            <Chart journey={journey} teamId={teamId} />
          ) : (
            <p className="text-xs text-slate-500">No weekly ranks yet.</p>
          )}
        </section>
      </div>
      {inProgress && (
        <section className="border-t border-slate-200 pt-1.5">
          <h5 className="mb-1 text-xs font-semibold text-slate-800">
            Award contention
          </h5>
          {awardsLoading ? (
            <p role="status" className="text-xs text-slate-500">
              Loading contenders…
            </p>
          ) : awards.length ? (
            <ul className="flex gap-2 overflow-x-auto pb-1">
              {awards.map((award) => (
                <li key={award.id} className="w-20 shrink-0 text-center">
                  {award.imageUrl ? (
                    <Image
                      unoptimized
                      src={award.imageUrl}
                      alt=""
                      width={36}
                      height={36}
                      className="mx-auto size-9 object-contain"
                    />
                  ) : (
                    <span aria-hidden="true" className="block text-2xl">
                      🏆
                    </span>
                  )}
                  <span className="block text-[10px] font-semibold leading-tight">
                    {award.title}
                  </span>
                  {award.id.startsWith("player-") &&
                    award.contenders.map((player) => (
                      <span
                        className="block text-[10px] leading-tight text-slate-600"
                        key={player.id}
                      >
                        <PlayerProfileTrigger
                          playerId={player.id}
                          name={player.name}
                        />
                      </span>
                    ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No current contenders.</p>
          )}
        </section>
      )}
    </>
  );
}
