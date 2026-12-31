import type { DraftResearchSource, Observation } from "./draft-slot-research";
import { fitCurve, predictCurve } from "./draft-slot-research";
import {
  awardRank,
  calderRanks,
  draftMean,
  draftOutcomeScore,
  attachDraftBoard,
  draftBoardKey,
  DRAFT_BENCHMARK_VERSION,
  frozenDraftBoard,
  teamDraftGrades,
  isDraftSigning,
  rankBalance,
  scoreDraftPicks,
} from "../../../../src/lib/utils/domain/draft-merit";
import {
  isContributionVersion,
  supportsRatingPeriod,
} from "../../../../src/lib/utils/domain/rating-versions";

type Row = Record<string, unknown>;
export type ReplaySource = Omit<DraftResearchSource, "target"> & {
  openingRows?: Row[];
  // Each archived forecast must identify the point in time at which it was frozen.
  forecastRows?: Row[];
  forecastSnapshots?: Row[];
};
function number(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim()))
    return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}
function id(value: unknown) {
  if (typeof value !== "string" || !value.trim())
    throw Error("Missing canonical ID");
  return value;
}
function instant(value: unknown) {
  const time = typeof value === "number" ? value : Date.parse(String(value));
  if (!Number.isFinite(time)) throw Error("Missing or invalid timestamp");
  return time;
}
function index(rows: Row[], key: (r: Row) => string, label: string) {
  const map = new Map<string, Row>();
  for (const r of rows) {
    const k = key(r);
    if (map.has(k)) throw Error("Duplicate " + label);
    map.set(k, r);
  }
  return map;
}
function player(r: Row) {
  return id(r.playerId);
}
function team(r: Row) {
  return id(r.gshlTeamId);
}
function split(r: Row) {
  return team(r) + "|" + player(r);
}
function positive(value: unknown) {
  const n = number(value);
  if (n === null || n < 1 || !Number.isInteger(n))
    throw Error("Invalid draft year, round or slot");
  return n;
}

function replayBoard(
  rows: Row[],
  snapshot: Row | undefined,
  start: number | null,
) {
  if (snapshot) {
    if (rows.length) throw Error("Multiple forecast sources for one draft");
    if (start === null || instant(snapshot.publishedAt) >= start)
      throw Error("Invalid forecast cutoff");
    return frozenDraftBoard((snapshot.payload as Row | null)?.rankings);
  }
  if (!rows.length) return new Map<string, never>();
  const strengths = new Set<number>();
  const entries = rows.map((row) => {
    if (start === null || instant(row.capturedAt) >= start)
      throw Error("Forecast requires a verified pre-draft cutoff");
    if (
      row.benchmarkVersion !== undefined &&
      row.benchmarkVersion !== DRAFT_BENCHMARK_VERSION
    )
      throw Error("Incompatible draft benchmark version");
    if (row.strength !== undefined) {
      const strength = number(row.strength);
      if (strength === null) throw Error("Invalid draft class strength");
      strengths.add(strength);
    }
    const rank = row.rank == null ? null : positive(row.rank);
    const impact = number(row.projectedImpact);
    if (impact === null && (row.projectedImpact !== null || rank === null))
      throw Error("Forecast requires projected impact or a frozen rank");
    return [player(row), rank, impact, row.posGroup];
  });
  if (strengths.size > 1) throw Error("Mixed draft class strengths");
  return frozenDraftBoard([{ strength: [...strengths][0] ?? 1 }, ...entries]);
}

