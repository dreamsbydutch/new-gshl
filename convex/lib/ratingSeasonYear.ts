import type { Id } from "../_generated/dataModel";

// Share one season read across every total or split in this query or batch.
export function ratingSeasonYear(db: {
  normalizeId(table: "seasons", id: string): Id<"seasons"> | null;
  get(id: Id<"seasons">): Promise<unknown>;
}) {
  const years = new Map<string, Promise<number | undefined>>();
  return (row: { seasonId?: unknown; seasonType?: unknown }) => {
    if (row.seasonType !== "RS" || typeof row.seasonId !== "string") return;
    const cached = years.get(row.seasonId);
    if (cached) return cached;
    const id = db.normalizeId("seasons", row.seasonId);
    if (!id) return;
    const year = db
      .get(id)
      .then((season) =>
        season && typeof season === "object" && "year" in season
          ? Number(season.year)
          : undefined,
      );
    years.set(id, year);
    return year;
  };
}
