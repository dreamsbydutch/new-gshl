import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { DraftForecast } from "../../src/lib/types/draft-history";
import { draftContractRows } from "./draftContracts";
import { contractCoversDraft } from "../../src/lib/utils/domain/contracts";
import {
  draftRankingFields,
  getDraftCompositeRanks,
} from "../../src/lib/utils/features/draft-hub";
import {
  attachDraftBoard,
  draftBoardKey,
  DRAFT_BENCHMARK_VERSION,
  frozenDraftBoard,
  isDraftSigning,
} from "../../src/lib/utils/domain/draft-merit";
import { projectDraftPlayer } from "../../src/lib/utils/domain/draft-projection";
import outcomes from "../../scripts/src/runtime/draft-outcome-fit.json";
import fit from "../../scripts/src/runtime/draft-player-fit.json";
import { toUtcTimestamp } from "./timestamps";

function snapshot(db: DatabaseReader, key: string) {
  return db
    .query("rankingSnapshots")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

export async function freezeDraftBoard(
  db: DatabaseWriter,
  season: Doc<"seasons">,
  picks: Doc<"draftPicks">[],
  now: number,
) {
  const start = toUtcTimestamp(season.draftStartAt),
    date = toUtcTimestamp(season.startDate);
  if (date == null) return false;
  if (
    start == null ||
    now >= start ||
    now < start - 15 * 60000 ||
    !(Number(season.year) > Math.max(fit.through, outcomes.through))
  )
    return true;
  const open = picks.filter((p) => !isDraftSigning(p.isSigning));
  const size = open.length;
  if (
    !size ||
    open.some(
      (p) =>
        p.playerId != null ||
        !Number.isSafeInteger(Number(p.pick)) ||
        Number(p.pick) < 1,
    ) ||
    new Set(open.map((p) => Number(p.round) + ":" + Number(p.pick))).size !==
      size
  )
    return false;
  const key = draftBoardKey(season._id, start);
  if (await snapshot(db, key)) return true;
  const [players, contracts] = await Promise.all([
    db
      .query("players")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .collect(),
    draftContractRows(db, date),
  ]);
  const excluded = new Set([
    ...contracts
      .filter((c) => contractCoversDraft(c, date))
      .map((c) => c.playerId),
    ...picks.map((p) => p.playerId),
  ]);
  const pool = players
    .filter((p) => !excluded.has(p._id))
    .map((p) => ({
      id: String(p._id),
      fullName: p.fullName,
      position: String(p.posGroup),
      ...draftRankingFields(p),
      impact:
        projectDraftPlayer(Number(p.overallRating), String(p.posGroup), fit)
          ?.projectedImpact ?? null,
    }));
  if (!pool.length) return false;
  const ranks = getDraftCompositeRanks(pool);
  // Compare projected opening talent with the historical opening decile.
  const top = pool.filter(
    (p) => ranks.get(p.id)! <= Math.ceil(size / 10) && p.impact != null,
  );
  const { intercept, amplitude, shape } = outcomes.curve;
  const reference = top.reduce(
    (sum, p) =>
      sum +
      intercept +
      amplitude * (1 - (ranks.get(p.id)! - 1) / size) ** shape,
    0,
  );
  const strength =
    top.length >= Math.max(2, Math.ceil(size / 20)) && reference > 0
      ? 1 + 0.5 * (top.reduce((sum, p) => sum + p.impact!, 0) / reference - 1)
      : 1;
  const rankings = pool.map((p) => [
    p.id,
    ranks.get(p.id)!,
    p.impact,
    p.position,
  ]);
  await db.insert("rankingSnapshots", {
    key,
    publishedAt: now,
    payload: {
      rankings: [
        { strength, benchmarkVersion: DRAFT_BENCHMARK_VERSION },
        ...rankings,
      ],
    },
  });
  return true;
}

export async function withFrozenDraft<T extends { playerId?: unknown }>(
  db: DatabaseReader,
  id: string,
  start: number | null,
  picks: T[],
): Promise<(T & { frozenDraft?: DraftForecast })[]> {
  if (start == null) return picks;
  const saved = await snapshot(db, draftBoardKey(id, start));
  if (!saved || saved.publishedAt >= start || Array.isArray(saved.payload))
    return picks;
  return attachDraftBoard(frozenDraftBoard(saved.payload.rankings), picks);
}
