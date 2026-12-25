"use client";

import type { TeamHistoryProps } from "@gshl-types";
import { useTeamHistoryData, useTeamHistoryRows } from "@gshl-hooks";
import { TeamHistorySkeleton } from "@gshl-skeletons";
import { FilterDropdowns } from "./history/FilterDropdowns";
import { HistoryMatchupList } from "./history/HistoryMatchupList";
import { RecordDisplay } from "./history/RecordDisplay";

export function TeamHistoryContainer({ teamInfo }: TeamHistoryProps) {
  const {
    venue,
    setVenue,
    outcome,
    setOutcome,
    opponents,
    seasonOptions,
    selectedSeasonIds,
    setSelectedSeasonIds,
    gameTypeValue,
    setGameTypeValue,
    ownerValue,
    setOwnerValue,
    gameTypeOptions,
    ownerOptions,
    schedule,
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
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Matchups</h2>
        <button
          type="button"
          className="min-h-9 text-xs underline"
          onClick={() => {
            setVenue("");
            setOutcome("");
            setGameTypeValue("");
            setOwnerValue("");
            setSelectedSeasonIds(seasonOptions.map((s) => s.id));
          }}
        >
          Reset filters
        </button>
      </div>
      <FilterDropdowns
        seasonOptions={seasonOptions}
        selectedSeasonIds={selectedSeasonIds}
        setSelectedSeasonIds={setSelectedSeasonIds}
        gameTypeValue={gameTypeValue}
        setGameTypeValue={setGameTypeValue}
        ownerValue={ownerValue}
        setOwnerValue={setOwnerValue}
        gameTypeOptions={gameTypeOptions}
        ownerOptions={ownerOptions}
      />

      <div className="mt-2 grid grid-cols-2 gap-2">
        <select
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
          aria-label="Venue"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        >
          <option value="">Home and away</option>
          <option>Home</option>
          <option>Away</option>
        </select>
        <select
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
          aria-label="Result"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
        >
          <option value="">All results</option>
          <option>Win</option>
          <option>Loss</option>
          <option>Tie</option>
          <option>Pending</option>
        </select>
      </div>
      {opponents.length > 0 && (
        <details className="mt-2 border-y text-xs">
          <summary className="cursor-pointer py-2.5 font-semibold">
            Head-to-head records · All opponents
          </summary>
          <div className="mb-2 grid sm:grid-cols-2 sm:gap-x-6">
            {opponents.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={o.value === ownerValue}
                className="flex min-h-9 items-center justify-between border-t border-slate-100 px-2 hover:bg-slate-50 aria-pressed:bg-slate-100"
                onClick={() =>
                  setOwnerValue(o.value === ownerValue ? "" : o.value)
                }
              >
                <span>{o.name}</span>
                <strong className="tabular-nums">{o.record}</strong>
              </button>
            ))}
          </div>
        </details>
      )}
      <div aria-live="polite">
        <RecordDisplay winLossRecord={winLossRecord} />
      </div>

      <HistoryMatchupList rows={rows} teams={teams} teamInfo={teamInfo} />
    </section>
  );
}
