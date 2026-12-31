import { meanNullable } from "../core/data";
import { gradeExpectations, slotExpectations } from "./performance-value";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  gshlPerformanceRating,
} from "./gshl-performance-rating";
import {
  RATING_PROJECTION_REVISION,
  isContributionVersion,
  supportsRatingPeriod,
  MARKET_RATING_VERSION,
  PLAYER_SEASON_MARKET_VERSION,
  PLAYOFF_RATING_VERSION,
} from "./rating-versions";
import fit from "../../../../scripts/src/runtime/draft-outcome-fit.json";
import type {
  CalderBreakdown,
  DraftPublishedGrade,
  DraftClassReview,
  DraftForecast,
  DraftPickGrade,
  DraftMeritPick,
  DraftImpactInput,
  DraftPickMerit,
} from "../../types/draft-history";
export { slotExpectations } from "./performance-value";
export const DRAFT_BENCHMARK_VERSION = fit.version + ":" + fit.through;
export const draftBoardKey = (id: string, start: number) =>
  "draft-v1:" + id + ":" + start;

export const DRAFT_GM_WEIGHT = 0.17;
export const DRAFT_MIN_PROGRESS = 0.25;

const dayMs = 86400000;
function draftDate(value: unknown) {
  return value instanceof Date
    ? value.getTime()
    : typeof value === "number"
      ? value
      : typeof value === "string"
        ? Date.parse(value)
        : NaN;
}

/** Use the least advanced team's published days, capped by completed schedule days.
 * The end of the regular season, not the end of playoffs, locks the final scale. */
export function draftProgress(
  weeks: readonly {
    weekType?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    gameDays?: unknown;
  }[],
  rows: readonly { days?: unknown }[],
  today: string,
  seasonEnd: unknown,
) {
  const cutoff = Date.parse(today);
  if (draftDate(seasonEnd) < cutoff) return 1;
  let scheduled = 0,
    elapsed = 0;
  for (const week of weeks) {
    if (week.weekType !== "RS") continue;
    const start = draftDate(week.startDate),
      end = draftDate(week.endDate);
    const span = (end - start) / dayMs + 1;
    if (!Number.isSafeInteger(span) || span <= 0) return 0;
    const games = Number(week.gameDays);
    const weight =
      Number.isSafeInteger(games) && games > 0 && games <= span ? games : span;
    scheduled += weight;
    elapsed +=
      weight * Math.min(1, Math.max(0, (cutoff - start) / dayMs / span));
  }
  if (!scheduled || !rows.length || !Number.isFinite(elapsed)) return 0;
  const observed = Math.min(...rows.map((r) => Number(r.days)));
  return Number.isFinite(observed) && observed > 0
    ? Math.min(observed, elapsed) / scheduled
    : 0;
}

function provisionalRating(score: number, progress: number) {
  return progress === 1 ? score : 50 + progress * (score - 50);
}
export function isDraftSigning(value: unknown) {
  return ["true", "1", "yes", "on", "y"].includes(
    String(value).trim().toLowerCase(),
  );
}
export function rankBalance(values: readonly number[], value: number) {
  if (
    !values.length ||
    !Number.isFinite(value) ||
    values.some((v) => !Number.isFinite(v))
  )
    throw Error("Expected finite observations");
  return values.reduce((s, v) => s + Math.sign(value - v), 0);
}

export function percentile(values: readonly number[], value: number) {
  return 50 + (50 * rankBalance(values, value)) / values.length;
}

export type DraftContribution = {
  pick: number;
  total: number;
  retained: number;
};

/** Compare a selection with other nearby non-keeper picks in its own draft.
 * Include known unused picks at zero. Missing or disputed identities should
 * be resolved or excluded explicitly before calling this function. */
