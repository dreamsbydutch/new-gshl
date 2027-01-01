"use client";

import { useState, type ReactNode } from "react";

/** Numeric columns align right. The first column names the row. */
export function HealthTable({
  title,
  note,
  head,
  rows,
  empty,
  limit = 10,
}: {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: { key: string; cells: ReactNode[] }[];
  empty: string;
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="min-w-0">
      <h3 className="border-b pb-2 font-semibold">{title}</h3>
      {note && (
        <p className="pt-2 text-xs leading-relaxed text-muted-foreground">
          {note}
        </p>
      )}
      {rows.length ? (
        <div className="relative overflow-x-auto">
          <table className="w-full text-right text-xs">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="text-muted-foreground">
                {head.map((name) => (
                  <th
                    key={name}
                    scope="col"
                    className="whitespace-nowrap py-2 pl-3 pr-0 font-medium first:pl-0 first:text-left"
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(open ? rows : rows.slice(0, limit)).map(({ key, cells }) => (
                <tr key={key} className="border-t align-top">
                  {cells.map((cell, index) =>
                    index ? (
                      <td
                        key={head[index]}
                        className="whitespace-nowrap py-2 pl-3 pr-0"
                      >
                        {cell}
                      </td>
                    ) : (
                      <th
                        key={head[index]}
                        scope="row"
                        className="min-w-36 px-0 py-2 text-left font-normal [overflow-wrap:anywhere]"
                      >
                        {cell}
                      </th>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-4 text-xs text-muted-foreground">{empty}</p>
      )}
      {rows.length > limit && (
        <button
          className="min-h-10 text-xs font-medium underline underline-offset-4"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}
