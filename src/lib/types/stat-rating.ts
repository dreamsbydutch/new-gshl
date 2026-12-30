export interface CategoryImpactRatingFields {
  averageRating?: number | null;
  ratingVersion?: string | null;
  categoryImpactVersion?: string | null;
  categoryImpact?: number | string | null;
  ratingPeriod?: string;
  ratingAppearances?: number | null;
}

export interface TeamPeriodRatingFields extends CategoryImpactRatingFields {
  performanceRating?: number | null;
  /** Legacy grade. */
  teamGrade?: number | null;
}
export interface TeamWeekRatingFields extends TeamPeriodRatingFields {
  performanceImpact?: number | null;
  /** Legacy weekly impact. */
  teamWeeklyImpact?: number | null;
}