export function draftMerit(
  picks: readonly DraftContribution[],
  teamCount: number,
) {
  if (
    !Number.isInteger(teamCount) ||
    teamCount < 2 ||
    picks.some(
      (p) =>
        !Number.isInteger(p.pick) ||
        p.pick < 1 ||
        !Number.isFinite(p.total) ||
        !Number.isFinite(p.retained),
    ) ||
    new Set(picks.map((t) => t.pick)).size !== picks.length
  )
    throw Error("Invalid draft pool");
  const sorted = [...picks].sort((a, b) => a.pick - b.pick);
  const retained = sorted.map((p) => p.retained),
    total = sorted.map((p) => p.total);
  const expected = slotExpectations(total, teamCount);
  // Keep decimal ties across window sizes, well below stored impact precision.
  const surplus = sorted.map((p, i) =>
    Number((p.total - expected[i]!).toFixed(10)),
  );
  return new Map(
    sorted.map((p, i) => [
      p.pick,
      0.5 * percentile(surplus, surplus[i]!) +
        0.3 * percentile(retained, p.retained) +
        0.2 * percentile(total, p.total),
    ]),
  );
}

const team = (r: { gshlTeamId?: unknown }) => String(r.gshlTeamId);
const teamPlayer = (r: DraftImpactInput) => team(r) + "|" + String(r.playerId);
function draftSlots(picks: readonly DraftMeritPick[]) {
  const slots = new Map<number, DraftMeritPick[]>();
  for (const p of picks) {
    if (
      isDraftSigning(p.isSigning) ||
      !p.playerId ||
      !p.gshlTeamId ||
      !(Number(p.pick) > 0)
    )
      continue;
    const n = Number(p.pick);
    slots.set(n, [...(slots.get(n) ?? []), p]);
  }
  return slots;
}

export function disputedDraftTeams(picks: readonly DraftMeritPick[]) {
  return new Set(
    [...draftSlots(picks).values()]
      .filter((group) => group.length > 1)
      .flatMap((group) => group.map(team)),
  );
}
/** Walk backwards, restoring each pick after comparing it with the best
 * remaining projection at the chosen position. */
export function draftAlternatives(
  board: ReadonlyMap<string, DraftForecast>,
  picks: readonly DraftMeritPick[],
) {
  const order = picks
    .filter(
      (p) => p.playerId && !isDraftSigning(p.isSigning) && Number(p.pick) > 0,
    )
    .sort((a, b) => Number(b.pick) - Number(a.pick));
  const taken = new Set(order.map((p) => String(p.playerId)));
  const best = new Map<string, number>();
  function restore(f: DraftForecast) {
    if (f.position && f.impact != null)
      best.set(
        f.position,
        Math.max(f.impact, best.get(f.position) ?? -Infinity),
      );
  }
  for (const [id, f] of board) if (!taken.has(id)) restore(f);
  const selected = new Map<string, DraftForecast>();
  for (const p of order) {
    const id = String(p.playerId),
      f = board.get(id);
    if (!f) continue;
    const alternative = f.position ? best.get(f.position) : undefined;
    selected.set(
      id,
      f.impact != null && alternative != null
        ? { ...f, alternativeGap: Number((f.impact - alternative).toFixed(6)) }
        : f,
    );
    restore(f);
  }
  return selected;
}

/** Decode the full pool before resolving alternatives, including undrafted players. */
export function frozenDraftBoard(rankings: unknown) {
  if (!Array.isArray(rankings) || !rankings.length)
    throw Error("Missing frozen draft board");
  const [header, ...rows] = rankings as unknown[];
  if (
    !header ||
    typeof header !== "object" ||
    !("strength" in header) ||
    typeof header.strength !== "number" ||
    !Number.isFinite(header.strength) ||
    header.strength <= 0
  )
    throw Error("Invalid draft class strength");
  // Original v1 boards predate the explicit benchmark tag.
  if (
    "benchmarkVersion" in header &&
    header.benchmarkVersion !== DRAFT_BENCHMARK_VERSION
  )
    throw Error("Incompatible draft benchmark version");
  const board = new Map<string, DraftForecast>();
  for (const row of rows) {
    if (!Array.isArray(row)) throw Error("Invalid frozen forecast");
    const [id, rank, impact, position] = row as unknown[];
    if (
      typeof id !== "string" ||
      !id.trim() ||
      board.has(id) ||
      (rank !== null &&
        (typeof rank !== "number" ||
          !Number.isSafeInteger(rank) ||
          rank < 1)) ||
      (impact !== null &&
        (typeof impact !== "number" || !Number.isFinite(impact))) ||
      (position != null && typeof position !== "string")
    )
      throw Error("Invalid or duplicate frozen forecast");
    board.set(id, {
      rank,
      impact,
      strength: header.strength,
      position: position ?? undefined,
    });
  }
  return board;
}

