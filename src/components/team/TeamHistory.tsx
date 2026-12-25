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

  const selectedOpponents =
    controls.groups
      .find((g) => g.key === "opponent")
      ?.options.filter((o) => controls.filters.opponent.includes(o.value)) ??
    [];
  const noMeetings =
    selectedOpponents.length > 0 && selectedOpponents.every((o) => !o.hasGames);
  return (
    <section className="mx-auto w-full max-w-5xl">
      <FilterDropdowns {...controls} />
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

      {!fullSchedule.length ? (
        <p className="py-6 text-sm text-slate-500">
          No matchups are recorded for this owner.
        </p>
      ) : noMeetings ? (
        <p className="py-6 text-sm text-slate-500">
          No head-to-head games are recorded for this selection.{" "}
          <button
            type="button"
            className="min-h-9 underline"
            onClick={() => controls.select("opponent", [])}
          >
            Show all opponents
          </button>
        </p>
      ) : (
        <HistoryMatchupList rows={rows} teams={teams} teamInfo={teamInfo} />
      )}
    </section>
  );
}