export function buildDraftDataset(source: ReplaySource) {
  const cutoff = instant(source.fetchedAt);
  const calendar = index(
    source.seasonRows,
    (r) => id(r.id ?? r._id),
    "season ID",
  );
  const snapshots = index(
    source.forecastSnapshots ?? [],
    (row) => id(row.key),
    "forecast snapshot",
  );
  const keys = new Set(
    [...calendar].flatMap(([seasonId, row]) =>
      row.draftStartAt == null
        ? []
        : [draftBoardKey(seasonId, instant(row.draftStartAt))],
    ),
  );
  for (const key of snapshots.keys())
    if (!keys.has(key))
      throw Error("Forecast snapshot does not match draft cutoff");
  const years = new Map<number, string>();
  const skipped: { year: number; reason: string }[] = [];
  const drafts = source.seasonRows
    .filter((s) => !s.nhlOnly)
    .map((s) => {
      const year = positive(s.year),
        seasonId = id(s.id ?? s._id);
      if (years.has(year)) throw Error("Duplicate season year");
      years.set(year, seasonId);
      return { year, seasonId, s };
    })
    .sort((a, b) => a.year - b.year);
  for (const p of source.draftPickRows)
    if (!calendar.has(id(p.seasonId))) throw Error("Unknown draft season");
  const versions = new Set<string>();
  const seasons = drafts.flatMap(({ s, year, seasonId }) => {
    const scope = (rows: Row[]) => rows.filter((r) => r.seasonId === seasonId);
    const regular = (rows: Row[]) =>
      scope(rows).filter((r) => r.seasonType === "RS");
    const picks = scope(source.draftPickRows);
    if (!picks.length) return [];
    const end = instant(s.endDate);
    if (end >= Date.parse(new Date(cutoff).toISOString().slice(0, 10))) {
      skipped.push({ year, reason: "season not complete at capture" });
      return [];
    }
    const start = instant(s.draftStartAt ?? s.startDate);
    if (start >= end) throw Error("Invalid season chronology");
    if (picks.some((p) => p.isSigning == null))
      throw Error("Missing signing status");
    const teams = index(
      regular(source.teamSeasonRows),
      team,
      "regular-season team",
    );
    const totals = regular(source.playerTotalRows),
      splits = regular(source.playerSplitRows);
    if (teams.size < 2 || !totals.length || !splits.length)
      throw Error("Incomplete regular-season inputs for " + year);
    const byPlayer = index(totals, player, "player total");
    const bySplit = index(splits, split, "team/player split");
    for (const [rows, period] of [
      [totals, "playerTotalStatLines"],
      [splits, "playerSplitStatLines"],
    ] as const) {
      for (const r of rows) {
        if (
          !isContributionVersion(r.ratingVersion) ||
          !supportsRatingPeriod(r.ratingVersion, period) ||
          number(r.Rating) === null
        )
          throw Error("Expected versioned signed impact for " + year);
        versions.add(r.ratingVersion);
      }
    }
    if (versions.size !== 1)
      throw Error("Mixed impact versions require separate replays");
    const open = picks.filter((p) => !isDraftSigning(p.isSigning));
    const byPick = index(open, (p) => id(p._id ?? p.id), "pick ID");
    for (const p of open) {
      positive(p.pick);
      positive(p.round);
      player(p);
      if (!teams.has(team(p))) throw Error("Unknown drafting team");
    }
    const opening = new Map<string, Set<string>>();
    for (const r of scope(source.openingRows ?? [])) {
      const t = team(r);
      if (!opening.has(t)) opening.set(t, new Set());
      opening.get(t)!.add(player(r));
    }
    const board = replayBoard(
      scope(source.forecastRows ?? []),
      snapshots.get(draftBoardKey(seasonId, start)),
      s.draftStartAt == null ? null : start,
    );
    const scores = scoreDraftPicks(
      attachDraftBoard(
        board,
        open.map(({ _id, id, playerId, gshlTeamId, pick, isSigning }) => ({
          _id,
          id,
          playerId,
          gshlTeamId,
          pick,
          isSigning,
        })),
      ),
      totals,
      splits,
      opening,
      teams.size,
      year,
    );
    if (
      !scores.length ||
      scores.length !== new Set(open.map((p) => Number(p.pick))).size
    )
      throw Error("Unresolved draft slots for " + year);
    if (new Set(scores.map((p) => p.playerId)).size !== scores.length)
      throw Error("Duplicate selected player");
    const priorId = years.get(year - 1);
    const prior = calendar.get(priorId ?? "");
    const priorAvailable =
      priorId && prior?.endDate != null && instant(prior.endDate) < start;
    const nhl = index(
      priorAvailable
        ? source.playerNhlRows.filter((r) => r.seasonId === priorId)
        : [],
      player,
      "prior NHL player",
    );
    const selections = scores.map((p, i) => {
      const total = byPlayer.get(p.playerId),
        previous = nhl.get(p.playerId);
      const pick = byPick.get(p.pickId)!;
      return {
        ...p,
        round: positive(pick.round),
        openSlot: i + 1,
        position: String(total?.posGroup ?? previous?.posGroup ?? "unknown"),
        hasTotal: !!total,
        hasSplit: bySplit.has(split(pick)),
        starts: number(total?.GS),
        games: number(total?.GP),
        priorPosition: String(previous?.posGroup ?? ""),
        priorOverall: number(previous?.overallRating),
        projectedImpact: board.get(p.playerId)?.impact ?? null,
      };
    });
    const gradedSelections = selections.map((p) => {
      const grade = p.grade;
      return {
        ...p,
        ...(grade?.insight
          ? draftOutcomeScore(grade.insight.aboveSlot, grade.surplus)
          : {}),
      };
    });
    const teamGrades = teamDraftGrades(gradedSelections);
    const ranks = calderRanks(teamGrades);
    const clubs = [...teams]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([teamId, row]) => {
        const owned = selections.filter((p) => p.teamId === teamId);
        return {
          teamId,
          picks: owned.length,
          total: owned.reduce((sum, p) => sum + p.total, 0),
          retained: owned.reduce((sum, p) => sum + p.retained, 0),
          originalRating: draftMean(owned.map((p) => p.merit)),
          rating: teamGrades.get(teamId)?.score ?? null,
          components: teamGrades.get(teamId)?.components,
          classReview: teamGrades.get(teamId)?.review,
          archivedRating: number(row.calderRating),
          archivedRank: number(row.calderRk),
        };
      });
    return [
      {
        year,
        seasonId,
        start,
        end,
        era: year >= 2022 ? "contract" : "pre-contract",
        signings: picks.length - open.length,
        resolvedExtraRows: open.length - scores.length,
        priorAvailable: Boolean(priorAvailable),
        selections: gradedSelections,
        teams: clubs.map((c) => ({
          ...c,
          originalRank: awardRank(
            clubs.map((t) => t.originalRating),
            c.originalRating,
          ),
          rank: ranks.get(c.teamId) ?? null,
        })),
      },
    ];
  });
  if (!seasons.length) throw Error("No completed drafts");
  return {
    version: 1,
    fetchedAt: source.fetchedAt,
    impactVersion: [...versions][0]!,
    benchmarkVersion: DRAFT_BENCHMARK_VERSION,
    skipped,
    seasons,
  };
}

