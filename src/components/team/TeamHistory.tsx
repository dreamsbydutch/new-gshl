"use client";

import type { TeamHistoryProps } from "@gshl-types";
import { useTeamHistoryData, useTeamHistoryRows } from "@gshl-hooks";
import { TeamHistorySkeleton } from "@gshl-skeletons";
import { FilterDropdowns } from "./history/FilterDropdowns";
import { HistoryMatchupList } from "./history/HistoryMatchupList";
import { RecordDisplay } from "./history/RecordDisplay";

export function TeamHistoryContainer({ teamInfo }: TeamHistoryProps) {
  const {
    controls,
    opponents,
    schedule,
    fullSchedule,
    teams,
    winLossRecord,
    isDataReady,
  } = useTeamHistoryData({ teamInfo });
  const rows = useTeamHistoryRows(schedule);

  if (!isDataReady) {
    return <TeamHistorySkeleton />;
  }

  return (
    <section className="mx-auto w-full max-w-5xl">
      <FilterDropdowns {...controls} />
      {opponents.length > 0 && (
        <details className="mt-2 border-t text-xs">
          <summary className="cursor-pointer py-2.5 font-semibold">
            Head-to-head records ({opponents.length})
          </summary>
          <p className="mb-1 text-slate-500">
            Select opponents to combine their games. Records reflect the other
            filters.
          </p>
          <div className="mb-2 grid sm:grid-cols-2 sm:gap-x-6">
            {opponents.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={controls.filters.opponent.includes(o.value)}
                className="flex min-h-9 items-center justify-between border-t border-slate-100 px-2 hover:bg-slate-50 aria-pressed:bg-slate-100"
                onClick={() => controls.toggle("opponent", o.value)}
              >
                <span>{o.name}</span>
                <strong className="tabular-nums">{o.record}</strong>
              </button>
            ))}
          </div>
        </details>
      )}
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-x-3 border-t py-2 text-xs"
      >
        <strong className="tabular-nums">
          {schedule.length} of {fullSchedule.length} matchups
        </strong>
        {winLossRecord.some(Boolean) && (
          <RecordDisplay winLossRecord={winLossRecord} />
        )}
      </div>

      <HistoryMatchupList rows={rows} teams={teams} teamInfo={teamInfo} />
    </section>
  );
}
