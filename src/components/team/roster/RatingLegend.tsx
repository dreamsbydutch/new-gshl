import { RATING_RANGES } from "@gshl-utils/features/player-rating-tiers";

export function RatingLegend({ compact = false }: { compact?: boolean }) {
  return (
    <ul
      aria-label="Rating colour guide"
      className={
        compact
          ? "flex flex-wrap justify-center gap-1 font-medium"
          : "my-2 flex flex-wrap gap-2"
      }
    >
      {RATING_RANGES.map((rating) => (
        <li
          key={rating.range}
          className={`rounded-full text-slate-800 ${compact ? "px-1 py-0 text-[9px] leading-[13px]" : "px-2.5 py-0.5 text-xs"} ${rating.class}`}
        >
          {rating.range}
        </li>
      ))}
    </ul>
  );
}
