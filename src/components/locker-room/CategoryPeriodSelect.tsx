import type { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { categoryPeriods } from "@gshl-utils/features/roster-categories";

export function CategoryPeriodSelect({
  period,
  setPeriod,
  error,
  isLoading,
}: ReturnType<typeof useRosterCategories>) {
  return (
    <>
      <select
        aria-label="NHL skater stats period"
        aria-busy={isLoading}
        value={period}
        className="min-h-8 rounded bg-transparent text-xs font-medium text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-600"
        onChange={(event) =>
          setPeriod(event.target.value as keyof typeof categoryPeriods)
        }
      >
        {Object.entries(categoryPeriods).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {error && (
        <span role="status" className="w-full text-xs text-slate-500">
          NHL category stats unavailable.
        </span>
      )}
    </>
  );
}
