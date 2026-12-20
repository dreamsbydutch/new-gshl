"use client";

import { useState } from "react";
import type { Player, TeamRosterProps } from "@gshl-types";
import { useTeamRosterView } from "@gshl-hooks";
import { RosterPlayerCard } from "@gshl-components/team/roster/RosterPlayerCard";
import {
  appearanceLimits,
  arrangeRoster,
  moveLimit,
  planMove,
  reserveLimit,
} from "@gshl-utils/features/best-ball-roster";

export function BestBallPlanner(props: TeamRosterProps) {
  const {
    currentRoster: players,
    contractByPlayerId,
    contractedPlayerIds,
    nhlTeamByAbbr,
  } = useTeamRosterView(props);
  const [history, setHistory] = useState<{ ids: string[]; used: number }[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [days, setDays] = useState(7);
  const last = history.at(-1);
  const used = last?.used ?? 0;
  const remaining = moveLimit - used;
  const { main } = arrangeRoster(
    last ? players.filter((p) => last.ids.includes(p.id)) : players,
  );
  const ids = main.flatMap((slot) => (slot.player ? [slot.player.id] : []));
  const reserves = players.filter((p) => !ids.includes(p.id));
  const down = players.filter(
    (p) => ids.includes(p.id) && picked.includes(p.id),
  );
  const up = reserves.filter((p) => picked.includes(p.id));
  const next = planMove(
    players,
    ids,
    used,
    up.map((p) => p.id),
    down.map((p) => p.id),
  );
  const blocked = reserves.length > reserveLimit;
  const lines = main.filter(
    (slot) => slot.position !== "D" && slot.position !== "G",
  );

  function card(
    player: Player | null,
    position: string,
    index: number,
    reserve = false,
  ) {
    if (!player)
      return (
        <div
          key={index}
          className="grid min-h-20 place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500"
        >
          {position} · Open
        </div>
      );
    const selected = picked.includes(player.id);
    const disabled =
      blocked ||
      !reserves.length ||
      !ids.length ||
      (!selected && (reserve ? up : down).length >= remaining);
    return (
      <div
        key={player.id}
        className={`relative flex min-w-0 flex-col justify-between rounded-lg border py-1 ${selected ? (reserve ? "border-emerald-600 bg-emerald-50" : "border-amber-600 bg-amber-50") : "border-slate-200 bg-white"}`}
      >
        <RosterPlayerCard
          player={player}
          contract={contractByPlayerId.get(player.id)}
          isUnderContract={contractedPlayerIds.has(player.id)}
          showSalaries={Boolean(props.showSalaries)}
          nhlTeamByAbbr={nhlTeamByAbbr}
          seasonId={props.currentTeam.seasonId}
          className="px-0.5 [overflow-wrap:anywhere] [&_a]:relative [&_a]:z-10 [&_button]:relative [&_button]:z-10"
        />
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`${reserve ? "Promote" : "Demote"} ${player.fullName}`}
          disabled={disabled}
          onClick={() =>
            setPicked(
              selected
                ? picked.filter((id) => id !== player.id)
                : [...picked, player.id],
            )
          }
          className="mt-1 min-h-7 text-xs font-semibold text-slate-700 after:absolute after:inset-0 after:rounded-lg hover:after:ring-1 hover:after:ring-sky-600 focus-visible:after:ring-2 focus-visible:after:ring-blue-600 disabled:opacity-40"
        >
          {position} · {selected ? (reserve ? "↑ Up" : "↓ Down") : "Select"}
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Best-ball roster planner"
      className="mx-auto max-w-md space-y-3 text-sm"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">
          Roster · {players.length}/23
        </h2>
        <span>
          {remaining} of {moveLimit} moves left
        </span>
      </div>
      <p className="text-xs leading-5 text-slate-600">
        Select equal numbers from the lineup and reserves. Each pair costs one
        move. Preview changes reset when you leave.
      </p>
      {blocked ? (
        <p role="alert">More than eight reserves. Swaps are unavailable.</p>
      ) : !remaining ? (
        <p>All four moves are used.</p>
      ) : !reserves.length || !ids.length ? (
        <p>A swap requires players on both sides.</p>
      ) : null}
      <div className="space-y-3 rounded-2xl border bg-gray-50 p-2">
        {(
          [
            ["Forwards", lines],
            ["Defense", main.filter((s) => s.position === "D")],
            ["Goalies", main.filter((s) => s.position === "G")],
          ] as const
        ).map(([title, slots]) => (
          <section key={title}>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {title}
            </h3>
            <div
              className={`grid gap-1 ${title === "Forwards" ? "grid-cols-3" : "grid-cols-2"}`}
            >
              {slots.map(({ player, position }, i) =>
                card(player, position, i),
              )}
            </div>
          </section>
        ))}
      </div>
      <section className="rounded-2xl border border-amber-200 bg-brown-50 p-2">
        <h3 className="mb-2 font-semibold">
          Reserves · {reserves.length}/{reserveLimit}
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {Array.from(
            { length: Math.max(reserveLimit, reserves.length) },
            (_, i) => card(reserves[i] ?? null, "Reserve", i, true),
          )}
        </div>
      </section>
      {picked.length > 0 ? (
        <div className="sticky bottom-[calc(var(--app-primary-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 space-y-2 rounded-xl bg-slate-900 p-3 text-xs text-white shadow-lg lg:bottom-3">
          <div role="status" className="space-y-1">
            <p>
              <strong className="text-amber-200">↓ Down ({down.length})</strong>{" "}
              {down.map((p) => p.fullName).join(", ")}
            </p>
            <p>
              <strong className="text-emerald-200">↑ Up ({up.length})</strong>{" "}
              {up.map((p) => p.fullName).join(", ")}
            </p>
            {next ? (
              <p>{remaining - up.length} moves left after this exchange.</p>
            ) : (
              <p>
                {up.length !== down.length
                  ? `Select ${Math.abs(up.length - down.length)} more from ${up.length > down.length ? "the lineup" : "reserves"}.`
                  : "These players don’t fit the lineup positions. Adjust your selection."}
              </p>
            )}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              className="min-h-11 px-2"
              onClick={() => setPicked([])}
            >
              Clear
            </button>
            <button
              type="button"
              className="min-h-11 flex-1 rounded-lg bg-white px-2 font-semibold text-slate-900 disabled:opacity-50"
              disabled={!next}
              onClick={() => {
                if (!next) return;
                setHistory([...history, { ids: next, used: used + up.length }]);
                setPicked([]);
              }}
            >
              {next
                ? `Confirm ${up.length}-for-${up.length} · ${up.length} move${up.length === 1 ? "" : "s"}`
                : "Confirm exchange"}
            </button>
          </div>
        </div>
      ) : (
        last && (
          <button
            type="button"
            className="min-h-11 w-full rounded-lg border font-semibold"
            onClick={() => setHistory(history.slice(0, -1))}
          >
            Undo last exchange
          </button>
        )
      )}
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
