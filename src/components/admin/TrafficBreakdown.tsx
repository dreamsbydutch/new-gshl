"use client";
import { useState } from "react";
import type { TrafficList } from "@gshl-types";

const format = new Intl.NumberFormat("en-CA");
export function TrafficBreakdown({
  title,
  rows,
  unit = "Views",
  total,
}: {
  title: string;
  rows: TrafficList | undefined;
  unit?: string;
  total?: number;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const size = total ?? rows?.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const filtered = rows?.filter((r) =>
    r.label.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <section className="min-w-0">
      <div className="flex items-center justify-between gap-2 border-b pb-2">
        <h3 className="font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground">{unit} / share</span>
      </div>
      {!rows?.length ? (
        <p className="py-4 text-xs text-muted-foreground">
          {rows ? "No data in this period." : "Breakdown unavailable."}
        </p>
      ) : (
        <>
          {open && rows.length > 10 && (
            <input
              type="search"
              className="my-2 h-9 w-full rounded-md border px-3"
              aria-label={"Filter " + title}
              placeholder="Filter results"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <ol className={open ? "max-h-96 overflow-y-auto" : ""}>
            {(open ? filtered : rows.slice(0, 5))?.map(({ label, count }) => (
              <li
                key={label}
                className="relative flex min-h-10 items-center gap-2 border-b py-2 text-xs"
              >
                <progress
                  aria-hidden="true"
                  value={count}
                  max={Math.max(1, size)}
                  className="absolute inset-0 h-full w-full appearance-none opacity-10 [&::-moz-progress-bar]:bg-slate-500 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-slate-500"
                />
                <span className="relative min-w-0 flex-1 break-words">
                  {label}
                </span>
                <span className="font-medium">{format.format(count)}</span>
                <span className="w-14 text-right text-muted-foreground">
                  {size ? ((100 * count) / size).toFixed(1) + "%" : "-"}
                </span>
              </li>
            ))}
          </ol>
          {open && !filtered?.length && (
            <p className="py-2 text-xs">No matching results.</p>
          )}
          {rows.length > 5 && (
            <button
              className="min-h-10 text-xs font-medium underline underline-offset-4"
              aria-expanded={open}
              onClick={() => {
                setOpen(!open);
                setSearch("");
              }}
            >
              {open ? "Show less" : "Show all " + rows.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}
