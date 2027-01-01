"use client";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { Button, ErrorBoundary } from "@gshl-ui";
import { formatUsdDollars as dollars } from "@gshl-utils";
import { useNormalizedNhlRosters } from "../../hooks/features/useNormalizedNhlRosters";
import { NhlRosterTalentRankings } from "./NhlRosterTalentRankings";
import { NhlExplorerError } from "../nhl/NhlExplorerError";
export function NormalizedNhlRosters() {
  return (
    <ErrorBoundary
      fallbackMessage="Unknown NHL roster error"
      fallback={(error, reset) => (
        <NhlExplorerError error={error} reset={reset} />
      )}
    >
      <RosterContent />
    </ErrorBoundary>
  );
}
function RosterContent() {
  const view = useNormalizedNhlRosters();
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <div>
        <h2 className="text-2xl font-bold">NHL team strength and cap hits</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {view.mode === "historical"
            ? "Historical season teams"
            : view.mode === "future"
              ? "Future signed commitments"
              : "Current roster assignments"}{" "}
          · {view.seasonStartYear}–{String(view.seasonStartYear + 1).slice(-2)}{" "}
          contracts. Each player’s normalized AAV averages their full contract
          at a $100 million cap, using your saved season ceilings. Team totals
          add those values.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {view.mode === "historical"
            ? "Uses each player's stored NHL season team, including retired players. This is a season roster comparison, not an opening-day snapshot. Missing or multiple team assignments appear under review and are not allocated to a team."
            : view.mode === "future"
              ? "Shows only contracts covering the selected season, assigned to the player's current team. These are partial commitments, not a forecast of a full roster; future trades and unsigned deals are not included."
              : "Shows active players with stored NHL team assignments, including contracted prospects."}{" "}
          These roster totals do not include retained salary, buyouts, or other
          team cap adjustments.
          {view.mode !== "historical"
            ? " Update players from PuckPedia to refresh current assignments."
            : ""}
        </p>
      </div>
      <div
        role="group"
        aria-label="NHL team strength view"
        className="flex flex-wrap gap-2"
      >
        <Button
          variant={view.mode === "current" ? "default" : "outline"}
          aria-pressed={view.mode === "current"}
          onClick={() => view.setSeasonStartYear(view.currentYear)}
        >
          Current projections
        </Button>
        <Button
          variant={view.mode === "historical" ? "default" : "outline"}
          aria-pressed={view.mode === "historical"}
          disabled={view.latestHistoricalYear === undefined}
          onClick={() => {
            if (
              view.latestHistoricalYear !== undefined &&
              view.mode !== "historical"
            )
              view.setSeasonStartYear(view.latestHistoricalYear);
          }}
        >
          Historical contribution
        </Button>
      </div>
      {view.mode === "current" && (
        <div
          role="group"
          aria-label="Ice time basis"
          className="flex flex-wrap gap-2"
        >
          <Button
            variant={view.usageBasis === "projected" ? "default" : "outline"}
            aria-pressed={view.usageBasis === "projected"}
            onClick={() => view.setUsageBasis("projected")}
          >
            Projected ice time
          </Button>
          <Button
            variant={view.usageBasis === "standard" ? "default" : "outline"}
            aria-pressed={view.usageBasis === "standard"}
            onClick={() => view.setUsageBasis("standard")}
          >
            Standard ice time
          </Button>
        </div>
      )}
      <label className="block text-sm">
        <span className="mb-1 block font-medium">NHL season</span>
        <select
          className="rounded border bg-background px-3 py-2"
          value={view.seasonStartYear}
          onChange={(event) =>
            view.setSeasonStartYear(Number(event.target.value))
          }
        >
          {view.seasons.map((year) => (
            <option key={year} value={year}>
              {year}–{String(year + 1).slice(-2)}
            </option>
          ))}
        </select>
      </label>
      {view.isLoading ? (
        <p role="status" className="rounded-lg border p-6">
          Loading season data… {view.loaded.toLocaleString()} players loaded.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium">
                Find a team or player
              </span>
              <input
                className="w-full rounded border px-3 py-2 sm:w-80"
                value={view.search}
                onChange={(event) => view.setSearch(event.target.value)}
                placeholder="Team or player name"
              />
            </label>
            <p className="text-sm text-muted-foreground">
              {view.teamCount} teams · {view.playerCount} players
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {view.calculatedPlayers} of {view.playerCount} players have
            calculated normalized values.
            {view.unassignedPlayers
              ? ` ${view.unassignedPlayers} players need a team assignment review.`
              : ""}
            {view.calculatedPlayers < view.playerCount
              ? " Missing contracts are excluded from subtotals; a dash means no value is available."
              : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            Teams with complete contract data appear first, highest to lowest.
            Search keeps each matching team’s full roster and total.
          </p>
          {!view.teams.length ? (
            <p>No teams or players match your search.</p>
          ) : null}
          {view.mode === "current" && view.organizationError ? (
            <div role="alert" className="rounded-lg border p-3">
              <p>{view.organizationError}</p>
              <Button
                variant="outline"
                className="mt-2"
                onClick={view.retryOrganizations}
              >
                Retry NHL rosters
              </Button>
            </div>
          ) : null}
          {view.ratingsFailed ? (
            <div role="alert" className="rounded-lg border p-3">
              <p>Hockey ratings could not load.</p>
              <Button
                variant="outline"
                className="mt-2"
                onClick={view.retryRatings}
              >
                Retry hockey ratings
              </Button>
            </div>
          ) : view.talentUnavailable ? (
            <p role="status" className="text-sm text-muted-foreground">
              {view.mode === "historical"
                ? `Team ratings start in ${view.firstRatedYear}–${String(view.firstRatedYear + 1).slice(-2)}, the first season with hockey ratings.`
                : "Team ratings are waiting for this season's hockey ratings."}
            </p>
          ) : view.mode !== "future" && view.talentTeams.length ? (
            <NhlRosterTalentRankings
              teams={view.talentTeams}
              basis={view.mode === "historical" ? "historical" : "current"}
              usageBasis={view.usageBasis}
            />
          ) : null}
          {view.teams.map((team) => (
            <details
              key={team.id}
              className="rounded-lg border"
              open={view.search.trim() ? true : undefined}
            >
              <summary className="cursor-pointer p-4">
                <span className="font-semibold">{team.name}</span>
                <span className="ml-3 text-sm">
                  {team.roster.length} players ·{" "}
                  {dollars(
                    team.roster.length && !team.calculatedPlayers
                      ? null
                      : team.normalizedTotal,
                  )}{" "}
                  normalized{" "}
                  {view.mode === "future"
                    ? "signed commitments"
                    : team.complete && view.mode === "current"
                      ? "total"
                      : "subtotal"}
                </span>
                {!team.complete && team.roster.length ? (
                  <span className="ml-3 text-sm text-amber-700">
                    Incomplete: {team.missing} players need data or review
                  </span>
                ) : null}
              </summary>
              {team.roster.length ? (
                <div className="overflow-x-auto px-4 pb-4">
                  <table className="w-full min-w-[600px] text-sm">
                    <caption className="sr-only">
                      {team.name} roster and normalized cap hits
                    </caption>
                    <thead>
                      <tr className="border-b text-left">
                        <th className="p-2">Player</th>
                        <th className="p-2">Position</th>
                        <th className="p-2">Contract</th>
                        <th className="p-2 text-right">Season cap hit</th>
                        <th className="p-2 text-right">Normalized AAV</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.roster.map((player) => (
                        <tr key={player.id} className="border-b">
                          <th scope="row" className="p-2 text-left font-medium">
                            <PlayerProfileTrigger
                              playerId={player.id}
                              name={player.playerName}
                            />
                          </th>
                          <td className="p-2">{player.position}</td>
                          <td className="p-2">
                            {player.contract
                              ? `${player.contract.startSeasonStartYear}–${String(player.contract.expirySeasonStartYear + 1).slice(-2)}`
                              : "—"}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {dollars(player.capHit)}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {dollars(player.normalizedAav)}
                            {player.usesProfileContract ? (
                              <div className="text-xs text-muted-foreground">
                                Stored player profile
                              </div>
                            ) : null}
                            {player.reason ? (
                              <div className="text-xs text-amber-700">
                                {player.reason}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold">
                        <th colSpan={3} className="p-2 text-left">
                          {view.mode === "future"
                            ? "Signed commitments"
                            : `Roster ${team.complete && view.mode === "current" ? "total" : "subtotal"}`}
                        </th>
                        <td className="p-2 text-right tabular-nums">
                          {dollars(
                            team.roster.length === team.missingCapHits
                              ? null
                              : team.capHitTotal,
                          )}
                          {team.missingCapHits ? " (partial)" : ""}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {dollars(
                            team.calculatedPlayers
                              ? team.normalizedTotal
                              : null,
                          )}
                          {!team.complete ? " (partial)" : ""}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="px-4 pb-4 text-sm text-muted-foreground">
                  No signed commitments for this season are stored for this
                  team.
                </p>
              )}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
