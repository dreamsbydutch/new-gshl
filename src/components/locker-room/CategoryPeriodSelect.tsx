import type { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { categoryPeriods } from "@gshl-utils/features/roster-categories";

export function CategoryPeriodSelect({
  visible,
  update,
  period,
  setPeriod,
  error,
  isLoading,
}: ReturnType<typeof useRosterCategories>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-pressed={visible.schedule}
          onClick={() => update({ schedule: !visible.schedule })}
          className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 font-medium text-slate-600 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
        >
          Schedule
        </button>
        <div
          role="group"
          aria-label="Player card categories"
          className="flex rounded-lg border bg-white p-0.5"
        >
          {(["off", "stats", "ranks"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={visible.stats === mode}
              onClick={() => update({ stats: mode })}
              className="min-h-9 rounded-md px-2 font-medium capitalize text-slate-600 aria-pressed:bg-slate-900 aria-pressed:text-white"
            >
              {mode}
            </button>
          ))}
        </div>
      </div>
      {visible.stats !== "off" && (
        <select
          aria-label="NHL stats period"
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
      )}
      {visible.stats !== "off" && error && (
        <span role="status" className="w-full text-xs text-slate-500">
          NHL category stats unavailable.
        </span>
      )}
    </div>
  );
}