export function attachDraftBoard<T extends DraftMeritPick>(
  board: ReadonlyMap<string, DraftForecast>,
  picks: T[],
): (T & { frozenDraft?: DraftForecast })[] {
  const selected = draftAlternatives(board, picks);
  return picks.map((p) => {
    const id = String(p.playerId);
    const frozenDraft = selected.get(id) ?? board.get(id);
    return frozenDraft ? { ...p, frozenDraft } : p;
  });
}

/** Evaluate the open order against earlier completed drafts only. */
export function individualPickGrades(
  picks: readonly DraftPickMerit[],
  year: number,
  forecasts: ReadonlyMap<string, DraftForecast> = new Map(),
  progress = 1,
) {
  const model = fit.benchmarks.find(
    (m) => m.year === Math.min(year, fit.through + 1),
  );
  const grades = new Map<string, DraftPickGrade>();
  if (!model || !picks.length) return grades;
  const sorted = [...picks].sort((a, b) => a.pick - b.pick);
  const total = sorted.map((p) => p.total),
    retained = sorted.map((p) => p.retained);
  const strength =
    sorted
      .map((p) => forecasts.get(p.playerId)?.strength)
      .find((s) => s != null) ?? 1;
  const values = sorted.map((p, i) => {
    const share = 1 - i / sorted.length;
    const predict = (curve: typeof model.curve) =>
      curve.intercept + curve.amplitude * share ** curve.shape;
    const pooled = predict(model.curve);
    const expected =
      strength *
      (model.contract ? (pooled + predict(model.contract)) / 2 : pooled);
    const f = forecasts.get(p.playerId);
    return {
      p,
      openSlot: i + 1,
      forecast: f?.impact,
      expected,
      variance: model.variance[Math.floor((10 * i) / sorted.length)]!,
      excess: p.total - expected * progress,
      fall: f?.rank != null ? i + 1 - f.rank : null,
      gap: f?.alternativeGap,
      projected: f?.impact != null ? f.impact - expected : null,
    };
  });
  const gaps = values.flatMap((v) => v.gap ?? []);
  const excess = values.map((v) => v.excess);
  const falls = values.flatMap((v) => v.fall ?? []);
  const projections = values.flatMap((v) => v.projected ?? []);
  for (const {
    p,
    openSlot,
    forecast,
    expected,
    variance,
    excess: delta,
    fall,
    projected,
    gap,
  } of values) {
    const day = draftMean([
      ...(fall != null && falls.length > 1 ? [percentile(falls, fall)] : []),
      ...(projected != null && projections.length > 1
        ? [percentile(projections, projected)]
        : []),
    ]);
    const surplus = percentile(excess, delta),
      production = percentile(total, p.total),
      retention = percentile(retained, p.retained);
    const realized = 0.4 * surplus + 0.25 * production + 0.15 * retention;
    grades.set(p.pickId, {
      ...(progress < 1 ? { progress } : {}),
      insight: {
        ...(progress < 1 ? { provisional: true } : {}),
        openSlot,
        redraftRank: awardRank(total, p.total)!,
        expected: expected * progress,
        aboveSlot: delta,
        surplusPercentile: surplus,
        forecastDelta: forecast == null ? null : p.total - forecast * progress,
      },
      variance,
      decision:
        day != null && gap != null && gaps.length > 1
          ? (day + percentile(gaps, gap)) / 2
          : day,
      score: provisionalRating(
        day == null ? realized / 0.8 : realized + 0.2 * day,
        progress,
      ),
      day,
      expected,
      surplus,
      production,
      retention,
    });
  }
  return grades;
}

