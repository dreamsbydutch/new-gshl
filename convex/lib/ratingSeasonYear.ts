import type { Id } from "../_generated/dataModel";
import type { RatingSeason } from "../../src/lib/utils/domain/gshl-performance-rating";

// Share one season read across every total or split in this query or batch.
export function ratingSeason(db: {
  normalizeId(table: "seasons", id: string): Id<"seasons"> | null;
  get(id: Id<"seasons">): Promise<unknown>;
}) {
  const seasons = new Map<string, Promise<RatingSeason | undefined>>();
  return (row: { seasonId?: unknown; seasonType?: unknown }) => {
    if (row.seasonType !== "RS" || typeof row.seasonId !== "string") return;
    const cached = seasons.get(row.seasonId);
    if (cached) return cached;
    const id = db.normalizeId("seasons", row.seasonId);
    if (!id) return;
    const season = db
      .get(id)
      .then((value) =>
        value && typeof value === "object" && "year" in value
          ? (value as RatingSeason)
          : undefined,
      );
    seasons.set(id, season);
    return season;
  };
}
