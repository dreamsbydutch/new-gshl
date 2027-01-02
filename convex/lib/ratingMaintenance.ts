import { LEGACY_IMPACT_VERSION } from "../../src/lib/utils/domain/gshl-performance-rating";
import { RATING_PERIODS } from "../../src/lib/utils/domain/rating-versions";
import type { Row } from "./types/ratingMaintenance";
import { requireServerSecret } from "./auth";

export const VERSION = LEGACY_IMPACT_VERSION;

const TABLES = new Set<string>(RATING_PERIODS);

export const FIELDS = [
  "Rating",
  "averageRating",
  "ratingVersion",
  "ratingAppearances",
] as const;

export function authorize(secret: string, table: string, ids: string[]) {
  if (!TABLES.has(table)) throw Error("Unsupported GSHL rating table");
  authorizeBatch(secret, ids);
}

export function authorizeBatch(secret: string, ids: string[]) {
  requireServerSecret(secret, "Unauthorized rating maintenance");
  if (ids.length > 100 || new Set(ids).size !== ids.length)
    throw Error("Rating batches require unique IDs and at most 100 rows");
}

export function validNext(next: Row) {
  if (
    Object.keys(next).length !== FIELDS.length ||
    FIELDS.some((k) => !Object.hasOwn(next, k)) ||
    next.ratingVersion !== VERSION ||
    typeof next.Rating !== "number" ||
    !Number.isFinite(next.Rating) ||
    typeof next.averageRating !== "number" ||
    !Number.isFinite(next.averageRating) ||
    typeof next.ratingAppearances !== "number" ||
    !Number.isSafeInteger(next.ratingAppearances) ||
    next.ratingAppearances < 0
  )
    throw Error("Invalid GSHL impact rating fields");
}

export function expectedIdentity(expected: Row, id: string) {
  if (
    expected._id !== id ||
    typeof expected._creationTime !== "number" ||
    !Number.isFinite(expected._creationTime)
  )
    throw Error("Full canonical rating preimage required");
}

export function validOverall(rating?: number | null, rank?: number | null) {
  if (rating == null || rank == null) return rating === rank;
  return (
    Number.isFinite(rating) &&
    rating >= 0 &&
    rating <= 100 &&
    Number.isSafeInteger(rank) &&
    rank >= 1
  );
}
