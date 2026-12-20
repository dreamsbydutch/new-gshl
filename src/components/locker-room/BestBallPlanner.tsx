"use client";

import { useState } from "react";
import type { Player } from "@gshl-types";
import {
  appearanceLimits,
  arrangeRoster,
  moveLimit,
  planMove,
  reserveLimit,
} from "@gshl-utils/features/best-ball-roster";

const action =
  "min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-40";

function PlayerName({ player }: { player: Player }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-medium">{player.fullName}</span>
      <span className="text-xs text-slate-500">
        {player.nhlTeam} · {player.nhlPos.join("/")}
      </span>
    </span>
  );
}

export function BestBallPlanner({ players }: { players: Player[] }) {
  const [history, setHistory] = useState(() => [
    arrangeRoster(players).main.flatMap((slot) =>
      slot.player ? [slot.player.id] : [],
    ),
  ]);
  const [promote, setPromote] = useState<string>();
  const [days, setDays] = useState(7);
  const used = history.length - 1;
  const ids = history[used]!;
  const { main } = arrangeRoster(
    players.filter((player) => ids.includes(player.id)),
  );
  const reserves = players.filter((player) => !ids.includes(player.id));
  const incoming = reserves.find((player) => player.id === promote);
  const move = (demote?: string) =>
    planMove(players, ids, used, promote, demote);
  function apply(next: string[]) {
    setHistory([...history, next]);
    setPromote(undefined);
  }
  const direct = move();
  const blocked = reserves.length > reserveLimit;
  const available = !blocked && used < moveLimit;
  return (
    <section
      aria-label="Best-ball roster planner"
      className="space-y-4 text-sm"
    >
      <div className="space-y-3 rounded-xl bg-slate-900 p-4 text-white">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Best-ball preview</h2>
          <span>{players.length} / 23 players</span>
        </div>
        <p className="text-xs leading-5 text-slate-200">
          Try the proposed rules with this roster. Changes last until you leave
          the planner. Game locks and live transactions are off.
        </p>
        <div className="flex items-center justify-between gap-2" role="status">
          <span>
            {moveLimit - used} of {moveLimit} moves left
          </span>
          <button
            type="button"
            className="min-h-11 px-2 underline disabled:opacity-40"
            disabled={!used}
            onClick={() => {
              setHistory(history.slice(0, -1));
              setPromote(undefined);
            }}
          >
            Undo move
          </button>
        </div>
      </div>
      {blocked && (
        <p role="alert">
          This roster needs {reserves.length - reserveLimit} fewer reserves to
          fit the proposal. All players are shown below. Moves are unavailable.
        </p>
      )}
      {!blocked && !available && (
        <p>
          All four moves for this matchup are used. Undo a move to try another
          combination.
        </p>
      )}
      <h3 className="font-semibold">
        Reserves · {reserves.length} / {reserveLimit}
      </h3>
      <p className="text-xs text-slate-600">
        Reserve games don’t count. Choose a reserve to fill an opening or swap
        with one main player for one move.
      </p>
      <ul className="divide-y divide-slate-200">
        {reserves.map((player) => (
          <li key={player.id} className="flex items-center gap-2 py-1">
            <PlayerName player={player} />
            {available && (
              <button
                type="button"
                className={action}
                aria-pressed={promote === player.id}
                aria-label={`${promote === player.id ? "Cancel" : "Select"} ${player.fullName}`}
                onClick={() =>
                  setPromote(promote === player.id ? undefined : player.id)
                }
              >
                {promote === player.id ? "Cancel" : "Select"}
              </button>
            )}
          </li>
        ))}
        {!reserves.length && (
          <li className="py-2 text-slate-500">No reserves yet.</li>
        )}
      </ul>
      {incoming && (
        <div
          role="status"
          className="sticky top-2 z-10 space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sky-950"
        >
          <p>
            Promote <strong>{incoming.fullName}</strong>
          </p>
          {direct && (
            <button
              type="button"
              className={action}
              onClick={() => apply(direct)}
            >
              Fill open slot
            </button>
          )}
          <p className="text-xs">
            {main.some(({ player }) => player && move(player.id))
              ? "Choose a legal swap below. Positions adjust automatically."
              : "No eligible swap for this player."}
          </p>
        </div>
      )}
      <h3 className="font-semibold">
        Main roster · {ids.length} / {main.length}
      </h3>
      <p className="text-xs text-slate-600">
        Every main player can score. Best ball selects complete games
        automatically. Injured players still occupy a slot.
      </p>
      {available && !incoming && reserves.length === reserveLimit && (
        <p>Reserves are full. Select a reserve above to swap.</p>
      )}
      <ul className="divide-y divide-slate-200">
        {main.map(({ position, player }, index) => {
          const next = player && available ? move(player.id) : null;
          return (
            <li key={index} className="flex min-h-12 items-center gap-2 py-1">
              <span className="w-8 rounded bg-slate-100 py-1 text-center text-xs font-semibold">
                {position}
              </span>
              {player ? (
                <PlayerName player={player} />
              ) : (
                <span className="text-slate-500">Open</span>
              )}
              {player && next && (
                <button
                  type="button"
                  className={action}
                  aria-label={`${incoming ? "Swap out" : "Reserve"} ${player.fullName}`}
                  onClick={() => apply(next)}
                >
                  {incoming ? "Swap" : "Reserve"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <details className="rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer font-semibold">
          How many games count?
        </summary>
        <label className="my-3 flex items-center justify-between">
          NHL game days
          <select
            className="rounded border p-2"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            {Array.from({ length: 14 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <dl className="flex justify-between">
          {Object.entries(appearanceLimits(days)).map(([name, value]) => (
            <div key={name}>
              <dt className="text-xs text-slate-500">{name}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-slate-600">
          Each skater game counts toward both its position and the overall
          limit. Goalies need at least three appearances per matchup.
        </p>
      </details>
    </section>
  );
}
