import type {
  NhlRosterTalentPlayer,
  NhlRosterTalentPosition,
  NhlRosterTalentTeam,
} from "../../types/nhl-roster-talent";

export const NHL_ROSTER_TALENT_DEPTH = { F: 14, D: 8, G: 2 } as const;
/** Player-minutes of regulation ice each position fills in a game. */
export const NHL_ICE_MINUTES = { F: 180, D: 120, G: 60 } as const;
const positions: readonly NhlRosterTalentPosition[] = ["F", "D", "G"];

/** Picks each club's lineup by player rating and rates the club by their average.
 * Players count equally within a position, and positions count by their ice time.
 * Unrated players are listed separately and never counted as zero.
 */
export function rankNhlRosterTalent(teams: readonly NhlRosterTalentTeam[]) {
  const teamIds = new Set<string>();
  const playerIds = new Set<string>();
  const nhlIds = new Set<number>();
  for (const team of teams) {
    if (!team.id || teamIds.has(team.id)) throw Error("Duplicate NHL team");
    teamIds.add(team.id);
    for (const player of team.roster) {
      if (!player.id || playerIds.has(player.id))
        throw Error("Duplicate NHL roster player");
      playerIds.add(player.id);
      if (player.nhlPlayerId !== null) {
        if (
          !Number.isSafeInteger(player.nhlPlayerId) ||
          player.nhlPlayerId <= 0 ||
          nhlIds.has(player.nhlPlayerId)
        )
          throw Error("Invalid or duplicate canonical NHL identity");
        nhlIds.add(player.nhlPlayerId);
      }
      if (
        player.rating !== null &&
        (!Number.isFinite(player.rating) || player.nhlPlayerId === null)
      )
        throw Error("NHL roster rating requires a finite value and identity");
      if (
        !["qualified", "research", "unavailable"].includes(player.status) ||
        (player.rating === null) !== (player.status === "unavailable")
      )
        throw Error("NHL roster status disagrees with its value");
    }
  }
  const result = teams.map((team) => {
    const nhlFirst = team.selectionPolicy === "nhl-first";
    const available = team.roster
      .filter(
        (p) =>
          positions.some((position) => position === p.position) &&
          (p.rating !== null || nhlFirst),
      )
      .sort(
        (a, b) =>
          (a.nhlPlayerId ?? Infinity) - (b.nhlPlayerId ?? Infinity) ||
          a.id.localeCompare(b.id),
      );
    const groups = positions.map((position) => {
      const roster = available
        .filter((p) => p.position === position)
        .sort(
          (a, b) =>
            (nhlFirst
              ? Number(b.membership === "nhl-roster") -
                Number(a.membership === "nhl-roster")
              : 0) ||
            (b.rating ?? -Infinity) - (a.rating ?? -Infinity) ||
            (a.nhlPlayerId ?? Infinity) - (b.nhlPlayerId ?? Infinity) ||
            a.id.localeCompare(b.id),
        )
        .slice(0, NHL_ROSTER_TALENT_DEPTH[position]);
      const rated = roster.flatMap((p) => p.rating ?? []);
      return {
        position,
        roster,
        rating: rated.length
          ? rated.reduce((sum, value) => sum + value, 0) / rated.length
          : null,
        required: NHL_ROSTER_TALENT_DEPTH[position],
        ratedPlayers: rated.length,
      };
    });
    const selected: NhlRosterTalentPlayer[] = groups.flatMap((g) => g.roster);
    const selectedIds = new Set(selected.map((p) => p.id));
    const slotsComplete = groups.every((g) => g.roster.length === g.required);
    const complete = slotsComplete && selected.every((p) => p.rating !== null);
    const ratedGroups = groups.flatMap(({ position, rating }) =>
      rating === null ? [] : [{ rating, minutes: NHL_ICE_MINUTES[position] }],
    );
    const knownRating = ratedGroups.length
      ? ratedGroups.reduce((sum, g) => sum + g.rating * g.minutes, 0) /
        ratedGroups.reduce((sum, g) => sum + g.minutes, 0)
      : null;
    const unmodeled = team.roster
      .filter((p) =>
        nhlFirst
          ? selectedIds.has(p.id) && p.rating === null
          : !available.includes(p),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const researchPlayers = selected.filter((p) => p.status === "research");
    return {
      id: team.id,
      name: team.name,
      abbr: team.abbr,
      groups,
      selected,
      unmodeled,
      unallocated: [...(team.unallocated ?? [])].sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
      researchPlayers,
      outsideDepth: available.filter((p) => !selectedIds.has(p.id)),
      complete,
      slotsComplete,
      /** Average of the rated players, even when some slots are missing. */
      knownRating,
      provisional:
        !complete ||
        unmodeled.length > 0 ||
        researchPlayers.length > 0 ||
        (team.unallocated?.length ?? 0) > 0 ||
        team.populationComplete === false,
      rating: complete ? knownRating : null,
    };
  });
  result.sort(
    (a, b) =>
      Number(b.complete) - Number(a.complete) ||
      (a.complete && b.complete ? b.rating! - a.rating! : 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
  let previous: number | null = null;
  let rank = 0;
  return result.map((team, i) => {
    if (team.complete && team.rating !== previous) rank = i + 1;
    previous = team.rating;
    return { ...team, rank: team.complete ? rank : null };
  });
}
