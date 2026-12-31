import playerFit from "../../runtime/draft-player-fit.json";
import { validateDraftOutcomes } from "./draft-outcomes";
import { validateDraftPlayers } from "./draft-projection";
import { projectDraftPlayer } from "../../../../src/lib/utils/domain/draft-projection";
import test from "node:test";
import assert from "node:assert/strict";
import { MARKET_RATING_VERSION } from "../../../../src/lib/utils/domain/rating-versions";
import {
  buildDraftDataset,
  validateDraftDataset,
  type ReplaySource,
} from "./draft-replay";

function sample(): ReplaySource {
  const s: ReplaySource = {
    fetchedAt: "2026-12-30",
    seasonRows: [],
    draftPickRows: [],
    playerNhlRows: [],
    teamSeasonRows: [],
    playerTotalRows: [],
    playerSplitRows: [],
  };
  for (const year of [2021, 2022, 2023, 2027]) {
    const seasonId = String(year);
    s.seasonRows.push({
      id: seasonId,
      year,
      draftStartAt: year - 1 + "-09-01",
      endDate: year + "-04-30",
    });
    for (const [i, t] of ["a", "b"].entries()) {
      const key = { seasonId, playerId: t, gshlTeamId: t, seasonType: "RS" };
      s.teamSeasonRows.push({ ...key, calderRk: 2 - i });
      s.draftPickRows.push({
        ...key,
        id: seasonId + t,
        pick: i + 1,
        round: 1,
        isSigning: false,
      });
      s.playerNhlRows.push({ ...key, overallRating: year - 1950 });
      const row = {
        ...key,
        Rating: i ? -5 : 25,
        posGroup: i ? "G" : "D",
        GS: 12,
        ratingVersion: MARKET_RATING_VERSION,
      };
      s.playerTotalRows.push(row);
      s.playerSplitRows.push({ ...row });
    }
    s.draftPickRows.push({ id: seasonId + "s", seasonId, isSigning: "YES" });
  }
  return s;
}
test("only completed drafts train later years and NHL grades come from the previous season", () => {
  const source = sample(),
    before = structuredClone(source);
  const data = buildDraftDataset(source);
  assert.deepEqual(source, before);
  assert.deepEqual(
    data.skipped.map((r) => r.year),
    [2027],
  );
  assert.equal(data.seasons[1]!.selections[0]!.priorOverall, 71);
  const report = validateDraftDataset(data);
  assert.deepEqual(
    report.folds.map((f) => f.trainingYears),
    [[], [2021], [2021, 2022]],
  );
  assert.equal(report.summary.slotBaseline.n, 4);
  assert.equal(report.summary.signings, 3);
  assert.equal(report.summary.byEra.contract!.n, 4);
  assert.equal(report.summary.byPosition.G!.n, 2);
  assert.equal(report.summary.frozenForecasts, 0);
  assert.equal(report.summary.changedRanks, 0);
  assert.equal(report.summary.calder.changedFromOriginal, 6);
  assert.equal(report.summary.calder.gradedTeams, 6);
  assert.equal(report.folds[0]!.teams[1]!.total, -5);
  source.playerTotalRows[2]!.Rating = 400;
  source.playerTotalRows[4]!.Rating = 800;
  const changed = validateDraftDataset(buildDraftDataset(source));
  assert.deepEqual(changed.folds[1]!.curve, report.folds[1]!.curve);
  assert.deepEqual(changed.folds[0], report.folds[0]);
  assert.notDeepEqual(changed.folds[2]!.curve, report.folds[2]!.curve);
});
test("forecast comparison requires matching pre-draft predictions and actual cutoff", () => {
  const s = sample();
  s.forecastRows = [
    {
      seasonId: "2022",
      playerId: "a",
      capturedAt: "2021-08-30",
      projectedImpact: 24,
    },
  ];
  const report = validateDraftDataset(buildDraftDataset(s));
  assert.equal(report.summary.matchedForecasts.baseline.n, 1);
  assert.equal(report.summary.matchedForecasts.forecast.mae, 1);
  s.forecastRows[0]!.capturedAt = "2021-09-01";
  assert.throws(() => buildDraftDataset(s), /cutoff/);
});
test("missing totals are visible, with separate observed-only validation", () => {
  const s = sample();
  s.playerTotalRows.splice(3, 1);
  s.playerSplitRows.splice(3, 1);
  const report = validateDraftDataset(buildDraftDataset(s));
  assert.equal(report.summary.missingTotals, 1);
  assert.equal(report.summary.observedOnly.n, 3);
  assert.equal(report.folds[1]!.predictions[1]!.actual, 0);
});
test("ambiguous picks require unique opening evidence and duplicates cannot silently overwrite inputs", () => {
  const s = sample();
  s.draftPickRows.push({
    ...s.draftPickRows[0],
    id: "dispute",
    playerId: "other",
  });
  assert.throws(() => buildDraftDataset(s), /Unresolved/);
  s.openingRows = [{ seasonId: "2021", playerId: "a", gshlTeamId: "a" }];
  assert.equal(buildDraftDataset(s).seasons[0]!.resolvedExtraRows, 1);
  s.playerTotalRows.push(s.playerTotalRows[0]!);
  assert.throws(() => buildDraftDataset(s), /Duplicate player/);
});
test("reject display grades and incomplete outcome tables", () => {
  const s = sample();
  s.playerTotalRows[0]!.ratingVersion = "display-grade";
  assert.throws(() => buildDraftDataset(s), /signed impact/);
  s.playerTotalRows = [];
  assert.throws(() => buildDraftDataset(s), /Incomplete/);
});

