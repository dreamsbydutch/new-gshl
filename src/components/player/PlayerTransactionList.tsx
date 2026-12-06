"use client";

import { useState } from "react";
import { usePlayerTransactions } from "@gshl-hooks/main/usePlayerHistory";
import type { Season } from "@gshl-types";

export function PlayerTransactionList({
  playerId,
  seasons,
  initialSeasonId,
}: {
  playerId: string;
  seasons: readonly Pick<Season, "id" | "name" | "nhlOnly" | "isActive">[];
  initialSeasonId?: string;
}) {
  const leagueSeasons = seasons.filter((season) => !season.nhlOnly);
  const [selection, setSelection] = useState<string>();
  const season =
    leagueSeasons.find((s) => s.id === (selection ?? initialSeasonId)) ??
    leagueSeasons.find((s) => s.isActive) ??
    leagueSeasons[0];
  const result = usePlayerTransactions(playerId, season?.id);

  return (
    <section
      aria-label="GSHL transactions"
      className="space-y-3 rounded-xl border p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">GSHL transactions</h3>
        {season && (
          <select
            aria-label="Transaction season"
            className="rounded-md border bg-white px-2 py-1 text-sm"
            value={season.id}
            onChange={(event) => setSelection(event.target.value)}
          >
            {leagueSeasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!season ? (
        <p className="text-sm text-slate-600">No GSHL season available.</p>
      ) : result?.failed ? (
        <p role="alert" className="text-sm">
          Transaction history could not be loaded.
        </p>
      ) : !result?.moves ? (
        <p role="status" className="text-sm text-slate-600">
          Loading transactions…
        </p>
      ) : result.moves.length === 0 ? (
        <p className="text-sm text-slate-600">
          No recorded transactions for this player in {season.name}.
        </p>
      ) : (
        <ol className="divide-y">
          {result.moves.map((move) => (
            <li key={move.transactionId} className="space-y-1 py-2">
              <div className="flex flex-wrap items-baseline gap-x-3 text-xs">
                <strong className="capitalize">{move.kind}</strong>
                <span className="tabular-nums text-slate-600">
                  <time dateTime={move.date}>{move.date}</time> ·{" "}
                  {move.timeShown}
                </span>
              </div>
              <p className="break-words text-sm">{move.description}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
