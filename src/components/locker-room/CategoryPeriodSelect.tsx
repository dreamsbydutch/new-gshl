import { CalendarDays, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import type { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { categoryPeriods } from "@gshl-utils/features/roster-categories";

const shortPeriods = {
  season: "Season",
  month: "Month",
  fortnight: "2 weeks",
  week: "Week",
} as const;

export function CategoryPeriodSelect({
  children,
  roster,
  visible,
  update,
  period,
  setPeriod,
  error,
  isLoading,
}: ReturnType<typeof useRosterCategories> & { children?: ReactNode }) {
  return (
    <div className="[container-type:inline-size]">
      <div className="flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-slate-600 [@container(min-width:330px)]:gap-1.5 [@container(min-width:330px)]:text-xs">
        {children}
        <button
          type="button"
          aria-label="Schedule"
          title="Schedule"
          aria-pressed={visible.schedule}
          onClick={() => update({ schedule: !visible.schedule })}
          className={`flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white ${roster ? "flex-1" : "[@container(min-width:420px)]:px-2"}`}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span
            className={
              roster
                ? "hidden [@container(min-width:360px)]:inline"
                : "hidden [@container(min-width:420px)]:inline"
            }
          >
            Schedule
          </span>
        </button>
        {roster ? (
          <button
            type="button"
            aria-pressed={visible.stats !== "off"}
            onClick={() =>
              update({ stats: visible.stats === "off" ? "stats" : "off" })
            }
            className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-2 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
          >
            Stats
          </button>
        ) : (
          <div
            role="group"
            aria-label="Player card categories"
            className="flex h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            {(["off", "stats", "ranks"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={visible.stats === mode}
                onClick={() => update({ stats: mode })}
                className="min-w-0 grow rounded-md px-1 capitalize aria-pressed:bg-slate-900 aria-pressed:text-white"
              >
                {mode}
              </button>
            ))}
          </div>
        )}
        {(roster || visible.stats !== "off") && (
          <label className="relative flex h-10 w-[4.5rem] shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-blue-600 [@container(min-width:330px)]:w-20">
            <span aria-hidden="true">{shortPeriods[period]}</span>
            <ChevronDown size={13} aria-hidden="true" />
            <select
              aria-label="NHL stats period"
              aria-busy={isLoading}
              value={period}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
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
          </label>
        )}
      </div>
      {(visible.stats !== "off" || (roster && period !== "season")) &&
        error && (
          <p role="status" className="mt-1 text-xs text-slate-500">
            NHL stats unavailable for this period.
          </p>
        )}
    </div>
  );
}
