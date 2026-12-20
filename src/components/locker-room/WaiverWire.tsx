"use client";

import { useRef, useState, type ComponentProps } from "react";
import type { Player } from "@gshl-types";
import { useWaivers, type useBestBall } from "@gshl-hooks/main/useBestBall";

import { RosterPlayerCard } from "@gshl-components/team/roster/RosterPlayerCard";

const columns = [
  ["F", "Forwards"],
  ["D", "Defense"],
  ["G", "Goalies"],
] as const;

const control =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm";
export function WaiverWire({
  actions,
  players,
  main,
  ...cardProps
}: Pick<
  ComponentProps<typeof RosterPlayerCard>,
  "nhlTeamByAbbr" | "schedule" | "seasonId"
> & {
  actions: ReturnType<typeof useBestBall>;
  players: Player[];
  main: string[];
}) {
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const panel = useRef<HTMLElement>(null);
  const [target, setTarget] = useState<
    ReturnType<typeof useWaivers>["players"][number] | "drop" | null
  >(null);
  const [tier, setTier] = useState<"main" | "reserve">("reserve");
  const [dropId, setDropId] = useState("");
  const eligible = players.filter(
    (p) => target === "drop" || main.includes(p.id) === (tier === "main"),
  );
  const needsDrop =
    target === "drop" || eligible.length >= (tier === "main" ? 15 : 8);
  const drop = eligible.find((p) => p.id === dropId);
  return (
    <section
      ref={panel}
      aria-label="Waiver wire"
      className="scroll-mt-24 space-y-2"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">
          {target ? "Transaction" : "Available players"}
        </h3>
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
      ) : null}
      <div hidden={!!target} className="space-y-2">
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
        <div className="grid grid-cols-3 items-start gap-1">
          {columns.map(([group, label]) => (
            <WaiverColumn
              key={group}
              group={group}
              label={label}
              search={search}
              {...cardProps}
              onChoose={(player) => {
                setTarget(player);
                actions.clearError();
                panel.current?.scrollIntoView({ block: "start" });
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function WaiverColumn({
  group,
  label,
  search,
  onChoose,
  ...cardProps
}: Pick<
  ComponentProps<typeof RosterPlayerCard>,
  "nhlTeamByAbbr" | "schedule" | "seasonId"
> & {
  group: "F" | "D" | "G";
  label: string;
  search: string;
  onChoose: (player: ReturnType<typeof useWaivers>["players"][number]) => void;
}) {
  const { players, status, more } = useWaivers(search, group);
  return (
    <section aria-label={label} className="min-w-0 space-y-1">
      <h4 className="text-center text-xs font-semibold text-slate-600">
        {label}
      </h4>
      {players.map((p) => (
        <div key={p.id} className="rounded-lg border border-slate-200 bg-white">
          <RosterPlayerCard
            {...cardProps}
            className="grid-cols-3 px-1 pb-0.5 pt-1"
            player={{
              id: p.id,
              fullName: p.name,
              nhlPos: p.positions,
              nhlTeam: p.team,
              overallRating: p.overallRating,
              overallRk: p.overallRk,
            }}
            isUnderContract={false}
            showSalaries={false}
            selection={{
              label: (p.windowId ? "Bid on " : "Add ") + p.name,
              pressed: false,
              disabled: false,
              onToggle: () => onChoose(p),
            }}
          />
          {p.deadline && (
            <p className="text-center text-[10px] text-amber-800">
              Bid by {new Date(p.deadline).toLocaleDateString()}
            </p>
          )}
        </div>
      ))}
      {status === "Exhausted" && !players.length && (
        <p className="text-center text-xs">No players found.</p>
      )}
      {status === "CanLoadMore" ? (
        <button
          type="button"
          className={control}
          aria-label={"Load 15 more " + label.toLowerCase()}
          onClick={more}
        >
          Load 15 more
        </button>
      ) : (
        status !== "Exhausted" && (
          <p role="status" className="text-center text-xs">
            Loading…
          </p>
        )
      )}
    </section>
  );
}
