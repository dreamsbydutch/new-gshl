import type { DatabaseRecord as Row } from "../../integrations/data/records";
import { seasonCategoryKey } from "../../runtime/season-category";
import { impactDate, impactId } from "./uniform-impact";
import { frozenTeamWeekScorer, teamSeasonGrade } from "./team-period-grades";
import {
  teamAwardCandidates,
  draftMerit,
  percentile,
  standingsWeights,
} from "./team-rating-study";
import reference from "./team-opening-reference.json";

export const awardKeys = [
  "hart",
  "norris",
  "vezina",
  "calder",
  "jackAdams",
  "GMOY",
] as const;
export const awardFields = awardKeys.flatMap((k) => [k + "Rating", k + "Rk"]);
/** The standings transaction runs after aggregation. Replace just the
 * standings credit so both awards reflect the newly official table. */
export function refreshStandingsCredit(previous: Row[], updates: Row[]) {
  const regular = previous.filter((t) => t.seasonType === "RS");
  // No race is published until the whole league has recorded starts.
  if (regular.length < 2 || regular.some((t) => t.teamGrade == null)) return;
  const cohort = updates
    .filter((t) => t.seasonType === "RS")
    .map((next) => ({
      next,
      old: regular.find((t) => t.gshlTeamId === next.gshlTeamId),
    }));
  if (
    cohort.length !== regular.length ||
    new Set(cohort.map((t) => t.old)).size !== regular.length ||
    cohort.some((t) => !t.old)
  )
    throw Error("Expected complete regular-season standings for awards");
  const before = cohort.map(
    (t) => -Number(t.old!.overallRk || (cohort.length + 1) / 2),
  );
  const after = cohort.map((t) => -Number(t.next.overallRk));
  if (
    new Set(after).size !== cohort.length ||
    after.some((v) => !Number.isInteger(v) || v > -1 || v < -cohort.length)
  )
    throw Error("Invalid regular-season standings for awards");
  if (before.every((v, i) => v === after[i])) return;
  for (const key of ["hart", "GMOY"] as const) {
    const scores = cohort.map(({ old }, i) => {
      const value = old![key + "Rating"];
      if (
        (typeof value !== "number" &&
          (typeof value !== "string" || !value.trim())) ||
        !Number.isFinite(Number(value))
      )
        throw Error("Missing team award rating");
      return (
        Number(value) +
        standingsWeights[key] *
          (percentile(after, after[i]!) - percentile(before, before[i]!))
      );
    });
    cohort.forEach(({ next }, i) => {
      next[key + "Rating"] = scores[i]!;
      next[key + "Rk"] = 1 + scores.filter((v) => v > scores[i]! + 1e-9).length;
    });
  }
}
export function teamRatingFields(row: Row) {
  return Object.fromEntries(
    ["teamGrade", "teamWeeklyImpact", "BS", ...awardFields]
      .filter((k) => row[k] !== undefined && row[k] !== "")
      .map((k) => [k, row[k]]),
  );
}
export function openingSignals(
  id: string,
  projections: readonly {
    teamId: string;
    rosterScore: number;
    ownerScore: number;
  }[],
) {
  const frozen = (reference.opening as Record<string, number[]>)[id];
  if (frozen) return { openingRoster: frozen[0]!, ownerScore: frozen[1]! };
  const p = projections.find((t) => t.teamId === id);
  if (!p) throw Error("Missing preseason team projection");
  return { openingRoster: p.rosterScore, ownerScore: p.ownerScore };
}
export function frozenExposure(w: Row) {
  return (reference.calendar as Record<string, number>)[
    impactDate(w.startDate) + "|" + impactDate(w.endDate)
  ];
}
const team = (r: Row) => String(r.gshlTeamId);
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const number = (r: Row, k: string) => Number(r[k] ?? 0);
const goalie = ["W", "SVP", "GAA", "SO", "SV"];
export function draftScores(
  picks: Row[],
  totals: Row[],
  splits: Row[],
  opening: Map<string, Set<string>>,
  count: number,
) {
  const slots = new Map<number, Row[]>();
  for (const p of picks) {
    if (
      [true, "true", 1, "1"].includes(p.isSigning as string) ||
      !p.playerId ||
      !(Number(p.pick) > 0)
    )
      continue;
    const n = Number(p.pick);
    slots.set(n, [...(slots.get(n) ?? []), p]);
  }
  const players = new Map(
    totals
      .filter((t) => t.seasonType === "RS")
      .map((t) => [t.playerId, number(t, "Rating")]),
  );
  const retained = new Map(
    splits
      .filter((t) => t.seasonType === "RS")
      .map((t) => [team(t) + "|" + t.playerId, number(t, "Rating")]),
  );
  const valid = [...slots].flatMap(([pick, rows]) => {
    const resolved =
      rows.length === 1
        ? rows
        : rows.filter((r) => opening.get(team(r))?.has(String(r.playerId)));
    if (resolved.length !== 1) return [];
    const r = resolved[0]!;
    return [
      {
        id: team(r),
        pick,
        total: players.get(r.playerId) ?? 0,
        retained: retained.get(team(r) + "|" + r.playerId) ?? 0,
      },
    ];
  });
  const merit = draftMerit(valid, count);
  return (id: string) =>
    valid.filter((p) => p.id === id).map((p) => merit.get(p.pick)!);
}
export type TeamInputs = {
  year: number;
  cats: string[];
  weeks: Row[];
  days: Row[];
  teamDays: Row[];
  teamWeeks: Row[];
  seasons: Row[];
  fixtures: Row[];
  splits: Row[];
  totals: Row[];
  picks: Row[];
  standings: Row[];
  exposure: Map<string, number>;
  projections: Parameters<typeof openingSignals>[1];
  decisions: Map<string, { bad: number; alternatives: number }>;
};
export function openingRosters(days: Row[]) {
  const start = days.map((r) => impactDate(r.date)).sort()[0];
  const result = new Map<string, Set<string>>();
  for (const r of days)
    if (impactDate(r.date) === start) {
      const id = team(r);
      if (!result.has(id)) result.set(id, new Set());
      result.get(id)!.add(String(r.playerId));
    }
  return result;
}
/** Inputs belong to one season. Only derived team rows are mutated. */
export function rateTeamPeriods(input: TeamInputs) {
  const {
    year,
    weeks,
    days,
    teamDays,
    teamWeeks,
    seasons,
    fixtures,
    splits,
    totals,
    picks,
    standings,
    exposure,
    projections,
    decisions,
  } = input;
  const cats = [...new Set(input.cats.map(seasonCategoryKey))];
  const format =
    year >= 2025 ? 2025 : year >= 2021 ? 2021 : year >= 2017 ? 2017 : year;
  const score = frozenTeamWeekScorer();
  const calendar = new Map(weeks.map((w) => [impactId(w), w]));
  const starts = new Map<string, number>(),
    bad = new Map<string, number>(),
    alternatives = new Map<string, number>();
  for (const d of days) {
    const key = team(d) + "|" + d.weekId;
    if (d.posGroup === "G" && Number(d.GS) === 1)
      starts.set(key, (starts.get(key) ?? 0) + 1);
  }
  for (const d of teamDays) {
    if (calendar.get(String(d.weekId))?.weekType !== "RS") continue;
    const id = team(d),
      k = id + "|" + d.weekId,
      decision = decisions.get(id + "|" + impactDate(d.date));
    if (!decision && Number(d.GP) > 0) continue;
    d.BS = String(decision?.bad ?? 0);
    bad.set(k, (bad.get(k) ?? 0) + Number(d.BS));
    alternatives.set(
      k,
      (alternatives.get(k) ?? 0) + (decision?.alternatives ?? 0),
    );
  }
  for (const r of teamWeeks) {
    if (number(r, "GS") > 0) continue;
    r.teamGrade = null;
    r.teamWeeklyImpact = null;
  }
  const history = teamWeeks
    .filter((r) => number(r, "GS") > 0)
    .map((r) => {
      const weekId = String(r.weekId),
        key = team(r) + "|" + weekId,
        w = calendar.get(weekId)!;
      const rs = w.weekType === "RS",
        q = (starts.get(key) ?? 0) >= (year === 2015 ? 1 : 2),
        games = exposure.get(weekId)!;
      const stats = Object.fromEntries(
        [...cats, "GA", "SA", "SV", "TOI"].map((k) => [k, number(r, k)]),
      );
      const result = score({
        year,
        start: impactDate(w.startDate),
        format,
        exposure: games,
        cats,
        q,
        stats,
      });
      r.teamGrade = result.grade;
      r.teamWeeklyImpact = result.impact;
      if (rs && bad.has(key)) r.BS = String(bad.get(key));
      const championship =
        !rs &&
        fixtures.some(
          (m) =>
            m.weekId === weekId &&
            [m.homeTeamId, m.awayTeamId].includes(team(r)) &&
            ["QF", "SF", "F"].includes(String(m.gameType)),
        );
      return {
        ...result,
        id: team(r),
        weekId,
        rs,
        championship,
        games,
        q,
        stats,
        row: r,
      };
    });
  if (!seasons.length) return;
  // The live week can be ahead of the nightly season publication. Match
  // the same complete week blocks as the signed season contribution.
  const included = new Set(history);
  for (const r of seasons) {
    const candidates = history.filter(
      (t) => t.id === team(r) && t.rs === (r.seasonType === "RS"),
    );
    let excess =
      sum(candidates.map((t) => number(t.row, "GS"))) - number(r, "GS");
    if (!excess) continue;
    candidates.sort(
      (a, b) =>
        Number(calendar.get(b.weekId)!.weekNum) -
        Number(calendar.get(a.weekId)!.weekNum),
    );
    for (const t of candidates) {
      if (excess <= 0) break;
      excess -= number(t.row, "GS");
      included.delete(t);
    }
    if (excess !== 0)
      throw Error("Season grade requires matching weekly starts");
  }
  const published = history.filter((t) => included.has(t));
  const regular = seasons.filter((r) => r.seasonType === "RS");
  const regularWeeks = [
    ...new Set(published.filter((t) => t.rs).map((t) => t.weekId)),
  ];
  const rosters = openingRosters(days);
  const draft = draftScores(
    picks,
    totals,
    splits,
    rosters,
    regular.length || 2,
  );
  const evidence = [];
  for (const r of seasons) {
    const id = team(r),
      rs = r.seasonType === "RS",
      group = published.filter(
        (t) => t.id === id && (rs ? t.rs : t.championship),
      );
    if (!group.length) {
      r.teamGrade = null;
      continue;
    }
    const ids = new Set(group.map((t) => t.weekId)),
      ds = teamDays.filter((t) => team(t) === id && ids.has(String(t.weekId)));
    // Keep the original summation precision at empirical percentile ties in 30/31-club seasons.
    const frozen = (reference.scheduleTotals as Record<string, number>)[id];
    const count = (k: string) => sum(ds.map((d) => number(d, k))),
      total = sum(group.map((t) => t.games));
    const games =
      rs && frozen && Math.abs(frozen - total) < 1e-10 ? frozen : total;
    // The frozen regular-season reference stores negative GA per minute.
    // Playoffs and awards use negative GA per 60. Missing rates rank below
    // measured performances, including a genuine zero-goal shutout.
    const workload = (k: string) => (rs ? number(r, k) : count(k));
    const minutes = workload("TOI"),
      shots = workload("SA");
    const gaa = (unit: number) =>
      minutes > 0 ? (-unit * workload("GA")) / minutes : -100;
    const svp = shots > 0 ? workload("SV") / shots : -1;
    const val = Object.fromEntries(
      cats.map((k) => [
        k,
        k === "GAA"
          ? gaa(rs ? 1 : 60)
          : k === "SVP"
            ? svp
            : (rs
                ? k === "W"
                  ? count(k)
                  : sum(group.map((t) => t.stats[k]!))
                : k === "P"
                  ? count("G") + count("A")
                  : count(k)) / games,
      ]),
    );
    const performance = teamSeasonGrade(
      format,
      val,
      group.map((t) => t.impact),
      !rs,
    )!;
    r.teamGrade = performance;
    if (!rs) continue;
    const roster = rosters.get(id);
    if (!roster?.size) throw Error("Missing opening roster for team awards");
    const a = splits.filter((t) => team(t) === id && t.seasonType === "RS"),
      def = a.filter((t) => t.posGroup === "D");
    if (sum(a.map((t) => number(t, "GS"))) !== number(r, "GS"))
      throw Error("Team award player starts do not reconcile");
    const g = goalie.filter((k) => cats.includes(k)),
      line = standings.find((t) => team(t) === id && t.seasonType === "RS");
    const standing = Number(
      line?.overallRk || r.overallRk || (regular.length + 1) / 2,
    );
    r.BS = String(sum(group.map((t) => number(t.row, "BS"))));
    evidence.push({
      id,
      performance,
      standing,
      defense: cats
        .filter((k) => !goalie.includes(k))
        .map((k) =>
          sum(
            def.map((t) =>
              k === "P" ? number(t, "G") + number(t, "A") : number(t, k),
            ),
          ),
        ),
      goalieWeeks: regularWeeks.map((weekId) => {
        // A live week can have starts for only part of the league.
        const t = group.find((w) => w.weekId === weekId);
        return t?.q ? (100 * sum(g.map((k) => t.shares[k]!))) / g.length : 0;
      }),
      goalieSeason: g.map((k) =>
        k === "GAA" ? gaa(60) : k === "SVP" ? svp : number(r, k),
      ),
      missed: number(r, "MS"),
      starts: number(r, "GS"),
      bad: number(r, "BS"),
      alternatives: sum(
        group.map((t) => alternatives.get(id + "|" + t.weekId) ?? 0),
      ),
      openingRoster: openingSignals(id, projections).openingRoster,
      additionsImpact: sum(
        a
          .filter((t) => !roster.has(String(t.playerId)))
          .map((t) => number(t, "Rating")),
      ),
      draft: draft(id),
    });
  }
  if (regular.length < 2) return;
  if (evidence.length !== regular.length) {
    // A correction can invalidate an already published race.
    for (const row of regular)
      for (const field of awardFields) row[field] = null;
    return;
  }
  const grades = teamAwardCandidates(evidence);
  for (const a of grades) {
    const row = regular.find((r) => team(r) === a.id)!;
    for (const k of awardKeys) {
      const value = a[k];
      row[k + "Rating"] = value;
      row[k + "Rk"] =
        value === null
          ? null
          : 1 +
            grades.filter((v) => v[k] !== null && v[k]! > value + 1e-9).length;
    }
  }
}
