"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import type { TeamHistoryFilterDropdownsProps } from "@gshl-types";
import { MatchupType } from "@gshl-utils";

const stages = [
  { label: "All games", values: [] as string[] },
  {
    label: "Regular season",
    values: [MatchupType.CONFERENCE, MatchupType.NON_CONFERENCE],
  },
  {
    label: "Playoffs",
    values: [
      MatchupType.QUARTER_FINAL,
      MatchupType.SEMI_FINAL,
      MatchupType.FINAL,
    ],
  },
  { label: "Losers tourney", values: [MatchupType.LOSERS_TOURNAMENT] },
];
const choice =
  "min-h-9 px-2 text-xs rounded-md text-slate-600 hover:bg-slate-100 aria-pressed:bg-slate-800 aria-pressed:text-white";

export function FilterDropdowns({
  groups,
  filters,
  select,
  toggle,
  reset,
}: TeamHistoryFilterDropdownsProps) {
  const id = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [more, setMore] = useState(false);
  const opponents = groups.find((g) => g.key === "opponent")?.options ?? [];
  const query = search.trim().toLowerCase();
  const found = opponents.filter((o) =>
    [o.label, o.team].some((name) => name?.toLowerCase().includes(query)),
  );
  const stage = stages.find(
    (s) =>
      s.values.length === filters.type.length &&
      s.values.every((v) => filters.type.includes(v)),
  );
  const selected = groups.flatMap((group) =>
    group.options
      .filter((o) => filters[group.key].includes(o.value))
      .map((o) => ({ ...o, key: group.key })),
  );
  const chips = selected.filter((o) => o.key !== "type" || !stage);
  function close() {
    setSearch("");
    setOpen(false);
    toggleRef.current?.focus();
  }
  return (
    <div className="space-y-2 pb-2 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Matchups</h2>
        <button
          type="button"
          className="min-h-9 underline underline-offset-2 disabled:text-slate-400 disabled:no-underline"
          disabled={!selected.length && !search}
          onClick={() => {
            reset();
            setSearch("");
            setOpen(false);
            setMore(false);
          }}
        >
          Reset all
        </button>
      </div>
      <div
        onKeyDown={(e) => {
          if (open && e.key === "Escape") close();
        }}
      >
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border bg-white px-2 focus-within:ring-1 focus-within:ring-slate-500">
            <Search
              className="size-4 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <input
              className="h-9 min-w-0 flex-1 bg-transparent outline-none"
              type="search"
              aria-label="Find opponent by owner or team"
              aria-controls={id}
              placeholder="Search opponents"
              value={search}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onChange={(e) => {
                setSearch(e.target.value);
                setOpen(true);
              }}
            />
            <button
              ref={toggleRef}
              type="button"
              id={id + "-toggle"}
              aria-controls={id}
              aria-expanded={open}
              aria-label={
                open ? "Done choosing opponents" : "Browse all opponents"
              }
              className="flex min-h-9 items-center gap-1 text-slate-500"
              onClick={() => (open ? close() : setOpen(true))}
            >
              {open ? (
                "Done"
              ) : (
                <>
                  <span className="hidden sm:inline">Browse owners</span>
                  <ChevronDown className="size-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            aria-expanded={more}
            aria-controls={id + "-more"}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border px-2 aria-expanded:bg-slate-100"
            onClick={() => {
              setMore(!more);
              setOpen(false);
              setSearch("");
            }}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            More filters
          </button>
        </div>
        <div id={id} hidden={!open} className="mt-1 rounded-md border bg-white">
          <div className="flex items-center justify-between border-b px-3">
            <span className="font-semibold">Head-to-head · W–L–T</span>
            <button
              type="button"
              disabled={!filters.opponent.length}
              className="min-h-9 underline disabled:text-slate-400 disabled:no-underline"
              onClick={() => select("opponent", [])}
            >
              Clear opponents
            </button>
          </div>
          <div className="grid max-h-72 overflow-y-auto sm:grid-cols-2 sm:divide-x">
            {!found.length && (
              <p className="p-3 text-slate-500">No matching owner or team.</p>
            )}
            {[true, false].map((active) => {
              const owners = found.filter((o) => Boolean(o.active) === active);
              return owners.length ? (
                <fieldset key={String(active)} className="min-w-0 px-2 pb-1">
                  <legend className="px-1 py-2 font-medium text-slate-500">
                    {active ? "Active" : "Former"} owners ({owners.length})
                  </legend>
                  {owners.map((o) => (
                    <label
                      key={o.value}
                      className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-slate-100 px-1 hover:bg-slate-50 has-[:checked]:bg-slate-100"
                    >
                      <input
                        type="checkbox"
                        checked={filters.opponent.includes(o.value)}
                        onChange={() => toggle("opponent", o.value)}
                        className="accent-slate-800"
                      />
                      {o.logoUrl && (
                        <Image
                          src={o.logoUrl}
                          width={24}
                          height={24}
                          className="size-6 shrink-0 object-contain"
                          alt=""
                        />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {o.label}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {o.team}
                        </span>
                      </span>
                      <span className="ml-auto shrink-0 text-[11px] tabular-nums text-slate-500">
                        {o.record ??
                          (!o.hasGames
                            ? "No games"
                            : o.count
                              ? "Pending"
                              : "No matches")}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : null;
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-3 text-[11px] text-slate-500">
            <span>
              Select one or more opponents. Records follow your filters.
            </span>
            <button
              type="button"
              className="min-h-9 text-xs font-semibold text-slate-900"
              onClick={close}
            >
              Done
            </button>
          </div>
        </div>
      </div>
      <div
        role="group"
        aria-label="Competition"
        className="flex flex-wrap items-center gap-1"
      >
        {stages.map((s) => (
          <button
            type="button"
            key={s.label}
            className={choice}
            aria-pressed={stage === s}
            onClick={() => select("type", s.values)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div id={id + "-more"} hidden={!more} className="divide-y border-y">
        {groups
          .filter((g) => g.key !== "opponent")
          .map((g) => (
            <div
              key={g.key}
              role="group"
              aria-label={g.label}
              className="flex flex-wrap items-center gap-1 py-1"
            >
              <span className="w-20 font-medium">{g.label}</span>
              <button
                type="button"
                className={choice}
                aria-pressed={!filters[g.key].length}
                onClick={() => select(g.key, [])}
              >
                All
              </button>
              {g.options.map((o) => (
                <button
                  type="button"
                  key={o.value}
                  className={choice}
                  aria-pressed={filters[g.key].includes(o.value)}
                  onClick={() => toggle(g.key, o.value)}
                >
                  {o.label}{" "}
                  <span className="tabular-nums opacity-75">{o.count}</span>
                </button>
              ))}
            </div>
          ))}
      </div>
      {!!chips.length && (
        <div className="flex flex-wrap gap-1">
          {chips.map((o) => (
            <button
              key={o.key + o.value}
              type="button"
              aria-label={`Remove ${o.label}`}
              className="inline-flex min-h-8 items-center gap-1 rounded bg-slate-100 px-2"
              onClick={() => toggle(o.key, o.value)}
            >
              {o.label}
              <X aria-hidden="true" className="size-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
