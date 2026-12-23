"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import type {
  GSHLTeam,
  NHLTeam,
  Player,
  PlayerPositionGroup,
} from "@gshl-types";
import { useWaivers, useBestBall } from "@gshl-hooks/main/useBestBall";
import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useRosterSchedule } from "@gshl-hooks/features/useRosterSchedule";
import { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { CategoryPeriodSelect } from "./CategoryPeriodSelect";
import { waiverLimit } from "@gshl-utils/features/best-ball-roster";
import { buildLockerRoomNavigationHref } from "@gshl-utils/features/contextual-navigation";
import { TeamRosterSkeleton } from "@gshl-skeletons";
import { getPlayerNhlAbbreviation } from "@gshl-utils/domain/player";
import { LineupPlayerCard } from "./LineupPlayerCard";
import { useContracts } from "@gshl-hooks/main/useContract";
import { useWaiverSelection } from "@gshl-hooks/features/useWaiverSelection";
import { getContractedRosterPlayerIds } from "@gshl-utils/features/team-roster";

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
  const day = useLeagueToday(leagueDay);
  const actions = useBestBall(team.id, day);
  const { data } = actions;
  const categories = useRosterCategories(Boolean(data?.canEdit));
  const schedule = useRosterSchedule(
    data?.weekId ?? null,
    Boolean(data?.canEdit),
  );
  const nhlTeamByAbbr = useMemo(
    () => new Map(nhlTeams.map((t) => [t.abbr.trim().toUpperCase(), t])),
    [nhlTeams],
  );
  const contracts = useContracts({
    filters: { ownerIds: team.ownerId },
    enabled: Boolean(team.ownerId && data?.canEdit),
  });
  if (!data || contracts.isLoading) return <TeamRosterSkeleton />;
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
          </div>
          <CategoryPeriodSelect {...categories} />
          {schedule.unavailable && (
            <p role="status">NHL schedule unavailable.</p>
          )}
          <FullWaiverBoard
            activeSchedule={schedule.days}
            contractedIds={getContractedRosterPlayerIds(contracts.data, day)}
            categoryLookup={categories.waiverLookup}
            categoryRanks={categories.ranks}
            key={data.revision + "-" + data.weekId}
            actions={actions}
            players={players}
            remaining={schedule.remaining}
            nhlTeamByAbbr={nhlTeamByAbbr}
            schedule={categories.visible.schedule ? schedule.days : undefined}
            seasonId={team.seasonId}
          />
        </>
      ) : (
        <p>Waivers are available to the team owner during an active matchup.</p>
      )}
    </section>
  );
}

