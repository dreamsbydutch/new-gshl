"use client";

import { useMemo } from "react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { useNHLLeadersData } from "@gshl-hooks/features/useNHLLeadersData";
import { StandingsSkeleton } from "@gshl-skeletons";
import type { NHLLeader, NHLLeaderStat } from "@gshl-lib/types/nhl-leaders";
import { cn } from "@gshl-utils";
import {
  formatNHLLeaderStat,
  getNHLLeaderStat,
  selectNHLLeaders,
  selectQualifiedNHLGoalies,
} from "@gshl-utils/features/nhl-leaders";

const SKATER_BOARDS: readonly { stat: NHLLeaderStat; label: string }[] = [
  { stat: "P", label: "Points" },
  { stat: "G", label: "Goals" },
  { stat: "A", label: "Assists" },
  { stat: "PPP", label: "Power Play Points" },
  { stat: "SOG", label: "Shots on Goal" },
  { stat: "HIT", label: "Hits" },
  { stat: "BLK", label: "Blocked Shots" },
  { stat: "TOI", label: "Time on Ice / GP" },
];

const GOALIE_BOARDS: readonly {
  stat: NHLLeaderStat;
  label: string;
  qualified?: boolean;
}[] = [
  { stat: "W", label: "Wins" },
  { stat: "GAA", label: "Goals Against Avg", qualified: true },
  { stat: "SVP", label: "Save %", qualified: true },
  { stat: "SV", label: "Saves" },
];

function NHLLeaderCard({
  label,
  stat,
  players,
}: {
  label: string;
  stat: NHLLeaderStat;
  players: readonly NHLLeader[];
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
        <h3 className="text-sm font-bold text-slate-900">{label}</h3>
        <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
          {stat === "SVP" ? "SV%" : stat === "TOI" ? "TOI/G" : stat}
        </span>
      </header>
      {players.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-xs text-slate-500">
          No NHL stats recorded yet.
        </p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {players.map((player, index) => {
            const teamAbbrev =
              player.team.split(",").pop()?.trim() ?? player.team;
            const statValue = getNHLLeaderStat(player, stat);
            return (
              <li
                key={`${stat}-${player.id}`}
                className={cn(
                  "flex items-center gap-2.5 px-3.5 py-2",
                  index === 0 && "bg-slate-50/70",
                )}
              >
                <span
                  className={cn(
                    "w-4 shrink-0 text-center text-xs font-bold tabular-nums",
                    index === 0 ? "text-slate-950" : "text-slate-400",
                  )}
                >
                  {index + 1}
                </span>
                {teamAbbrev ? (
                  <NHLLogo
                    team={{ name: teamAbbrev, logoUrl: "" }}
                    size={20}
                    className="!mx-0 shrink-0"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {player.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <span>{player.team}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{player.stats.GP} GP</span>
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-mono text-sm tabular-nums",
                    index === 0
                      ? "font-extrabold text-slate-950"
                      : "font-semibold text-slate-700",
                  )}
                >
                  {formatNHLLeaderStat(stat, statValue)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function NHLLeaders() {
  const { data, isLoading, error, retry, selectedSeason, maxTeamGamesPlayed } =
    useNHLLeadersData();

  const skaterBoards = useMemo(() => {
    const skaters = data?.skaters ?? [];
    return SKATER_BOARDS.map(({ stat, label }) => ({
      stat,
      label,
      players: selectNHLLeaders(skaters, stat, 5),
    }));
  }, [data?.skaters]);

  const goalieBoards = useMemo(() => {
    const goalies = data?.goalies ?? [];
    return GOALIE_BOARDS.map(({ stat, label, qualified }) => ({
      stat,
      label,
      players: qualified
        ? selectQualifiedNHLGoalies(goalies, stat, maxTeamGamesPlayed).slice(
            0,
            5,
          )
        : selectNHLLeaders(goalies, stat, 5),
    }));
  }, [data?.goalies, maxTeamGamesPlayed]);

  if (isLoading) return <StandingsSkeleton />;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 py-5">
      <div className="border-b border-slate-200 pb-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          {selectedSeason?.name ?? "NHL"} Official Stats
        </p>
        <h2 className="mt-0.5 text-lg font-bold text-slate-950">
          NHL scoring leaders
        </h2>
      </div>

      {error ? (
        <p role="alert" className="text-center text-sm text-slate-600">
          {error}{" "}
          <button type="button" className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      ) : null}

      {data && !data.skaters.length && !data.goalies.length ? (
        <p className="py-10 text-center text-sm text-slate-500">
          NHL scoring leaders are not available yet for this season.
        </p>
      ) : (
        <>
          <section
            aria-labelledby="nhl-skater-leaders-heading"
            className="space-y-3"
          >
            <h3
              id="nhl-skater-leaders-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              Skaters
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {skaterBoards.map((board) => (
                <NHLLeaderCard
                  key={`nhl-skater-${board.stat}`}
                  label={board.label}
                  stat={board.stat}
                  players={board.players}
                />
              ))}
            </div>
          </section>

          <section
            aria-labelledby="nhl-goalie-leaders-heading"
            className="space-y-3"
          >
            <h3
              id="nhl-goalie-leaders-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              Goalies
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {goalieBoards.map((board) => (
                <NHLLeaderCard
                  key={`nhl-goalie-${board.stat}`}
                  label={board.label}
                  stat={board.stat}
                  players={board.players}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
