import type { GshlRatingPeriod } from "../utils/domain/rating-versions";

export interface CategoryImpactRatingFields {
  performanceRating?: number | null;
  performanceRatingVersion?: string | null;
  performanceValue?: number | null;
  averageRating?: number | null;
  ratingVersion?: string | null;
  categoryImpact?: number | string | null;
  ratingPeriod?: string;
  ratingAppearances?: number | null;
}

export type ProjectedRating<T> = Omit<
  T,
  | "Rating"
  | "averageRating"
  | "ratingVersion"
  | "ratingPeriod"
  | "categoryImpact"
  | "categoryImpactVersion"
> & {
  Rating: number | null;
  averageRating: null;
  ratingVersion: string;
  ratingPeriod: GshlRatingPeriod;
  categoryImpact: number | null;
  categoryImpactVersion: string | null;
};
