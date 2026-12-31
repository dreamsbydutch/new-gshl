import { validNhlExposure } from "../../../../src/lib/utils/domain/nhl-nightly-validation";
import { NHL_HOCKEY_OVERALL_VERSION } from "../../../../src/lib/utils/domain/rating-versions";
import type { loadHockeyOverallPublication } from "../../integrations/nhl/hockey-overall-publication";

type Plan = Awaited<
  ReturnType<typeof loadHockeyOverallPublication>
>["plans"][number];

/** A report fetched too early stays provisional even if it sits on disk for weeks. */
export function reusableGameReport(
  gameDay: string | undefined,
  fetchedAt: string,
  today: string,
) {
  if (!gameDay) return false;
  const fetched = Date.parse(fetchedAt);
  const threshold = Date.parse(gameDay) + 3 * 86400000;
  return fetched >= threshold && threshold <= Date.parse(today);
}

/** Only an unambiguous lag can trigger the ordinary season refresh. */
export function nativeStatsBehind(
  counts: Map<string, number>,
  games: Record<string, number>,
) {
  if (counts.size !== 32 || Object.keys(games).length !== 32) return false;
  let behind = false;
  for (const [team, n] of counts) {
    const stored = games[team];
    if (
      !Number.isSafeInteger(n) ||
      n < 1 ||
      !Number.isSafeInteger(stored) ||
      stored === undefined ||
      stored < 0 ||
      stored > n
    )
      return false;
    if (stored < n) behind = true;
  }
  return behind;
}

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
    modelVersion !== NHL_HOCKEY_OVERALL_VERSION ||
    !/^[a-f0-9]{64}$/.test(sourceHash) ||
    !(Date.parse(through) <= sourceFetchedAt)
  )
    throw Error("Unexpected reviewed model");
  let saving = 0,
    goalieMinutes = 0;
  const rows = plan.results
    .filter((x) => x.hockeyOverall.qualification === "ranked")
    .map((x) => {
      const minutes =
        Math.round(x.minutes * x.hockeyOverall.coverage.officialMinutes * 100) /
        100;
      if (
        !x.name.trim() ||
        !x.team.trim() ||
        x.status !== "rated" ||
        x.hockeyOverall.sourceStatus !== "rated" ||
        x.seasonValue === null ||
        !Number.isFinite(x.seasonValue) ||
        !Number.isSafeInteger(x.nhlPlayerId) ||
        x.nhlPlayerId <= 0 ||
        !["F", "D", "G"].includes(x.position) ||
        !validNhlExposure({ games: x.games, minutes }, 2026, through)
      )
        throw Error("Invalid ranked player");
      if (x.position === "G") {
        const value = x.hockeyOverall.components?.saving;
        if (typeof value !== "number" || !Number.isFinite(value))
          throw Error("Missing goalie saving component");
        saving += value;
        goalieMinutes += x.minutes * x.hockeyOverall.coverage.officialMinutes;
      }
      return {
        name: x.name,
        team: x.team,
        nhlPlayerId: x.nhlPlayerId,
        position: x.position,
        games: x.games,
        minutes,
        goalsAboveReplacement: x.seasonValue,
      };
    })
    .sort((a, b) => a.nhlPlayerId - b.nhlPlayerId);
  if (
    !goalieMinutes ||
    !Number.isFinite(saving) ||
    new Set(rows.map((r) => r.nhlPlayerId)).size !== rows.length
  )
    throw Error("Invalid ranked population");
  return {
    seasonStartYear: 2026,
    through,
    unrankedIds: plan.results
      .filter((x) => x.hockeyOverall.qualification !== "ranked")
      .map((x) => x.nhlPlayerId),
    goalieSavingPer60: (saving * 60) / goalieMinutes,
    modelVersion,
    sourceFetchedAt,
    sourceHash,
    rows,
  };
}

/** Revisit final reports once two days have elapsed, before they enter the stable cache. */
export function needsHockeyRefresh(
  through: string,
  previous: { through: string; sourceFetchedAt: number },
  today: string,
) {
  const review = Date.parse(through) + 2 * 86400000;
  return (
    previous.through !== through ||
    (Date.parse(today) >= review && previous.sourceFetchedAt < review)
  );
}
