import type { loadHockeyOverallPublication } from "../../integrations/nhl/hockey-overall-publication";

type Plan = Awaited<
  ReturnType<typeof loadHockeyOverallPublication>
>["plans"][number];

export function assertTeamGames(
  counts: Map<string, number>,
  games: Record<string, number>,
) {
  if (
    counts.size !== 32 ||
    Object.keys(games).length !== 32 ||
    [...counts].some(
      ([team, n]) => !Number.isSafeInteger(n) || n < 1 || games[team] !== n,
    )
  )
    throw Error("Waiting for complete NHL stats");
}

export function publicTalent(plan: Plan, through: string) {
  const { nhlSeason, modelVersion, sourceFetchedAt, sourceHash } =
    plan.metadata;
  if (
    nhlSeason !== 20262027 ||
    plan.season.status !== "ready" ||
    plan.metadata.gameType !== 2 ||
    modelVersion !== "nhl-hockey-overall-reviewed-v1" ||
    !/^[a-f0-9]{64}$/.test(sourceHash) ||
    !(Date.parse(through) <= sourceFetchedAt)
  )
    throw Error("Unexpected reviewed model");
  const rows = plan.results
    .filter((x) => x.hockeyOverall.qualification === "ranked")
    .map((x) => {
      const minutes =
        Math.round(x.minutes * x.hockeyOverall.coverage.officialMinutes * 100) /
        100;
      if (
        x.status !== "rated" ||
        x.hockeyOverall.sourceStatus !== "rated" ||
        x.seasonValue === null ||
        !Number.isFinite(x.seasonValue) ||
        !Number.isSafeInteger(x.nhlPlayerId) ||
        x.nhlPlayerId <= 0 ||
        !["F", "D", "G"].includes(x.position) ||
        !Number.isSafeInteger(x.games) ||
        x.games < 1 ||
        !Number.isFinite(minutes) ||
        minutes <= 0
      )
        throw Error("Invalid ranked player");
      return {
        nhlPlayerId: x.nhlPlayerId,
        position: x.position,
        games: x.games,
        minutes,
        goalsAboveReplacement: x.seasonValue,
      };
    })
    .sort((a, b) => a.nhlPlayerId - b.nhlPlayerId);
  if (
    !rows.length ||
    new Set(rows.map((r) => r.nhlPlayerId)).size !== rows.length
  )
    throw Error("Invalid ranked population");
  return {
    seasonStartYear: 2026,
    through,
    modelVersion,
    sourceFetchedAt,
    sourceHash,
    rows,
  };
}
