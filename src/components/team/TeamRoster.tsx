"use client";

import type { TeamRosterProps } from "@gshl-types";
import { useTeamRosterView } from "@gshl-hooks";
import { RosterReserveSection } from "./roster/RosterReserveSection";
import { RatingLegend } from "./roster/RatingLegend";
import { RosterLineup } from "./roster/RosterLineup";

export function TeamRoster({
  players,
  contracts,
  currentTeam,
  showSalaries = false,
  showContractIcons = false,
}: TeamRosterProps) {
  const {
    benchPlayers,
    irPlayers,
    injuryStatus,
    rankingsAsOf,
    contractByPlayerId,
    contractedPlayerIds,
    currentRoster,
    nhlTeamByAbbr,
    teamLineup,
  } = useTeamRosterView({
    players,
    contracts,
    currentTeam,
    showContractIcons,
  });

  return (
    <section className="mx-auto max-w-md" aria-labelledby="team-roster-heading">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="team-roster-heading" className="text-base font-semibold">
          Roster
        </h2>
        <span className="text-xs text-slate-500">
          {currentRoster.length} players
        </span>
      </div>
      {currentRoster.length === 0 && (
        <p className="py-6 text-sm text-slate-500">
          No players on this roster.
        </p>
      )}

      {rankingsAsOf && (
        <p className="mb-2 text-xs text-slate-500">
          Ranks as of {new Date(rankingsAsOf).toLocaleString()}
        </p>
      )}
      {injuryStatus && (
        <p role="status" className="mb-2 text-xs text-slate-500">
          {injuryStatus}
        </p>
      )}
      <RosterLineup
        teamLineup={teamLineup}
        contractByPlayerId={contractByPlayerId}
        contractedPlayerIds={contractedPlayerIds}
        showSalaries={showSalaries}
        nhlTeamByAbbr={nhlTeamByAbbr}
        seasonId={currentTeam?.seasonId}
      />

      <RosterReserveSection
        title="Bench"
        players={benchPlayers}
        contractByPlayerId={contractByPlayerId}
        contractedPlayerIds={contractedPlayerIds}
        showSalaries={showSalaries}
        nhlTeamByAbbr={nhlTeamByAbbr}
        seasonId={currentTeam?.seasonId}
      />

      <RosterReserveSection
        title="IR"
        players={irPlayers}
        contractByPlayerId={contractByPlayerId}
        contractedPlayerIds={contractedPlayerIds}
        showSalaries={showSalaries}
        nhlTeamByAbbr={nhlTeamByAbbr}
        seasonId={currentTeam?.seasonId}
      />

      <RatingLegend />
    </section>
  );
}
