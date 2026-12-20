"use client";

import { useState } from "react";
import {
  FilePenLine,
  Minus,
  MoveHorizontal,
  Plus,
  UserRound,
} from "lucide-react";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import {
  usePlayerHistory,
  usePlayerTransactions,
} from "@gshl-hooks/main/usePlayerHistory";
import { seasonPlayerTransactions } from "@gshl-utils/features/player-gshl-history";
import type { Season } from "@gshl-types";

const transactionStyles = {
  add: { icon: Plus, color: "text-green-600", stroke: 5 },
  drop: { icon: Minus, color: "text-red-600", stroke: 5 },
  trade: { icon: MoveHorizontal, color: "text-blue-600", stroke: 3.5 },
  signing: {
    icon: FilePenLine,
    color: "bg-slate-100 text-slate-700",
    stroke: 2,
  },
  draft: { icon: UserRound, color: "bg-blue-50 text-blue-700", stroke: 2 },
};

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
          Draft and signing history could not be loaded.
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
        <ol className="divide-y divide-slate-100">
          {moves.map((move) => {
            const { icon: Icon, color, stroke } = transactionStyles[move.kind];
            return (
              <li
                key={move.transactionId}
                className="flex items-start gap-2 py-2"
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full ${color}`}
                >
                  <Icon
                    aria-hidden="true"
                    size={
                      move.kind === "signing" || move.kind === "draft" ? 20 : 26
                    }
                    strokeWidth={stroke}
                    fill={move.kind === "draft" ? "currentColor" : "none"}
                  />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
                    <strong className="text-sm capitalize text-slate-900">
                      {move.kind}
                    </strong>
                    {move.teams?.map((team) => (
                      <PlayerTeamLogo
                        key={team.id}
                        name={team.name}
                        src={team.logoUrl}
                        size={24}
                      />
                    ))}
                    {move.date && (
                      <span className="whitespace-nowrap text-xs tabular-nums text-slate-500">
                        <time dateTime={move.date}>{move.date}</time>
                        {move.timeShown && ` · ${move.timeShown}`}
                      </span>
                    )}
                  </div>
                  <p className="break-words text-sm leading-5 text-slate-700">
                    {move.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