export function scoreDraftPicks(
  picks: readonly DraftMeritPick[],
  totals: readonly DraftImpactInput[],
  splits: readonly DraftImpactInput[],
  opening: Map<string, Set<string>>,
  count: number,
  year?: number,
  progress = 1,
): DraftPickMerit[] {
  const slots = draftSlots(picks);
  const players = new Map(
    totals
      .filter((t) => t.seasonType === "RS")
      .map((t) => [t.playerId, Number(t.Rating ?? 0)]),
  );
  const retained = new Map(
    splits
      .filter((t) => t.seasonType === "RS")
      .map((t) => [teamPlayer(t), Number(t.Rating ?? 0)]),
  );
  const valid = [...slots]
    .sort(([a], [b]) => a - b)
    .flatMap(([pick, rows]) => {
      const resolved =
        rows.length === 1
          ? rows
          : rows.filter((r) => opening.get(team(r))?.has(String(r.playerId)));
      if (resolved.length !== 1) return [];
      const r = resolved[0]!;
      return [
        {
          pickId: String(r._id ?? r.id),
          teamId: team(r),
          playerId: String(r.playerId),
          pick,
          total: players.get(r.playerId) ?? 0,
          retained: retained.get(teamPlayer(r)) ?? 0,
        },
      ];
    });
  if (!Number.isFinite(progress) || progress < 0 || progress > 1)
    throw Error("Invalid draft exposure");
  if (valid.every((p) => p.total === 0 && p.retained === 0)) progress = 0;
  const merit = draftMerit(valid, count);
  const scores: DraftPickMerit[] = valid.map((p) => ({
    ...p,
    merit: provisionalRating(merit.get(p.pick)!, progress),
  }));
  if (year) {
    const grades = individualPickGrades(
      scores,
      year,
      new Map(
        picks.flatMap((p) =>
          p.frozenDraft ? [[String(p.playerId), p.frozenDraft] as const] : [],
        ),
      ),
      progress,
    );
    for (const p of scores)
      if (grades.has(p.pickId)) p.grade = grades.get(p.pickId);
  }
  return scores;
}

export function calderScore(c: CalderBreakdown) {
  const realized = 0.4 * c.efficiency + 0.3 * c.production + 0.1 * c.depth;
  return c.decisions == null ? realized / 0.8 : realized + 0.2 * c.decisions;
}

/** One pass over resolved open selections. No picks means no Calder entry. */
export function teamDraftGrades(scores: readonly DraftPickMerit[]) {
  const groups = new Map<string, DraftPickMerit[]>();
  for (const p of [...scores].sort((a, b) => a.pick - b.pick)) {
    if (!groups.has(p.teamId)) groups.set(p.teamId, []);
    groups.get(p.teamId)!.push(p);
  }
  const results = new Map<
    string,
    {
      score: number | null;
      components?: CalderBreakdown;
      review?: DraftClassReview;
    }
  >();
  if (!scores.length) return results;
  if (scores.every((p) => !p.grade)) {
    for (const [id, picks] of groups)
      results.set(id, { score: draftMean(picks.map((p) => p.merit))! });
    return results;
  }
  if (scores.some((p) => !p.grade)) throw Error("Incomplete draft benchmarks");
  const progress = scores[0]!.grade!.progress ?? 1;
  const prior = 2;
  const noise = draftMean(scores.map((p) => p.grade!.variance))!;
  const dayAvailable = scores.some((p) => p.grade!.day != null);
  const evidence = [...groups].map(([id, picks]) => {
    let production = 0,
      excess = 0,
      variance = 0,
      hits = 0,
      day = 0;
    for (const p of picks) {
      const g = p.grade!;
      production += p.total;
      excess += p.total - g.expected * progress;
      variance += g.variance;
      if (p.total > g.expected * progress) hits++;
      day += g.decision ?? g.day ?? 50;
    }
    return {
      id,
      production,
      capital:
        progress === 1
          ? production - excess
          : picks.reduce((sum, p) => sum + p.grade!.expected, 0),
      day: draftMean(picks.flatMap((p) => p.grade!.day ?? [])),
      efficiency: progress
        ? excess / Math.sqrt(progress * (variance + prior * noise))
        : 0,
      depth: (hits + prior / 2) / (picks.length + prior),
      decisions: dayAvailable
        ? (day + prior * 50) / (picks.length + prior)
        : null,
    };
  });
  for (const row of evidence) {
    const component = (
      key: "efficiency" | "production" | "depth" | "capital",
    ) =>
      percentile(
        evidence.map((r) => r[key]),
        row[key],
      );
    const components = {
      efficiency: provisionalRating(component("efficiency"), progress),
      production: provisionalRating(component("production"), progress),
      depth: provisionalRating(component("depth"), progress),
      decisions:
        row.decisions == null
          ? null
          : provisionalRating(row.decisions, progress),
    };
    results.set(row.id, {
      score: progress < DRAFT_MIN_PROGRESS ? null : calderScore(components),
      ...(progress >= DRAFT_MIN_PROGRESS ? { components } : {}),
      review: {
        ...(progress < 1 ? { progress } : {}),
        capital: row.capital,
        capitalRating: component("capital"),
        day: row.day,
      },
    });
  }
  return results;
}

