import { RATING_RANGES } from "@gshl-utils/features/player-rating-tiers";

export function RatingLegend() {
  return (
    <ul aria-label="Rating colour guide" className="my-2 flex flex-wrap gap-2">
      {RATING_RANGES.map((rating) => (
        <li
          key={rating.range}
          className={`rounded-full px-2.5 py-0.5 text-xs text-slate-800 ${rating.class}`}
        >
          {rating.range}
        </li>
      ))}
    </ul>
  );
}
