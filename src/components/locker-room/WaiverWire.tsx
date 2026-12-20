"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import type { GSHLTeam, NHLTeam, Player } from "@gshl-types";
import { useWaivers, useBestBall } from "@gshl-hooks/main/useBestBall";
import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import { useRosterSchedule } from "@gshl-hooks/features/useRosterSchedule";
import { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { CategoryPeriodSelect } from "./CategoryPeriodSelect";
import {
  managementDate,
  waiverLimit,
} from "@gshl-utils/features/best-ball-roster";
import { buildLockerRoomNavigationHref } from "@gshl-utils/features/contextual-navigation";
import { TeamRosterSkeleton } from "@gshl-skeletons";
import { getPlayerNhlAbbreviation } from "@gshl-utils/domain/player";
import { RosterPlayerCard } from "@gshl-components/team/roster/RosterPlayerCard";

const filters = [
  [undefined, "Overall"],
  ["F", "Forwards"],
  ["D", "Defense"],
  ["G", "Goalies"],
] as const;

const control =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm";

export function WaiversPage({
  team,
  players,
  nhlTeams,
}: {
  team: GSHLTeam;
  players: Player[];
  nhlTeams: NHLTeam[];
}) {
  const day = useLeagueToday(managementDate);
  const actions = useBestBall(team.id, day);
  const { data } = actions;
  const categories = useRosterCategories(Boolean(data?.canEdit));
  const schedule = useRosterSchedule(data?.weekId ?? null);
  const nhlTeamByAbbr = useMemo(
    () => new Map(nhlTeams.map((t) => [t.abbr.trim().toUpperCase(), t])),
    [nhlTeams],
  );
  if (!data) return <TeamRosterSkeleton />;
  return (
    <section className="mx-auto max-w-md space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Waivers</h2>
        <Link
          className="inline-flex min-h-11 items-center underline"
          href={buildLockerRoomNavigationHref("", {
            view: "roster",
            owner: team.ownerId,
            season: team.seasonId,
          })}
        >
          Back to roster
        </Link>
      </div>
      {data.canEdit ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              {waiverLimit - data.adds - data.reserved}/{waiverLimit} adds left
              {data.reserved > 0 && ` (${data.reserved} pending)`}
            </p>
            <CategoryPeriodSelect {...categories} />
          </div>
          {schedule.unavailable && (
            <p role="status">NHL schedule unavailable.</p>
          )}
          <WaiverWire
            fullPage
            categoryLookup={categories.lookup}
            key={data.revision + "-" + data.weekId}
            actions={actions}
            players={players}
            main={data.main}
            remaining={schedule.remaining}
            nhlTeamByAbbr={nhlTeamByAbbr}
            schedule={schedule.days}
            seasonId={team.seasonId}
          />
        </>
      ) : (
        <p>Waivers are available to the team owner during an active matchup.</p>
      )}
    </section>
  );
}

export function WaiverWire({
  fullPage = false,
  actions,
  players,
  main,
  remaining,
  ...cardProps
}: Pick<
  ComponentProps<typeof RosterPlayerCard>,
  "nhlTeamByAbbr" | "schedule" | "seasonId" | "categoryLookup"
> & {
  actions: ReturnType<typeof useBestBall>;
  fullPage?: boolean;
  players: Player[];
  main: string[];
  remaining?: Record<string, number>;
}) {
  const [group, setGroup] = useState<(typeof filters)[number][0]>();
  const [active, setActive] = useState(false);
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
      {(fullPage || target) && (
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
      )}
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
        {fullPage && (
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
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Waiver position"
            className="grid grow grid-cols-4 rounded-lg border bg-white p-0.5 text-xs"
          >
            {filters.map(([value, label]) => (
              <button
                type="button"
                key={label}
                aria-pressed={group === value}
                onClick={() => setGroup(value)}
                className="min-h-10 rounded-md px-1 font-medium aria-pressed:bg-slate-900 aria-pressed:text-white"
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={active}
            onClick={() => setActive(!active)}
            title="Only players with games remaining this week"
            className="min-h-11 rounded-lg border bg-white px-3 text-xs font-semibold aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white"
          >
            Active
          </button>
        </div>
        {active && !remaining ? (
          <p role="status">Waiting for the NHL schedule.</p>
        ) : (
          <WaiverList
            key={JSON.stringify([group, active, search])}
            group={group}
            remaining={active ? remaining : undefined}
            search={search}
            {...cardProps}
            onChoose={(player) => {
              setTarget(player);
              actions.clearError();
              panel.current?.scrollIntoView({ block: "start" });
            }}
          />
        )}
      </div>
    </section>
  );
}

function WaiverList({
  group,
  remaining,
  search,
  onChoose,
  ...cardProps
}: Pick<
  ComponentProps<typeof RosterPlayerCard>,
  "nhlTeamByAbbr" | "schedule" | "seasonId" | "categoryLookup"
> & {
  group?: "F" | "D" | "G";
  remaining?: Record<string, number>;
  search: string;
  onChoose: (player: ReturnType<typeof useWaivers>["players"][number]) => void;
}) {
  const { players, status, more } = useWaivers(search, group, remaining);
  return (
    <section aria-label="Waiver results" className="grid grid-cols-2 gap-1.5">
      {players.map((p) => {
        const games = remaining?.[getPlayerNhlAbbreviation(p.team) ?? ""];
        return (
          <div
            key={p.id}
            className="min-w-0 rounded-lg border border-slate-200 bg-white"
          >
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
            {games != null && (
              <p className="pb-1 text-center text-xs font-semibold text-emerald-800">
                {games} {games === 1 ? "game" : "games"} left this week
              </p>
            )}
            {p.deadline && (
              <p className="text-center text-[10px] text-amber-800">
                Bid by {new Date(p.deadline).toLocaleDateString()}
              </p>
            )}
          </div>
        );
      })}
      {status === "Exhausted" && !players.length && (
        <p className="col-span-full text-center text-xs">
          {remaining
            ? "No matching players with games left this week."
            : "No players found."}
        </p>
      )}
      {status === "CanLoadMore" ? (
        <button
          type="button"
          className={`${control} col-span-full`}
          onClick={more}
        >
          Load 15 more
        </button>
      ) : (
        status !== "Exhausted" && (
          <p role="status" className="col-span-full text-center text-xs">
            Loading…
          </p>
        )
      )}
    </section>
  );
}