export function draftOutcomeScore(
  aboveSlot: number,
  surplusPercentile: number,
) {
  const signed = 2 * (surplusPercentile - 50);
  return {
    steal: aboveSlot > 0 ? Math.max(0, signed) : 0,
    bust: aboveSlot < 0 ? Math.max(0, -signed) : 0,
  };
}

function packInsight(i: NonNullable<DraftPublishedGrade["insight"]>) {
  return [
    i.openSlot,
    i.redraftRank,
    i.expected,
    i.aboveSlot,
    i.surplusPercentile,
    i.forecastDelta,
  ].map((n) => (n == null ? null : Number(n.toFixed(3))));
}

export function draftSnapshot(
  scores: readonly DraftPickMerit[],
  teamId: string,
  components?: CalderBreakdown,
  review?: DraftClassReview,
) {
  const picks = scores.filter((p) => p.teamId === teamId);
  if (picks.some((p) => !p.pickId || p.pickId === "undefined")) return null;
  const pending =
    review?.progress != null && review.progress < DRAFT_MIN_PROGRESS;
  return JSON.stringify({
    ...(review?.progress != null ? { progress: review.progress } : {}),
    version:
      review?.progress != null
        ? 5
        : components && review
          ? 4
          : components
            ? 3
            : picks.some((p) => p.grade)
              ? 2
              : 1,
    components,
    ...(review
      ? {
          review: [review.capital, review.capitalRating, review.day].map((n) =>
            n == null ? null : Number(n.toFixed(2)),
          ),
        }
      : {}),
    ...(picks.some((p) => p.expectedGrade != null)
      ? {
          gradeRevision: RATING_PROJECTION_REVISION,
          expectedGrades: picks.map((p) => p.expectedGrade ?? null),
        }
      : {}),
    picks: picks.map((p) => [
      p.pickId,
      p.playerId,
      p.pick,
      pending ? null : p.merit,
      ...(p.grade
        ? [
            pending ? null : Number(p.grade.score.toFixed(3)),
            p.grade.day == null ? null : Number(p.grade.day.toFixed(3)),
            ...(!pending && review && p.grade.insight
              ? packInsight(p.grade.insight)
              : []),
          ]
        : []),
    ]),
  });
}
export function readDraftSnapshot(
  raw: string | null | undefined,
  picks: readonly DraftMeritPick[],
  teamId: string,
  published: number | null,
  individual?: Map<string, DraftPublishedGrade>,
  review?: {
    calderBreakdown?: CalderBreakdown;
    classReview?: DraftClassReview;
  },
  expectedGrades?: Map<string, number>,
) {
  if (!raw) return undefined;
  const byId = new Map(picks.map((p) => [String(p._id ?? p.id), p]));
  try {
    const parsed = JSON.parse(raw) as {
      version: number;
      gradeRevision?: number;
      expectedGrades?: (number | null)[];
      progress?: number;
      components?: CalderBreakdown;
      review?: [number, number, number | null];
      picks: [
        string,
        string,
        number,
        number | null,
        (number | null)?,
        (number | null)?,
        number?,
        number?,
        number?,
        number?,
        number?,
        (number | null)?,
      ][];
    };
    if (
      ![1, 2, 3, 4, 5].includes(parsed.version) ||
      !Array.isArray(parsed.picks)
    )
      return undefined;
    const progress = parsed.version === 5 ? parsed.progress : undefined;
    if (
      parsed.version === 5 &&
      (progress == null ||
        !Number.isFinite(progress) ||
        progress < 0 ||
        progress >= 1)
    )
      return undefined;
    const pending = progress != null && progress < DRAFT_MIN_PROGRESS;
    const scores = [];
    for (const [pickId, playerId, slot, merit] of parsed.picks) {
      const row = byId.get(pickId);
      if (
        !row ||
        team(row) !== teamId ||
        row.playerId !== playerId ||
        Number(row.pick) !== slot ||
        isDraftSigning(row.isSigning) ||
        (pending ? merit !== null : merit == null || !Number.isFinite(merit))
      )
        return undefined;
      scores.push({ pickId, merit: merit ?? 0, teamId });
    }
    let legacy: Map<string, number> | undefined;
    if (parsed.version >= 3) {
      const c = parsed.components;
      if (
        !scores.length ||
        new Set(scores.map((p) => p.pickId)).size !== scores.length
      )
        return undefined;
      if (
        pending
          ? published != null || c != null
          : !c ||
            published == null ||
            ![
              c.efficiency,
              c.production,
              c.depth,
              ...(c.decisions === null ? [] : [c.decisions]),
            ].every((v) => Number.isFinite(v) && v >= 0 && v <= 100) ||
            !(Math.abs(calderScore(c) - published) < 1e-8)
      )
        return undefined;
      const [capital, capitalRating, day] = parsed.review ?? [];
      const summary =
        parsed.version >= 4 &&
        capital != null &&
        capitalRating != null &&
        Number.isFinite(capital) &&
        Number.isFinite(capitalRating) &&
        (day === null || Number.isFinite(day))
          ? {
              capital,
              capitalRating,
              day: day ?? null,
              ...(progress != null ? { progress } : {}),
            }
          : undefined;
      if (parsed.version === 5 && !summary) return undefined;
      if (
        expectedGrades &&
        parsed.gradeRevision === RATING_PROJECTION_REVISION &&
        Array.isArray(parsed.expectedGrades) &&
        parsed.expectedGrades.length === parsed.picks.length
      ) {
        parsed.expectedGrades.forEach((value, i) => {
          if (typeof value === "number" && Number.isFinite(value))
            expectedGrades.set(parsed.picks[i]![0], value);
        });
      }
      if (review && c) review.calderBreakdown = c;
      if (review && summary) review.classReview = summary;
      if (pending) {
        for (const [id, , , , , dayGrade] of parsed.picks)
          if (dayGrade != null && Number.isFinite(dayGrade))
            individual?.set(id, { day: dayGrade });
        return new Map<string, number>();
      }
      legacy = new Map(scores.map((p) => [p.pickId, p.merit]));
    } else legacy = publishedPickRatings(scores, [teamId], published);
    if (legacy && parsed.version >= 2 && individual) {
      for (const [
        id,
        ,
        ,
        ,
        score,
        day,
        openSlot,
        redraftRank,
        expected,
        aboveSlot,
        surplusPercentile,
        forecastDelta,
      ] of parsed.picks)
        if (
          score != null &&
          Number.isFinite(score) &&
          (day == null || Number.isFinite(day))
        ) {
          const grade: DraftPublishedGrade = { score, day: day ?? null };
          if (
            parsed.version >= 4 &&
            openSlot != null &&
            redraftRank != null &&
            expected != null &&
            aboveSlot != null &&
            surplusPercentile != null &&
            [
              openSlot,
              redraftRank,
              expected,
              aboveSlot,
              surplusPercentile,
            ].every(Number.isFinite) &&
            (forecastDelta === null || Number.isFinite(forecastDelta))
          ) {
            grade.insight = {
              ...(progress != null ? { provisional: true } : {}),
              openSlot,
              redraftRank,
              expected,
              aboveSlot,
              surplusPercentile,
              forecastDelta: forecastDelta ?? null,
            };
          }
          individual.set(id, grade);
        }
    }
    return legacy;
  } catch {
    return undefined;
  }
}

