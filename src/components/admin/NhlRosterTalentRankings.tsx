import { formatGoalsValue as goals } from "../../lib/utils/domain/hockey-value";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type { NhlRosterTalentPlayer } from "@gshl-lib/types/nhl-roster-talent";
import { Fragment } from "react";
import type { useNormalizedNhlRosters } from "../../hooks/features/useNormalizedNhlRosters";

function TalentPlayerName({
  player,
}: {
  player: Pick<NhlRosterTalentPlayer, "id" | "playerName">;
}) {
  return player.id.startsWith("nhl:") ? (
    <PlayerProfileTrigger
      nhlId={Number(player.id.slice(4))}
      name={player.playerName}
    />
  ) : (
    <PlayerProfileTrigger playerId={player.id} name={player.playerName} />
  );
}

function TalentPlayerList({
  players,
}: {
  players: readonly Pick<NhlRosterTalentPlayer, "id" | "playerName">[];
}) {
  return players.map((player, index) => (
    <Fragment key={player.id}>
      {index > 0 && ", "}
      <TalentPlayerName player={player} />
    </Fragment>
  ));
}

export function NhlRosterTalentRankings({
  teams,
  basis,
  usageBasis = "standard",
}: {
  teams: ReturnType<typeof useNormalizedNhlRosters>["talentTeams"];
  basis: "historical" | "current";
  usageBasis?: "projected" | "standard";
}) {
  return (
    <section className="space-y-3" aria-labelledby="nhl-team-talent-heading">
      <h3 id="nhl-team-talent-heading" className="text-lg font-semibold">
        {basis === "historical" ? "Team value that season" : "Team value now"}
      </h3>
      <p className="text-sm text-muted-foreground">
        Goals above a team of fringe NHL players over 82 games.{" "}
        {basis === "historical"
          ? "Adds up each player's Goals Added that season for up to 14 forwards, 8 defensemen and 2 goalies. Shorter seasons are scaled to 82 games. Players with several clubs are listed but not counted."
          : usageBasis === "projected"
            ? "Fills 14 forward, 8 defense and 2 goalie slots, NHL roster players first. Each player's Hockey Talent is counted over the ice time they are likely to get, out of one budget per team. It assumes everyone is healthy."
            : "Fills 14 forward, 8 defense and 2 goalie slots, NHL roster players first. Every team gets the same ice time by slot, with goalies split 65/35. It compares rosters and does not forecast coaching."}
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[650px] text-sm tabular-nums">
          <caption className="sr-only">
            Complete NHL teams ordered by Goals Added, followed by incomplete
            teams alphabetically
          </caption>
          <thead className="bg-gray-100 text-left">
            <tr>
              <th scope="col" className="p-3">
                Rank (complete teams)
              </th>
              <th scope="col" className="p-3">
                Team
              </th>
              <th
                data-stat-group="rating"
                scope="col"
                className="p-3 text-right"
              >
                Forwards
              </th>
              <th
                data-stat-group="rating"
                scope="col"
                className="p-3 text-right"
              >
                Defense
              </th>
              <th
                data-stat-group="rating"
                scope="col"
                className="p-3 text-right"
              >
                Goalies
              </th>
              <th
                data-stat-group="record"
                scope="col"
                className="p-3 text-right"
                aria-sort={
                  teams.some((team) => !team.complete) ? "other" : "descending"
                }
              >
                Goals Added
              </th>
              <th scope="col" className="p-3 text-right">
                Roster F / D / G
              </th>
              <th scope="col" className="p-3 text-right">
                Unrated slots
              </th>
              <th scope="col" className="p-3">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <Fragment key={team.id}>
                <tr className="border-t">
                  <td className="p-3">{team.rank ?? "\u2014"}</td>
                  <th scope="row" className="p-3 text-left font-medium">
                    {team.name}
                  </th>
                  {team.groups.map((group) => (
                    <td
                      data-stat-group="rating"
                      key={group.position}
                      className="p-3 text-right"
                    >
                      {goals(group.ratedPlayers ? group.total : null)}
                    </td>
                  ))}
                  <td
                    data-stat-group="record"
                    className="p-3 text-right font-semibold"
                  >
                    {goals(team.modeledGar)}
                  </td>
                  <td className="whitespace-nowrap p-3 text-right">
                    {team.groups
                      .map((group) => group.roster.length)
                      .join(" / ")}
                  </td>
                  <td className="p-3 text-right">
                    {team.unmodeled.length + team.unallocated.length}
                  </td>
                  <td className="whitespace-nowrap p-3">
                    {!team.slotsComplete
                      ? "Missing roster slots"
                      : usageBasis === "projected" &&
                          "usageComplete" in team &&
                          !team.usageComplete
                        ? "Incomplete deployment"
                        : !team.complete
                          ? "Incomplete ratings"
                          : team.provisional
                            ? "Provisional"
                            : "Full roster"}
                  </td>
                </tr>
                <tr>
                  <td colSpan={9} className="px-3 pb-3">
                    <details>
                      <summary className="cursor-pointer text-blue-700 underline">
                        View rated roster
                      </summary>
                      <div className="mt-3 grid gap-5 xl:grid-cols-3">
                        {team.groups.map((group) => (
                          <div key={group.position}>
                            <h4 className="mb-2 font-semibold">
                              {group.position === "F"
                                ? "Forwards"
                                : group.position === "D"
                                  ? "Defensemen"
                                  : "Goalies"}
                              {basis === "current" &&
                              usageBasis === "projected" &&
                              "allocationBasis" in group &&
                              (group.allocationBasis === "standard-fallback" ||
                                group.allocationBasis ===
                                  "partial-projected") ? (
                                <span className="ml-2 text-xs font-normal text-muted-foreground">
                                  Includes standard usage
                                </span>
                              ) : null}
                            </h4>
                            {basis === "current" ? (
                              <div className="mb-2 grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem] gap-2 text-xs text-muted-foreground">
                                <span>Player</span>
                                <span className="text-right">Min/game</span>
                                <span className="text-right">Goals Added</span>
                              </div>
                            ) : null}
                            <ol className="space-y-1">
                              {[...group.roster]
                                .sort((a, b) =>
                                  basis === "current"
                                    ? (b.gar ?? -Infinity) -
                                        (a.gar ?? -Infinity) ||
                                      a.id.localeCompare(b.id)
                                    : 0,
                                )
                                .map((player, i) => (
                                  <li
                                    key={player.id}
                                    className={
                                      basis === "current"
                                        ? "grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem] gap-2"
                                        : "flex justify-between gap-3"
                                    }
                                  >
                                    <span>
                                      {i + 1}.{" "}
                                      <TalentPlayerName player={player} />
                                      {player.membership ? (
                                        <span className="ml-1 text-xs text-muted-foreground">
                                          {player.membership === "nhl-roster"
                                            ? "NHL"
                                            : "Depth"}
                                        </span>
                                      ) : null}
                                    </span>
                                    {basis === "current" ? (
                                      <span
                                        className="text-right"
                                        title={
                                          group.position === "G"
                                            ? usageBasis === "projected" &&
                                              "allocationBasis" in player &&
                                              player.allocationBasis ===
                                                "projected"
                                              ? `${(((player.minutesPerTeamGame ?? 0) * 82) / 60).toFixed(1)} full-game equivalents. Role estimated from starts when dressed and normalized across this tandem; not an absence penalty.`
                                              : "Standard 65/35 comparison split or missing-role fallback"
                                            : usageBasis === "projected" &&
                                                "projectedMinutesPerAppearance" in
                                                  player &&
                                                typeof player.projectedMinutesPerAppearance ===
                                                  "number"
                                              ? `Forecast: ${player.projectedMinutesPerAppearance.toFixed(1)} minutes per appearance. Displayed minutes are normalized to the team budget.`
                                              : "Standard depth-slot allocation; no individual deployment forecast is used"
                                        }
                                      >
                                        {player.minutesPerTeamGame?.toFixed(
                                          1,
                                        ) ?? "\u2014"}
                                      </span>
                                    ) : null}
                                    <span
                                      className="text-right"
                                      title={
                                        basis === "current" &&
                                        player.ratePer60 != null
                                          ? `${player.ratePer60.toFixed(2)} goals per 60 × ${player.minutesPerTeamGame?.toFixed(1)} minutes per team game × 82 games / 60`
                                          : undefined
                                      }
                                    >
                                      {goals(player.gar)}
                                    </span>
                                  </li>
                                ))}
                            </ol>
                          </div>
                        ))}
                      </div>
                      {basis === "current" ? (
                        <p className="mt-3 text-xs text-muted-foreground">
                          {usageBasis === "projected"
                            ? "Skater minutes follow estimated roles and goalie minutes follow starts when dressed, scaled to the team's ice time."
                            : "Minutes follow standard lineup slots."}
                        </p>
                      ) : null}
                      {basis === "current" &&
                      "allocationBasis" in team &&
                      (team.allocationBasis === "standard-fallback" ||
                        team.allocationBasis === "partial-projected") ? (
                        <p className="mt-3 text-muted-foreground">
                          Deployment estimates are incomplete. Missing estimates
                          keep standard slot shares; known roles use the
                          remaining budget. This comparison is unranked.
                        </p>
                      ) : null}
                      {!team.complete ? (
                        <p className="mt-3">
                          Known contribution: {goals(team.knownSubtotal)} goals.
                          Missing position slots are not filled with zero.
                        </p>
                      ) : null}
                      {team.researchPlayers.length ? (
                        <p className="mt-3 text-muted-foreground">
                          Lower-confidence ratings (included in total):{" "}
                          <TalentPlayerList players={team.researchPlayers} />.
                        </p>
                      ) : null}
                      {team.unmodeled.length ? (
                        <p className="mt-3 text-muted-foreground">
                          {basis === "historical"
                            ? "No Hockey Season rating: "
                            : "Unrated selected players: "}
                          <TalentPlayerList players={team.unmodeled} />.{" "}
                          {basis === "historical"
                            ? "Their contribution remains unknown."
                            : "Their roster slots are retained. The team total is incomplete."}
                        </p>
                      ) : null}
                      {team.unallocated.length ? (
                        <p className="mt-3 text-muted-foreground">
                          Club contribution not yet allocated:{" "}
                          <TalentPlayerList players={team.unallocated} />. Their
                          season value is not copied to several teams.
                        </p>
                      ) : null}
                    </details>
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">
        Rankings compare available{" "}
        {basis === "historical"
          ? "each season's players by club"
          : "official NHL rosters and organization listings"}
        . Only teams with all 14 forward, 8 defense and 2 goalie ratings receive
        a rank. Partial rosters show a subtotal and follow the ranked teams in
        alphabetical order. Lower-confidence estimates remain included and make
        complete-team rankings provisional.
      </p>
    </section>
  );
}
