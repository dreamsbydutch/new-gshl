"use client";

import { useState } from "react";
import type { Player } from "@gshl-types";
import { useWaivers, type useBestBall } from "@gshl-hooks/main/useBestBall";

const control =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm";
export function WaiverWire({
  actions,
  players,
  main,
}: {
  actions: ReturnType<typeof useBestBall>;
  players: Player[];
  main: string[];
}) {
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const { windows, players: pool, status, more } = useWaivers(search);
  const [target, setTarget] = useState<(typeof pool)[number] | "drop" | null>(
    null,
  );
  const [tier, setTier] = useState<"main" | "reserve">("reserve");
  const [dropId, setDropId] = useState("");
  const eligible = players.filter(
    (p) => target === "drop" || main.includes(p.id) === (tier === "main"),
  );
  const needsDrop =
    target === "drop" || eligible.length >= (tier === "main" ? 15 : 8);
  const rows = search
    ? pool
    : [...(windows ?? []), ...pool.filter((p) => !p.windowId)];
  const drop = eligible.find((p) => p.id === dropId);
  return (
    <section
      aria-label="Waiver wire"
      className="space-y-3 rounded-xl border bg-slate-50 p-3"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Waiver wire</h3>
        <button
          type="button"
          className="min-h-11 underline"
          disabled={actions.pending}
          onClick={() => {
            setTarget(target ? null : "drop");
            setDropId("");
            actions.clearError();
          }}
        >
          {target ? "Back to list" : "Drop a player"}
        </button>
      </div>
      {target ? (
        <>
          {target !== "drop" && (
            <>
              <p className="font-medium">
                {target.name} ·{" "}
                {target.deadline
                  ? "Bid closes " + new Date(target.deadline).toLocaleString()
                  : "Available immediately"}
              </p>
              <select
                aria-label="Destination"
                className={control}
                value={tier}
                onChange={(e) => {
                  setTier(e.target.value === "main" ? "main" : "reserve");
                  setDropId("");
                }}
              >
                <option value="main">Main roster</option>
                <option value="reserve">Reserves</option>
              </select>
            </>
          )}
          <select
            aria-label="Player to drop"
            className={control}
            value={dropId}
            onChange={(e) => setDropId(e.target.value)}
          >
            <option value="">
              {needsDrop ? "Choose a player to drop" : "Fill an open spot"}
            </option>
            {eligible.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} · {p.nhlPos.join("/")}
              </option>
            ))}
          </select>
          <p className="text-xs">
            {target === "drop"
              ? "This drop is permanent."
              : target.windowId
                ? "Binding bid. One add is reserved until the draw. Your drop only happens if you win."
                : "This add is binding and uses one matchup add."}{" "}
            {drop &&
              `${drop.fullName} will go on waivers for 48 hours if released.`}
          </p>
          {actions.error && (
            <p role="alert" className="text-red-800">
              {actions.error}
            </p>
          )}
          <button
            type="button"
            className="min-h-11 w-full rounded-lg bg-slate-900 text-white disabled:opacity-50"
            disabled={actions.pending || (needsDrop && !drop)}
            onClick={() => {
              if (target === "drop") void actions.drop(dropId);
              else void actions.claim(target.id, target.windowId, tier, dropId);
            }}
          >
            {actions.pending
              ? "Saving…"
              : target === "drop"
                ? "Confirm drop"
                : target.windowId
                  ? "Confirm bid"
                  : "Confirm add"}
          </button>
        </>
      ) : (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(text.trim());
            }}
          >
            <input
              className={control}
              type="search"
              placeholder="Player name"
              aria-label="Player name"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (!e.target.value) setSearch("");
              }}
            />
            <button className="px-2 font-medium" type="submit">
              Search
            </button>
          </form>
          <div className="max-h-80 divide-y overflow-y-auto">
            {rows.map((p) => (
              <button
                type="button"
                className="flex min-h-14 w-full items-center justify-between gap-2 py-1 text-left"
                key={p.id}
                onClick={() => {
                  setTarget(p);
                  actions.clearError();
                }}
              >
                <span>
                  {p.name}
                  <span className="block text-xs text-slate-600">
                    {p.positions.join("/")} · {p.team.join("/")}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold">
                  {p.deadline
                    ? "Bid · " + new Date(p.deadline).toLocaleDateString()
                    : "Add now"}
                </span>
              </button>
            ))}
            {status === "Exhausted" && !rows.length && (
              <p>No available players found.</p>
            )}
            {status === "CanLoadMore" ? (
              <button type="button" className={control} onClick={more}>
                More players
              </button>
            ) : (
              status !== "Exhausted" && <p role="status">Loading players…</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