type TeamPublication = {
  gshlTeamId?: unknown;
  performanceRating?: unknown;
  calderRating?: unknown;
  GMOYRating?: unknown;
};

function validNumber(n: unknown) {
  return (
    (typeof n === "number" || (typeof n === "string" && n.trim() !== "")) &&
    Number.isFinite(Number(n))
  );
}
export function assertDraftMembership(
  rows: readonly TeamPublication[],
  ids: readonly string[],
) {
  const expected = new Set(ids);
  if (
    expected.size < 2 ||
    expected.size !== ids.length ||
    rows.length !== expected.size ||
    rows.some((row) => !row.gshlTeamId || !expected.delete(team(row)))
  )
    throw Error("Incomplete regular-season team membership");
}

// Preview boards deliberately score without stats. Only publication requires signed outcomes.
export function publicationScores(
  picks: readonly DraftMeritPick[],
  totals: readonly DraftImpactInput[],
  splits: readonly DraftImpactInput[],
  opening: Map<string, Set<string>>,
  teamIds: readonly string[],
  year: number,
  progress = 1,
) {
  const teams = new Set(teamIds);
  const versions = new Set<string>();
  for (const [rows, period] of [
    [totals, "playerTotalStatLines"],
    [splits, "playerSplitStatLines"],
  ] as const) {
    const keys = new Set<string>();
    for (const r of rows) {
      if (r.seasonType !== "RS") continue;
      const split = period === "playerSplitStatLines";
      const key = split ? teamPlayer(r) : String(r.playerId);
      if (!r.playerId || (split && !teams.has(team(r))) || keys.has(key))
        throw Error("Invalid or duplicate draft impact identity");
      keys.add(key);
      if (
        !validNumber(r.Rating) ||
        !isContributionVersion(r.ratingVersion) ||
        r.ratingVersion === PLAYOFF_RATING_VERSION ||
        !supportsRatingPeriod(r.ratingVersion, period)
      )
        throw Error("Expected versioned signed draft impact");
      // The skater backfill retained v1 on unchanged lines. Both season
      // markets express signed impact in hundredths of an expected win.
      versions.add(
        r.ratingVersion === PLAYER_SEASON_MARKET_VERSION
          ? MARKET_RATING_VERSION
          : r.ratingVersion,
      );
    }
    if (!keys.size) throw Error("Missing regular-season draft impact");
  }
  if (versions.size !== 1) throw Error("Mixed draft impact versions");
  const ids = new Set<string>(),
    slots = new Set<number>();
  for (const p of picks) {
    if (p.isSigning == null) throw Error("Missing draft signing status");
    if (isDraftSigning(p.isSigning)) continue;
    const id = p._id ?? p.id;
    if (
      typeof id !== "string" ||
      !id.trim() ||
      ids.has(id) ||
      !p.playerId ||
      !teams.has(team(p)) ||
      !Number.isSafeInteger(Number(p.pick)) ||
      Number(p.pick) < 1
    )
      throw Error("Invalid draft selection");
    ids.add(id);
    slots.add(Number(p.pick));
  }
  const scores = scoreDraftPicks(
    picks,
    totals,
    splits,
    opening,
    teams.size,
    year,
    progress,
  );
  if (
    !scores.length ||
    scores.length !== slots.size ||
    new Set(scores.map((p) => p.playerId)).size !== scores.length
  )
    throw Error("Unresolved or duplicate draft selections");
  const grades = new Map(
    totals
      .filter((row) => row.seasonType === "RS")
      .map((row) => [
        row.playerId,
        gshlPerformanceRating(row, "playerTotalStatLines", year),
      ]),
  );
  const expectations = gradeExpectations(
    scores.map((p) => ({
      order: p.pick,
      grade: grades.get(p.playerId) ?? null,
      version: GSHL_PERFORMANCE_RATING_VERSION,
    })),
    teams.size,
  );
  for (const p of scores) {
    const grade = expectations.get(p.pick);
    if (grade != null) p.expectedGrade = grade;
  }
  return scores;
}