test("player projections use only prior positions and completed training seasons", () => {
  const source = sample();
  for (const p of source.playerNhlRows) p.posGroup = "F";
  const data = buildDraftDataset(source);
  const train = data.seasons[1]!,
    holdout = data.seasons[2]!;
  assert.equal(train.selections[0]!.priorPosition, "F");
  assert.equal(train.selections[0]!.position, "D");
  train.selections = Array.from({ length: 30 }, (_, i) => ({
    ...train.selections[0]!,
    pickId: "train-" + i,
    priorOverall: 70,
    total: 20,
    starts: 40,
  }));
  const run = () => validateDraftPlayers(data, validateDraftDataset(data));
  const before = run();
  assert.equal(before.validation.overall.impact.n, 2);
  assert.equal(before.validation.overall.impact.bias, 10);
  assert.equal(before.validation.overall.starts.bias, 28);
  holdout.selections[0]!.total += 100;
  assert.equal(run().validation.overall.impact.bias, -40);
  assert.ok(before.fit);
  for (const grade of [null, 0, NaN, Infinity, 101, 30])
    assert.equal(projectDraftPlayer(grade, "F", before.fit), null);
  assert.equal(projectDraftPlayer(70, "D", before.fit), null);
  assert.equal(projectDraftPlayer(70, "unknown", before.fit), null);
});

test("slot outcome calibration excludes later results and separates contract grades", () => {
  const data = buildDraftDataset(sample());
  const before = validateDraftOutcomes(data);
  assert.equal(before.overall.power.n, 4);
  assert.equal(before.fit.graded, 4);
  data.seasons[2]!.selections[0]!.total += 500;
  const after = validateDraftOutcomes(data);
  assert.deepEqual(before.folds[1]!.curve, after.folds[1]!.curve);
  assert.notEqual(before.overall.power.rmse, after.overall.power.rmse);
});

test("elite goalie projections retain pooled impact and stop extrapolating starts", () => {
  const project = (grade: number) => projectDraftPlayer(grade, "G", playerFit);
  const boundary = project(84.19);
  assert.ok(boundary);
  for (const grade of [84.2, 85, 90, 100]) {
    const goalie = project(grade);
    assert.ok(goalie);
    assert.equal(goalie.projectedStarts, boundary.projectedStarts);
    assert.equal(
      goalie.projectedImpact,
      projectDraftPlayer(grade, "F", playerFit)?.projectedImpact,
    );
    assert.ok(goalie.draftOvr >= boundary.draftOvr);
  }
  assert.equal(project(35), null);
  const sparse = structuredClone(playerFit);
  for (const k of sparse.G.knots) k.pooledSupport = 9;
  assert.equal(projectDraftPlayer(90, "G", sparse), null);
  for (const k of sparse.G.knots) {
    k.pooledSupport = 100;
    k.support = 0;
  }
  assert.equal(projectDraftPlayer(90, "G", sparse), null);
});

test("replay rejects conflicting strength, benchmark versions and stale boards", () => {
  const source = sample();
  const row = {
    seasonId: "2022",
    capturedAt: "2021-08-30",
    projectedImpact: 24,
  };
  source.forecastRows = [
    { ...row, playerId: "a", strength: 1.1 },
    { ...row, playerId: "b", strength: 1.2 },
  ];
  assert.throws(() => buildDraftDataset(source), /Mixed draft class/);
  source.forecastRows = [{ ...row, playerId: "a", strength: 0 }];
  assert.throws(() => buildDraftDataset(source), /strength/);
  source.forecastRows = [
    { ...row, playerId: "a", benchmarkVersion: "unknown" },
  ];
  assert.throws(() => buildDraftDataset(source), /benchmark version/);
  source.forecastRows = [];
  source.forecastSnapshots = [{ key: "draft-v1:2022:0" }];
  assert.throws(() => buildDraftDataset(source), /cutoff/);
});
