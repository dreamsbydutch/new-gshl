import { formatNhlWar as war } from "../../lib/utils/domain/nhl-war";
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
  basis: "projected" | "historical" | "conditional";
  usageBasis?: "projected" | "standard";
}) {
  return (
    <section className="space-y-3" aria-labelledby="nhl-team-talent-heading">
      <h3 id="nhl-team-talent-heading" className="text-lg font-semibold">
        {basis === "historical"
          ? "Historical NHL season contribution"
          : basis === "conditional"
            ? usageBasis === "projected"
              ? "Projected NHL team WAR"
              : "Projected WAR at standard lineup usage"
            : "Expected NHL season contribution"}
      </h3>
      <p className="text-sm text-muted-foreground">
        {basis === "historical"
          ? "Top recorded season WAR from up to 14 forwards, 8 defensemen and 2 goalies. Uses actual season contribution, without forecasts or an 82-game extrapolation. Traded players await verified club allocations."
          : basis === "conditional"
            ? usageBasis === "projected"
              ? "Fills 14 forward, 8 defense and 2 goalie slots, with NHL roster players first. Estimated deployment shares a team ice budget, including reserve rotation. Goalie roles use starts when dressed and the selected tandem's relative workload. This compares talent when available; it does not predict injuries or season participation."
              : "Fills 14 forward, 8 defense and 2 goalie slots with NHL roster players first. Standard depth slots share 180 forward, 120 defense and 60 goalie minutes per game, including reserve rotation and a 65/35 goalie split. This is a common usage scenario, not a coaching forecast."
            : "Fills 14 forward, 8 defense and 2 goalie slots: official NHL roster players first, then the highest-rated listed organizational depth. Expected WAR includes workload and participation risk; it does not predict standings."}
      </p>
      <div className="overflow-x-auto rounded-lg border">
        {basis === "conditional" ? (
          <p className="mb-3 text-xs text-muted-foreground">
            WAR 2.1 averages recalibrated WAR 2.0 and separate offensive,
            defensive and penalty projections for forwards. Defensemen and
            goalies keep WAR 2.0 rates. Players who missed last season retain
            their earlier career estimates. Negative contributions count in team
            totals.
          </p>
        ) : (
          <p className="mb-3 text-xs text-muted-foreground">
            {basis === "historical"
              ? "Recorded WAR uses the 80% WAR 2.2 adjustment for 2008?09 through 2025?26."
              : "This view retains its original season-specific replacement reference."}
          </p>
        )}
        <table className="w-full min-w-[650px] text-sm tabular-nums">
          <caption className="sr-only">
            Complete NHL team ratings ordered by{" "}
            {basis === "historical" ? "recorded season" : "projected"} WAR,
            followed by incomplete teams alphabetically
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
                {basis === "historical"
                  ? "Recorded WAR"
                  : basis === "conditional"
                    ? "Projected WAR"
                    : "Expected season WAR"}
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
                      {war(group.ratedPlayers ? group.total : null)}
                    </td>
                  ))}
                  <td
                    data-stat-group="record"
                    className="p-3 text-right font-semibold"
                  >
                    {war(team.modeledGar)}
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
                              {basis === "conditional" &&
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
                            {basis === "conditional" ? (
                              <div className="mb-2 grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem] gap-2 text-xs text-muted-foreground">
                                <span>Player</span>
                                <span className="text-right">Min/game</span>
                                <span className="text-right">
                                  Projected WAR
                                </span>
                              </div>
                            ) : null}
                            <ol className="space-y-1">
                              {[...group.roster]
                                .sort((a, b) =>
                                  basis === "conditional"
                                    ? (b.gar ?? -Infinity) -
                                        (a.gar ?? -Infinity) ||
                                      a.id.localeCompare(b.id)
                                    : 0,
                                )
                                .map((player, i) => (
                                  <li
                                    key={player.id}
                                    className={
                                      basis === "conditional"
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
                                    {basis === "conditional" ? (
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
                                        basis === "conditional" &&
                                        player.ratePer60 != null
                                          ? `${war(player.ratePer60, 4)} WAR/60 × ${player.minutesPerTeamGame?.toFixed(1)} minutes per team game × 82 games / 60`
                                          : undefined
                                      }
                                    >
                                      {war(player.gar)}
                                    </span>
                                  </li>
                                ))}
                            </ol>
                          </div>
                        ))}
                      </div>
                      {basis === "conditional" ? (
                        <p className="mt-3 text-xs text-muted-foreground">
                          Projected WAR is total contribution over an 82-game
                          healthy-team scenario.{" "}
                          {usageBasis === "projected"
                            ? "Skater minutes reflect estimated roles, normalized to the team budget, using the same player totals as the projected player leaderboard."
                            : "Minutes follow standard depth-slot weights; this comparison differs from the player leaderboard's estimated deployment."}{" "}
                          {usageBasis === "projected"
                            ? "Goalie workloads reflect starts when dressed, shared across the selected tandem. Normal backup duty is a role observation, not poor play."
                            : "Goalies use the standard 65/35 comparison policy."}
                        </p>
                      ) : null}
                      {basis === "conditional" &&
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
                          Known contribution: {war(team.knownSubtotal)} WAR.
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
                            ? "No supported season WAR: "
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
                          full-season WAR is not copied to multiple teams.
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
          ? "season contributions on recorded rosters"
          : "projections on official NHL roster and organization directory listings"}
        . Only teams with all 14 forward, 8 defense and 2 goalie ratings receive
        a rank. Partial rosters show a subtotal and follow the ranked teams in
        alphabetical order. Lower-confidence estimates remain included and make
        complete-team rankings provisional.
      </p>
    </section>
  );
}
