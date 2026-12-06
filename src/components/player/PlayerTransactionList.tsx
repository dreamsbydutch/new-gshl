"use client";

import { useState } from "react";
import {
  usePlayerHistory,
  usePlayerTransactions,
} from "@gshl-hooks/main/usePlayerHistory";
import { seasonPlayerTransactions } from "@gshl-utils/features/player-gshl-history";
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
  const result = usePlayerTransactions(
    playerId,
    leagueSeasons.map((s) => s.id),
  );
  const history = usePlayerHistory(playerId, undefined, !!playerId);
  const summary =
    history.data && "teams" in history.data ? history.data : undefined;
  const available = leagueSeasons
    .map((s) => ({
      season: s,
      moves: seasonPlayerTransactions(s.id, result?.moves[s.id] ?? [], summary),
    }))
    .filter(({ moves }) => moves.length > 0);
  const selected =
    available.find(
      ({ season }) => season.id === (selection ?? initialSeasonId),
    ) ??
    available.find(({ season }) => season.isActive) ??
    available[0];
  const season = selected?.season;
  const moves = selected?.moves ?? [];
  const loading = !result || result.loading || history.isLoading;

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
            {available.map(({ season: s }) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {result?.failed && (
        <p role="alert" className="text-sm">
          Roster moves could not be loaded.
        </p>
      )}
      {history.error && (
        <p role="alert" className="text-sm">
          Draft history could not be loaded.
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm text-slate-600">
          Loading transactions…
        </p>
      )}
      {moves.length === 0 ? (
        !loading &&
        !result?.failed &&
        !history.error && (
          <p className="text-sm text-slate-600">
            No recorded transactions for this player.
          </p>
        )
      ) : (
        <ol className="divide-y">
          {moves.map((move) => (
            <li key={move.transactionId} className="space-y-1 py-2">
              <div className="flex flex-wrap items-baseline gap-x-3 text-xs">
                <strong className="capitalize">{move.kind}</strong>
                {move.date && (
                  <span className="tabular-nums text-slate-600">
                    <time dateTime={move.date}>{move.date}</time>
                    {move.timeShown && ` · ${move.timeShown}`}
                  </span>
                )}
              </div>
              <p className="break-words text-sm">{move.description}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