export function draftCohortReady(rows: readonly TeamPublication[]) {
  return (
    rows.length >= 2 &&
    rows.every((row) => row.gshlTeamId && validNumber(row.performanceRating)) &&
    new Set(rows.map(team)).size === rows.length
  );
}
export const draftMean = meanNullable;
export function awardRank(
  values: readonly (number | null)[],
  score: number | null,
) {
  return score === null
    ? null
    : 1 + values.filter((v) => v !== null && v > score + 1e-9).length;
}
/** Rank eligible teams once, without rounding scores or using league standings. */
export function calderRanks(grades: ReturnType<typeof teamDraftGrades>) {
  const ranked = [...grades].filter(([, grade]) => grade.score !== null);
  ranked.sort(
    ([idA, a], [idB, b]) =>
      b.score! - a.score! ||
      (b.components?.efficiency ?? 0) - (a.components?.efficiency ?? 0) ||
      (b.components?.production ?? 0) - (a.components?.production ?? 0) ||
      (b.components?.depth ?? 0) - (a.components?.depth ?? 0) ||
      (idA < idB ? -1 : idA > idB ? 1 : 0),
  );
  return new Map(ranked.map(([id], index) => [id, index + 1]));
}

/** Replace only draft credit in a previously published GM race. */
export function draftPublication(
  rows: readonly TeamPublication[],
  scores: readonly DraftPickMerit[],
) {
  if (!draftCohortReady(rows))
    throw Error("Draft publication requires a complete regular-season cohort");

  const members = new Set(rows.map(team));
  if (scores.some((p) => !members.has(p.teamId)))
    throw Error("Unknown drafting team");
  const gm = rows.every((row) => validNumber(row.GMOYRating));
  if (!gm && rows.some((row) => row.GMOYRating != null))
    throw Error("Incomplete GM race");
  const grades = teamDraftGrades(scores);
  const ranks = calderRanks(grades);
  const cohort = rows.map((row) => {
    const id = team(row);
    const grade = grades.get(id);
    const calderRating = grade?.score ?? null;
    if (row.calderRating != null && !validNumber(row.calderRating))
      throw Error("Invalid prior Calder rating");
    const before = validNumber(row.calderRating)
      ? Number(row.calderRating)
      : 50;
    const gmScore = gm
      ? Number(row.GMOYRating) +
        DRAFT_GM_WEIGHT * ((calderRating ?? 50) - before)
      : null;
    return {
      calderRating,
      gmScore,
      snapshot: draftSnapshot(scores, id, grade?.components, grade?.review),
    };
  });
  return cohort.map(({ calderRating, gmScore, snapshot }, i) => ({
    calderRating,
    calderRk: ranks.get(team(rows[i]!)) ?? null,
    ...(snapshot !== null ? { draftMeritSnapshot: snapshot } : {}),
    ...(gmScore !== null
      ? {
          GMOYRating: gmScore,
          GMOYRk: awardRank(
            cohort.map((t) => t.gmScore),
            gmScore,
          ),
        }
      : {}),
  }));
}

/** Compare only fields owned by the draft publication. */
export function draftChanges<T extends TeamPublication>(
  rows: readonly T[],
  publication: ReturnType<typeof draftPublication>,
) {
  return rows.flatMap((row, i) => {
    const data = publication[i]!;
    const current: Record<string, unknown> = row;
    const keys = Object.keys(data) as (keyof typeof data)[];
    if (keys.every((k) => current[k] === data[k])) return [];
    return [
      {
        row,
        before: Object.fromEntries(keys.map((k) => [k, current[k] ?? null])),
        data,
      },
    ];
  });
}

/** Only expose selections that reconcile with the published season snapshot. */
export function publishedPickRatings(
  scores: readonly { pickId: string; teamId: string; merit: number }[],
  teamIds: readonly string[],
  published: number | null | undefined,
) {
  const owned = scores.filter((p) => teamIds.includes(p.teamId));
  if (!owned.length || published == null) return undefined;
  const mean = owned.reduce((sum, p) => sum + p.merit, 0) / owned.length;
  if (!(Math.abs(mean - published) < 1e-8)) return undefined;
  return new Map(owned.map((p) => [p.pickId, p.merit]));
}
