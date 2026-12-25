"use client";
import { useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type {
  HistoryFilterKey,
  TeamHistoryFilterDropdownsProps,
} from "@gshl-types";

export function FilterDropdowns({
  groups,
  filters,
  select,
  toggle,
  reset,
}: TeamHistoryFilterDropdownsProps) {
  const [open, setOpen] = useState<HistoryFilterKey | null>(null);
  const panel = useId();
  const current = groups.find((g) => g.key === open);
  const latest = groups.find((g) => g.key === "season")?.options[0];
  const active = groups.flatMap((g) =>
    g.options
      .filter((o) => filters[g.key].includes(o.value))
      .map((o) => ({ ...o, key: g.key, group: g.label })),
  );
  const shortcuts: {
    key: HistoryFilterKey;
    label: string;
    values: string[];
  }[] = [
    ...(latest
      ? [
          {
            key: "season" as const,
            label: latest.label,
            values: [latest.value],
          },
        ]
      : []),
    { key: "type", label: "Regular season", values: ["CC", "NC"] },
    { key: "type", label: "Playoffs", values: ["QF", "SF", "F"] },
  ];
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          document.getElementById(panel + open)?.focus();
          setOpen(null);
        }
      }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="mr-auto font-semibold">Matchups</h2>
        <button
          type="button"
          className="min-h-9 text-xs underline underline-offset-2 disabled:text-slate-400 disabled:no-underline"
          disabled={!active.length}
          onClick={() => {
            reset();
            setOpen(null);
          }}
        >
          Reset filters
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {groups.map((g) => {
          const selected = g.options.filter((o) =>
            filters[g.key].includes(o.value),
          );
          return (
            <button
              type="button"
              key={g.key}
              id={panel + g.key}
              aria-expanded={open === g.key}
              aria-controls={panel}
              className="flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md border border-slate-200 px-2 py-1 text-left last:col-span-2 hover:bg-slate-50 aria-expanded:border-slate-600 aria-expanded:bg-slate-50 sm:last:col-span-1"
              onClick={() => setOpen(open === g.key ? null : g.key)}
            >
              <span className="min-w-0">
                <span className="block text-[11px] text-slate-500">
                  {g.label}
                </span>
                <span className="block truncate text-xs font-semibold">
                  {selected.length === 0
                    ? "All"
                    : selected.length === 1
                      ? selected[0]?.label
                      : selected.length + " selected"}
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className={
                  open === g.key
                    ? "size-3.5 shrink-0 rotate-180"
                    : "size-3.5 shrink-0"
                }
              />
            </button>
          );
        })}
      </div>
      <div id={panel} hidden={!current}>
        {current && (
          <fieldset className="mt-2 border-y bg-slate-50 px-2 pb-2 text-xs">
            <legend className="sr-only">{current.label}</legend>
            <div className="flex items-center gap-3">
              <span className="mr-auto text-slate-600">Choose one or more</span>
              <button
                className="min-h-9 underline"
                type="button"
                onClick={() => select(current.key, [])}
              >
                Show all
              </button>
              <button
                className="min-h-9 font-semibold"
                type="button"
                onClick={() => {
                  setOpen(null);
                  document.getElementById(panel + current.key)?.focus();
                }}
              >
                Done
              </button>
            </div>
            <p className="pb-1 text-[11px] text-slate-500">
              Counts reflect the other filters.
            </p>
            <div className="grid max-h-60 grid-cols-2 gap-x-4 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
              {current.options.map((o) => (
                <label
                  key={o.value}
                  className="flex min-h-9 cursor-pointer items-center gap-2 border-t border-slate-200"
                >
                  <input
                    type="checkbox"
                    className="accent-slate-800"
                    checked={filters[current.key].includes(o.value)}
                    onChange={() => toggle(current.key, o.value)}
                  />
                  <span className="break-words">{o.label}</span>
                  <span className="ml-auto tabular-nums text-slate-500">
                    {o.count}
                    <span className="sr-only"> games</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 py-2 text-xs">
        {shortcuts.map((s) => {
          const pressed =
            filters[s.key].length === s.values.length &&
            s.values.every((v) => filters[s.key].includes(v));
          return (
            <button
              key={s.label}
              type="button"
              aria-pressed={pressed}
              className="min-h-9 rounded-md border border-slate-200 px-2 font-medium text-slate-600 hover:bg-slate-50 aria-pressed:bg-slate-800 aria-pressed:text-white"
              onClick={() => select(s.key, pressed ? [] : s.values)}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      {active.length ? (
        <div className="flex flex-wrap gap-1 pb-2">
          {active.map((o) => (
            <button
              type="button"
              key={o.key + o.value}
              aria-label={`Remove ${o.group} filter ${o.label}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-md bg-slate-100 px-2 text-xs hover:bg-slate-200"
              onClick={() => toggle(o.key, o.value)}
            >
              {o.label}
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <p className="pb-2 text-xs text-slate-500">
          Try Playoffs, Away and Win together, then choose an opponent.
        </p>
      )}
    </div>
  );
}