function FullWaiverBoard({
  actions,
  players,
  contractedIds,
  ...props
}: Omit<
  ComponentProps<typeof WaiverWire>,
  "selection" | "onPick" | "fullPage"
> & {
  actions: ReturnType<typeof useBestBall>;
  players: Player[];
  contractedIds: ReadonlySet<string>;
}) {
  const selection = useWaiverSelection(actions, players, contractedIds);
  const rosterRef = useRef<HTMLElement>(null);
  const main: readonly string[] = actions.data!.main;
  return (
    <>
      <WaiverWire {...props} fullPage selection={selection} />
      {selection.needsDrop && (
        <section
          ref={rosterRef}
          aria-label="Choose a player to drop"
          className="scroll-mt-32 space-y-2"
        >
          {["Lineup", "Reserves"].map((title) => {
            const group = players.filter(
              (p) => main.includes(p.id) === (title === "Lineup"),
            );
            return (
              group.length > 0 && (
                <div key={title}>
                  <h3 className="mb-1 font-semibold">{title}</h3>
                  <div className="grid grid-cols-2 gap-1">
                    {group.map((p) => {
                      const pressed = selection.drop?.id === p.id;
                      return (
                        <div
                          key={p.id}
                          className={
                            pressed
                              ? "rounded-lg border border-amber-600 bg-amber-50 ring-1 ring-amber-600"
                              : "rounded-lg border bg-white"
                          }
                        >
                          <LineupPlayerCard
                            player={p}
                            className="grid-cols-3 px-1 py-1"
                            nhlTeamByAbbr={props.nhlTeamByAbbr}
                            seasonId={props.seasonId}
                            schedule={props.schedule}
                            categoryLookup={props.categoryLookup}
                            categoryRanks={props.categoryRanks}
                            showSalaries={false}
                            isUnderContract={contractedIds.has(p.id)}
                            selection={{
                              label: "Drop " + p.fullName,
                              pressed,
                              disabled: selection.blocked,
                              onToggle: () => selection.toggleDrop(p.id),
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            );
          })}
        </section>
      )}
      <WaiverConfirmation
        selection={selection}
        actions={actions}
        onRoster={() => rosterRef.current?.scrollIntoView({ block: "start" })}
      />
    </>
  );
}

export function WaiverConfirmation({
  selection,
  actions,
  onRoster,
}: {
  selection: ReturnType<typeof useWaiverSelection>;
  actions: ReturnType<typeof useBestBall>;
  onRoster: () => void;
}) {
  const {
    target,
    incoming,
    drop,
    tier,
    needsDrop,
    openMain,
    openReserve,
    blocked,
    buyout,
    problem,
    ready,
  } = selection;
  if (!target) return null;
  const bid = !!incoming?.windowId;
  const left =
    waiverLimit - (actions.data?.adds ?? 0) - (actions.data?.reserved ?? 0);
  return (
    <div className="sticky bottom-[calc(var(--app-primary-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 space-y-2 rounded-xl bg-slate-900 p-3 text-xs text-white shadow-lg lg:bottom-3">
      <div role="status" className="space-y-1">
        {incoming && (
          <p className="text-sm font-semibold tabular-nums">
            {bid
              ? "Reserves 1 add for the draw matchup"
              : left > 0
                ? `Adds left ${left} → ${left - 1}`
                : "No adds left"}
          </p>
        )}
        {incoming && (
          <p className="font-semibold text-emerald-200">
            {bid ? "Bid on" : "Add"} {incoming.name}
            {tier && (tier === "main" ? " to starters" : " to reserves")}
          </p>
        )}
        {drop && (
          <p className="font-semibold text-amber-200">
            Drop {drop.fullName} to 48-hour waivers{bid ? " if you win" : ""}
          </p>
        )}
        {needsDrop && !drop && !problem && (
          <p>
            {incoming
              ? "No eligible openings. Select a player to replace."
              : "Select a roster card to drop a player."}
          </p>
        )}
        {bid && incoming.deadline && (
          <p>
            Binding bid in a weighted draw. Deadline{" "}
            {new Date(incoming.deadline).toLocaleString()}
          </p>
        )}
      </div>
      {buyout && drop && (
        <p role="alert" className="rounded-lg bg-amber-100 p-2 text-amber-950">
          <strong>Buyout warning.</strong>{" "}
          {bid ? "If you win, dropping" : "Dropping"} {drop.fullName} carries a
          50% cap charge for the remaining contract years. A final-year buyout
          runs through next season. The app records the buyout when the drop
          takes effect.
        </p>
      )}
      {(problem || actions.error) && (
        <p role="alert" className="text-red-200">
          {problem || actions.error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="min-h-11 px-2"
          disabled={actions.pending}
          onClick={() => selection.choose(null)}
        >
          Clear
        </button>
        {!needsDrop ? (
          (["reserve", "main"] as const).map(
            (destination) =>
              (destination === "main" ? openMain : openReserve) && (
                <button
                  key={destination}
                  type="button"
                  disabled={blocked || !!problem}
                  onClick={() => void selection.addTo(destination)}
                  className="min-h-11 flex-1 rounded-lg bg-white px-1 font-semibold text-slate-900 disabled:opacity-50"
                >
                  {bid ? "Bid for" : "Add to"}{" "}
                  {destination === "main" ? "starters" : "reserves"}
                </button>
              ),
          )
        ) : !drop && incoming ? (
          <button
            type="button"
            className="min-h-11 flex-1 rounded-lg bg-white px-2 font-semibold text-slate-900 disabled:opacity-50"
            disabled={blocked || !!problem}
            onClick={onRoster}
          >
            Choose replacement
          </button>
        ) : (
          <button
            type="button"
            className="min-h-11 flex-1 rounded-lg bg-white px-2 font-semibold text-slate-900 disabled:opacity-50"
            disabled={!ready}
            onClick={() => void selection.confirm()}
          >
            {actions.pending
              ? "Saving..."
              : bid
                ? "Confirm bid"
                : incoming
                  ? "Confirm drop & add"
                  : "Confirm drop"}
          </button>
        )}
      </div>
    </div>
  );
}

export function WaiverWire({
  fullPage = false,
  activeSchedule,
  selection,
  onPick,
  remaining,
  ...cardProps
}: Pick<
  ComponentProps<typeof LineupPlayerCard>,
  | "nhlTeamByAbbr"
  | "schedule"
  | "seasonId"
  | "categoryLookup"
  | "categoryRanks"
  | "ratingLookup"
> & {
  selection: ReturnType<typeof useWaiverSelection>;
  onPick?: () => void;
  fullPage?: boolean;
  activeSchedule: ReturnType<typeof useRosterSchedule>["days"];
  remaining?: Record<string, number>;
}) {
  const [group, setGroup] = useState<(typeof filters)[number][0]>();
  const [active, setActive] = useState(false);
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");

  return (
    <section aria-label="Waiver wire" className="space-y-2">
      {fullPage && (
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">
            {selection.target === "drop"
              ? "Choose a player to drop"
              : "Available players"}
          </h3>
          <button
            type="button"
            className="min-h-11 underline"
            disabled={selection.blocked}
            onClick={() =>
              selection.choose(selection.target === "drop" ? null : "drop")
            }
          >
            {selection.target === "drop" ? "Back to list" : "Drop a player"}
          </button>
        </div>
      )}
      <div hidden={selection.target === "drop"} className="space-y-2">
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
              maxLength={100}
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
            title="Show players with games remaining this week and their schedules"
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
            schedule={active ? activeSchedule : cardProps.schedule}
            selectedId={selection.incoming?.id}
            disabled={selection.blocked}
            onChoose={(player) => {
              onPick?.();
              selection.choose(player);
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
  selectedId,
  disabled,
  onChoose,
  ...cardProps
}: Pick<
  ComponentProps<typeof LineupPlayerCard>,
  | "nhlTeamByAbbr"
  | "schedule"
  | "seasonId"
  | "categoryLookup"
  | "categoryRanks"
  | "ratingLookup"
> & {
  group?: PlayerPositionGroup;
  remaining?: Record<string, number>;
  search: string;
  selectedId?: string;
  disabled: boolean;
  onChoose: (player: ReturnType<typeof useWaivers>["players"][number]) => void;
}) {
  const { players, status, more } = useWaivers(search, group, remaining);
  return (
    <section aria-label="Waiver results" className="grid grid-cols-1 gap-1.5">
      {players.map((p) => {
        const games = remaining?.[getPlayerNhlAbbreviation(p.team) ?? ""];
        return (
          <div
            key={p.id}
            className={
              selectedId === p.id
                ? "min-w-0 rounded-lg border border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600"
                : "min-w-0 rounded-lg border border-slate-200 bg-white"
            }
          >
            <LineupPlayerCard
              {...cardProps}
              layout="waiver"
              player={{
                id: p.id,
                fullName: p.name,
                nhlApiId: p.nhlApiId,
                nhlPos: p.positions,
                nhlTeam: p.team,
                overallRating: p.overallRating,
                overallRk: p.overallRk,
              }}
              isUnderContract={false}
              showSalaries={false}
              selection={{
                label: (p.windowId ? "Bid on " : "Add ") + p.name,
                pressed: selectedId === p.id,
                disabled,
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
