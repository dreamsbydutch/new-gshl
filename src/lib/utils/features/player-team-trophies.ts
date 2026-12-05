import type { AwardsList, GSHLTeam, TeamAward } from "@gshl-types";
import type { PlayerHistorySplit } from "@gshl-lib/types/player-history";
import { getTeamAwardTeam } from "../../config/awards";

const teamTrophies = new Map<AwardsList, string>([
  ["gshlCup", "GSHL Cup"],
  ["president", "President's Trophy"],
  ["sunview", "Two-Seven-Six Trophy"],
  ["hickory", "Unit 4 Trophy"],
]);

export function playerTeamTrophies(
  awards: readonly TeamAward[],
  teams: readonly GSHLTeam[],
  splits: readonly PlayerHistorySplit[],
) {
  const wins = new Map<
    string,
    { award: AwardsList; seasonId: string; label: string; team: GSHLTeam }
  >();
  for (const award of awards) {
    const label = teamTrophies.get(award.award);
    if (!label) continue;
    const team = getTeamAwardTeam(award, teams);
    const phase = award.award === "gshlCup" ? "PO" : "RS";
    if (
      team?.seasonId !== award.seasonId ||
      !splits.some(
        (row) =>
          row.teamId === team.id &&
          row.seasonId === award.seasonId &&
          row.phase === phase &&
          (Number(row.stats.days) > 0 || Number(row.stats.GP) > 0),
      )
    )
      continue;
    wins.set(`${award.seasonId}:${award.award}:${team.id}`, {
      award: award.award,
      seasonId: award.seasonId,
      label,
      team,
    });
  }
  return [...wins.values()];
}