type Season = ReturnType<typeof buildDraftDataset>["seasons"][number];
type Selection = Season["selections"][number];
export function observation(s: Season, p: Selection): Observation {
  return {
    season: String(s.year),
    pick: p.openSlot,
    maxPick: s.selections.length,
    position: p.position,
    rating: p.total,
  };
}
type Prediction = { actual: number; predicted: number };
export function errors(rows: Prediction[]) {
  const delta = rows.map((r) => r.predicted - r.actual);
  return {
    n: rows.length,
    bias: draftMean(delta),
    mae: draftMean(delta.map(Math.abs)),
    rmse: delta.length ? Math.sqrt(draftMean(delta.map((x) => x * x))!) : null,
  };
}
function groups<T>(rows: T[], key: (r: T) => string) {
  const result = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (!result.has(k)) result.set(k, []);
    result.get(k)!.push(r);
  }
  return [...result].sort(([a], [b]) => a.localeCompare(b));
}
export function correlation(pairs: [number, number][]) {
  const x = draftMean(pairs.map((p) => p[0])),
    y = draftMean(pairs.map((p) => p[1]));
  if (x === null || y === null) return null;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const [a, b] of pairs) {
    xx += (a - x) ** 2;
    yy += (b - y) ** 2;
    xy += (a - x) * (b - y);
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}
export function validateDraftDataset(
  data: ReturnType<typeof buildDraftDataset>,
) {
  const folds = data.seasons.map((s) => {
    const history = data.seasons.filter(
      (t) => t.year < s.year && t.end < s.start,
    );
    const train = history.flatMap((t) =>
      t.selections.map((p) => observation(t, p)),
    );
    // Fit only on prior completed drafts. The held-out order supplies slot depth, never production.
    const curve = train.length ? fitCurve(train, "normalized-power", 1) : null;
    const predictions = s.selections.map((p) => ({
      pickId: p.pickId,
      teamId: p.teamId,
      round: p.round,
      games: p.games,
      retained: p.retained,
      position: p.position,
      era: s.era,
      hasTotal: p.hasTotal,
      actual: p.total,
      priorOverall: p.priorOverall,
      forecast: p.projectedImpact,
      predicted: curve ? predictCurve(observation(s, p), curve) : null,
    }));
    const teams = s.teams.map((t) => {
      const owned = predictions.filter((p) => p.teamId === t.teamId);
      const expected =
        curve && owned.length
          ? owned.reduce((sum, p) => sum + p.predicted!, 0)
          : null;
      return {
        ...t,
        expected,
        surplus: expected === null ? null : t.total - expected,
        rankChange:
          t.rank !== null && t.archivedRank !== null
            ? t.archivedRank - t.rank
            : null,
      };
    });
    const graded = predictions.flatMap((p) =>
      p.priorOverall === null
        ? []
        : [{ grade: p.priorOverall, actual: p.actual }],
    );
    const prior = graded.map((p) => p.grade),
      outcome = graded.map((p) => p.actual);
    return {
      year: s.year,
      era: s.era,
      slotBaseline: errors(
        predictions.flatMap((p) =>
          p.predicted === null
            ? []
            : [{ actual: p.actual, predicted: p.predicted }],
        ),
      ),
      priorGradePairs: graded.length,
      priorRankCorrelation: correlation(
        graded.map((p) => [
          rankBalance(prior, p.grade),
          rankBalance(outcome, p.actual),
        ]),
      ),
      trainingYears: history.map((t) => t.year),
      curve,
      teams,
      predictions,
      priorGradeCorrelation: correlation(
        predictions.flatMap((p) =>
          p.priorOverall === null ? [] : [[p.priorOverall, p.actual]],
        ),
      ),
      pickCountRatingCorrelation: correlation(
        teams.flatMap((t) => (t.rating === null ? [] : [[t.picks, t.rating]])),
      ),
    };
  });
  const all = folds.flatMap((f) => f.predictions);
  const tested = all.flatMap((p) =>
    p.predicted === null ? [] : [{ ...p, predicted: p.predicted }],
  );
  const teams = folds.flatMap((f) => f.teams);
  const groupErrors = (key: (p: (typeof tested)[number]) => string) =>
    Object.fromEntries(
      groups(tested, key).map(([k, rows]) => [k, errors(rows)]),
    );
  const paired = tested.filter((p) => p.forecast !== null);
  return {
    version: 1,
    impactVersion: data.impactVersion,
    skipped: data.skipped,
    summary: {
      drafts: folds.length,
      selections: all.length,
      signings: data.seasons.reduce((n, s) => n + s.signings, 0),
      missingSplits: data.seasons.reduce(
        (sum, s) => sum + s.selections.filter((p) => !p.hasSplit).length,
        0,
      ),
      missingTotals: all.filter((p) => !p.hasTotal).length,
      priorGrades: all.filter((p) => p.priorOverall !== null).length,
      frozenForecasts: all.filter((p) => p.forecast !== null).length,
      calder: {
        gradedTeams: teams.filter((t) => t.components).length,
        changedFromOriginal: teams.filter((t) => t.rank !== t.originalRank)
          .length,
        firstPlaceChanges: folds
          .filter((f) =>
            f.teams.some((t) => (t.rank === 1) !== (t.originalRank === 1)),
          )
          .map((f) => f.year),
        pickCountCorrelation: correlation(
          teams.flatMap((t) => (t.rating == null ? [] : [[t.picks, t.rating]])),
        ),
        originalPickCountCorrelation: correlation(
          teams.flatMap((t) =>
            t.originalRating == null ? [] : [[t.picks, t.originalRating]],
          ),
        ),
      },
      comparableRanks: teams.filter((t) => t.rankChange !== null).length,
      changedRanks: teams.filter(
        (t) => t.rankChange !== null && t.rankChange !== 0,
      ).length,
      firstPlaceChanges: folds
        .filter(
          (f) =>
            f.teams.some((t) => t.archivedRank === 1) &&
            f.teams.some((t) => t.rank === 1) &&
            f.teams.some((t) => (t.archivedRank === 1) !== (t.rank === 1)),
        )
        .map((f) => f.year),
      slotBaseline: errors(tested),
      observedOnly: errors(tested.filter((p) => p.hasTotal)),
      matchedForecasts: {
        baseline: errors(paired),
        forecast: errors(
          paired.map((p) => ({ actual: p.actual, predicted: p.forecast! })),
        ),
      },
      // These groups diagnose sensitivity. Games played cannot establish an injury or a trade.
      byWorkload: groupErrors((p) =>
        p.games === null ? "unknown" : p.games < 10 ? "under10" : "10plus",
      ),
      byRetention: groupErrors((p) =>
        p.actual === p.retained ? "sameImpact" : "differentImpact",
      ),
      byEra: groupErrors((p) => p.era),
      byRound: groupErrors((p) => String(p.round)),
      byPosition: groupErrors((p) => p.position),
      byTeamPickCount: Object.fromEntries(
        groups(
          teams.filter((t) => t.rating !== null),
          (t) => String(t.picks),
        ).map(([k, rows]) => [
          k,
          {
            teams: rows.length,
            meanRating: draftMean(rows.map((t) => t.rating!)),
          },
        ]),
      ),
    },
    folds,
  };
}
