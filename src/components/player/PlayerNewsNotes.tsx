"use client";
import { ArrowUpRight } from "lucide-react";
import { usePlayerNewsNotes } from "@gshl-hooks/main/usePlayerNewsNotes";
import type { PlayerNewsNotesProps } from "@gshl-lib/types/player-props";

export function PlayerNewsNotes({ playerId }: PlayerNewsNotesProps) {
  const { data, isLoading } = usePlayerNewsNotes(playerId);
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-lg font-semibold">Latest notes</h3>
        <p className="text-xs text-slate-500">Player updates from RotoWire</p>
      </div>
      {isLoading ? (
        <p role="status" className="text-sm text-slate-500">
          Loading the latest notes…
        </p>
      ) : data.length ? (
        <ul className="divide-y rounded-2xl border border-slate-200 bg-white">
          {data.map((note) => (
            <li key={note.id}>
              <a
                href={note.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start justify-between gap-3 p-4 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {note.headline}
                  </span>
                  <time
                    dateTime={new Date(note.publishedAt).toISOString()}
                    className="text-xs text-slate-500"
                  >
                    {new Date(note.publishedAt).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-cyan-800">
                  RotoWire <ArrowUpRight aria-hidden="true" size={14} />
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">
          No recent notes for this player.
        </p>
      )}
    </section>
  );
}
