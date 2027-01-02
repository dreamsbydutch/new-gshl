import { powerDisplayFields } from "./standingsProjection";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { Ranking } from "./types/powerSnapshots";
import type { Row } from "./types/rows";

export function readPowerSnapshot(db: DatabaseReader, seasonId: Id<"seasons">) {
  return db
    .query("powerSnapshots")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .unique();
}

/** The ladder only needs published ranks. Older seasons may predate snapshots. */
export async function readOwnerPowerRanks(
  db: DatabaseReader,
  seasonId: Id<"seasons">,
) {
  const saved = await readPowerSnapshot(db, seasonId);
  const rows =
    saved?.rankings ??
    (await db
      .query("teamWeekStatLines")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .collect());
  return rows.map(({ weekId, gshlTeamId, powerRk }) => ({
    seasonId,
    weekId,
    gshlTeamId,
    powerRk,
  }));
}

/** Rehydrate only authenticated replay reads. Browser queries never join the archive. */
export async function withPowerObservations(
  db: DatabaseReader,
  row: Doc<"teamWeekStatLines">,
) {
  if (!row.powerObservationId || !row.powerTalentDetails) return row;
  const archive = await db.get(row.powerObservationId);
  if (
    archive?.seasonId !== row.seasonId ||
    archive.weekId !== row.weekId ||
    archive.gshlTeamId !== row.gshlTeamId
  )
    throw Error("Missing power observations");
  return {
    ...row,
    powerTalentDetails: {
      ...row.powerTalentDetails,
      overallGrades: archive.grades,
    },
  };
}

function ranking(row: Row): Ranking | null {
  const rank = Number(row.powerRk);
  if (!Number.isFinite(rank) || rank <= 0) return null;
  return {
    ...powerDisplayFields(row),
    weekId: row.weekId as Id<"weeks">,
    gshlTeamId: row.gshlTeamId as Id<"teams">,
    powerRk: rank,
    powerRating: typeof row.powerRating === "number" ? row.powerRating : null,
  };
}
const key = (row: Row) => String(row.weekId) + "|" + String(row.gshlTeamId);

/** Update each affected season once in the same transaction as publication.
 * An initial snapshot includes older published weeks from before deployment. */
export function powerWrites(db: DatabaseWriter, table: string) {
  const changes = new Map<Id<"seasons">, Map<string, Ranking | null>>();
  function record(row: Row, value: Ranking | null) {
    const seasonId = row.seasonId as Id<"seasons">;
    const pending = changes.get(seasonId) ?? new Map<string, Ranking | null>();
    pending.set(key(row), value);
    changes.set(seasonId, pending);
  }
  async function prepare(before: Row | null | undefined, patch?: Row) {
    if (table !== "teamWeekStatLines") return;
    const after = patch ? { ...before, ...patch } : null;
    const previous = before && ranking(before);
    const next = after && ranking(after);
    if (
      before &&
      previous &&
      (!after ||
        before.seasonId !== after.seasonId ||
        key(before) !== key(after) ||
        !next)
    )
      record(before, null);
    if (
      after &&
      next &&
      (!before ||
        !previous ||
        before.seasonId !== after.seasonId ||
        key(before) !== key(after) ||
        JSON.stringify(previous) !== JSON.stringify(next))
    )
      record(after, next);
    if (!patch || !after) return;
    const details =
      patch.powerTalentDetails as Doc<"teamWeekStatLines">["powerTalentDetails"];
    if (!details?.overallGrades) return;
    const { overallGrades: grades, ...compact } = details;
    patch.powerTalentDetails = compact;
    if (!Object.keys(grades).length && !before?.powerObservationId) return;
    const seasonId = after.seasonId as Id<"seasons">;
    const weekId = after.weekId as Id<"weeks">;
    const gshlTeamId = after.gshlTeamId as Id<"teams">;
    const archive = await db
      .query("powerObservations")
      .withIndex("by_seasonId_weekId_gshlTeamId", (q) =>
        q
          .eq("seasonId", seasonId)
          .eq("weekId", weekId)
          .eq("gshlTeamId", gshlTeamId),
      )
      .unique();
    if (archive && JSON.stringify(archive.grades) !== JSON.stringify(grades))
      await db.patch(archive._id, { grades });
    patch.powerObservationId =
      archive?._id ??
      (await db.insert("powerObservations", {
        seasonId,
        weekId,
        gshlTeamId,
        grades,
      }));
  }
  async function flush() {
    for (const [seasonId, pending] of changes) {
      const stored = await readPowerSnapshot(db, seasonId);
      if (!stored) {
        await seedPowerSnapshot(db, seasonId);
        continue;
      }
      const byKey = new Map(stored.rankings.map((r) => [key(r), r]));
      for (const [id, value] of pending)
        if (value) byKey.set(id, value);
        else byKey.delete(id);
      await db.patch(stored._id, { rankings: [...byKey.values()] });
    }
  }
  return { prepare, flush };
}

export async function seedPowerSnapshot(
  db: DatabaseWriter,
  seasonId: Id<"seasons">,
) {
  const rows = await db
    .query("teamWeekStatLines")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .collect();
  const rankings = rows.flatMap((row) => ranking(row) ?? []);
  await db.insert("powerSnapshots", { seasonId, rankings });
}
