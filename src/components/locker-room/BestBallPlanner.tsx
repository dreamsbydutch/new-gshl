"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { buildLockerRoomNavigationHref } from "@gshl-utils/features/contextual-navigation";
import { TeamRosterSkeleton } from "@gshl-skeletons";
import type { Player, TeamRosterProps } from "@gshl-types";
import { useBestBallRosterView } from "@gshl-hooks/features/useTeamRosterView";
import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useRosterSchedule } from "@gshl-hooks/features/useRosterSchedule";
import { useBestBall } from "@gshl-hooks/main/useBestBall";
import { useWaiverSelection } from "@gshl-hooks/features/useWaiverSelection";
import { WaiverWire, WaiverConfirmation } from "./WaiverWire";
import { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { CategoryPeriodSelect } from "./CategoryPeriodSelect";
import { LineupPlayerCard } from "./LineupPlayerCard";
import { RatingLegend } from "@gshl-components/team/roster/RatingLegend";
import { contractStyles } from "@gshl-utils/features/contract-outlook";
import { rosterContractOutlook } from "@gshl-utils/features/team-roster";
import {
  arrangeRoster,
  moveLimit,
  planMove,
  reserveLimit,
  waiverLimit,
} from "@gshl-utils/features/best-ball-roster";

function AllowanceSummary({
  left,
  limit,
  label,
}: {
  left: number;
  limit: number;
  label: string;
}) {
  return (
    <span className="whitespace-nowrap text-[11px] font-normal text-slate-500">
      <strong className="font-semibold tabular-nums text-slate-700">
        {left}/{limit}
      </strong>{" "}
      {label}
      <span
        className={
          label === "moves" ? "[@container(max-width:329px)]:sr-only" : ""
        }
      >
        {" "}
        left
      </span>
    </span>
  );
}

export function BestBallPlanner(props: TeamRosterProps & { seasonYear?: number }) {
  const view = useBestBallRosterView(props);
  const day = useLeagueToday(leagueDay);
  const actions = useBestBall(props.currentTeam.id, day);
  const boardKey = [
    props.currentTeam.id,
    actions.data?.revision,
    actions.data?.weekId,
  ].join("-");
  const [openWire, setOpenWire] = useState<string | null>(null);
  const wire = openWire === boardKey;
  const categories = useRosterCategories(
    true,
    props.currentTeam.seasonId,
    wire,
  );
  if (view.isLoading || !actions.data) return <TeamRosterSkeleton />;
  return (
    <RosterBoard
      key={boardKey}
      {...props}
      wire={wire}
      toggleWire={() => setOpenWire(wire ? null : boardKey)}
      view={view}
      categories={categories}
      actions={actions}
    />
  );
}

function RosterBoard(
  props: TeamRosterProps & {
    seasonYear?: number;
    view: ReturnType<typeof useBestBallRosterView>;
    categories: ReturnType<typeof useRosterCategories>;
    wire: boolean;
    toggleWire: () => void;
    actions: ReturnType<typeof useBestBall>;
  },
) {
  const {
    currentRoster: players,
    contractByPlayerId,
    contractedPlayerIds,
    nhlTeamByAbbr,
  } = props.view;
  const { actions, categories, wire, toggleWire } = props;
  const { moves: used, adds, reserved, canEdit, bids } = actions.data!;
  const ids: string[] = actions.data!.main;
  const rosterRef = useRef<HTMLDivElement>(null);
  const waiver = useWaiverSelection(actions, players, contractedPlayerIds);
  const replacing = waiver.needsDrop;
  const schedule = useRosterSchedule(
    actions.data!.weekId,
    categories.visible.schedule || wire,
  );
  const cardDetails = {
    schedule: categories.visible.schedule ? schedule.days : undefined,
    categoryLookup: categories.lookup,
    ratingLookup: categories.ratingLookup,
  };
  const [picked, setPicked] = useState<string[]>([]);
  const remaining = moveLimit - used;
  const { main } = useMemo(
    () => arrangeRoster(players.filter((p) => ids.includes(p.id))),
    [players, ids],
  );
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
    const selected = replacing
      ? waiver.drop?.id === player.id
      : picked.includes(player.id);
    const disabled =
      !canEdit ||
      actions.pending ||
      (!!waiver.target && !replacing) ||
      (!replacing &&
        (blocked ||
          !reserves.length ||
          !ids.length ||
          (!selected && (reserve ? up : down).length >= remaining)));
    return (
      <div
        key={player.id}
        className={`flex min-w-0 flex-col rounded-lg border ${selected ? (reserve && !replacing ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-amber-600 bg-amber-50 ring-1 ring-amber-600") : "border-slate-200 bg-white"}`}
      >
        <LineupPlayerCard
          player={player}
          contract={contractByPlayerId.get(player.id)}
          outlook={rosterContractOutlook(
            props.view.signedContracts.get(player.id),
            props.seasonYear,
          )}
          isUnderContract={contractedPlayerIds.has(player.id)}
          showSalaries={Boolean(props.showSalaries)}
          nhlTeamByAbbr={nhlTeamByAbbr}
          seasonId={props.currentTeam.seasonId}
          {...cardDetails}
          className="flex-1 grid-cols-3 grid-rows-[1fr_auto] px-1 pb-0.5 pt-1 [overflow-wrap:anywhere]"
          selection={{
            label: `${replacing ? "Drop" : reserve ? "Promote" : "Demote"} ${player.fullName}`,
            pressed: selected,
            disabled,
            onToggle: () =>
              replacing
                ? waiver.toggleDrop(player.id)
                : setPicked(
                    selected
                      ? picked.filter((id) => id !== player.id)
                      : [...picked, player.id],
                  ),
          }}
        />
      </div>
    );
  }

  return (
    <section
      aria-label="Best-ball roster planner"
      className="mx-auto max-w-md space-y-3 text-sm"
    >
      <CategoryPeriodSelect {...categories}>
        <AllowanceSummary left={remaining} limit={moveLimit} label="moves" />
      </CategoryPeriodSelect>
      {bids.map((b) => (
        <p key={b.playerId} className="text-xs">
          Pending · {b.name} · {Math.round((b.probability ?? 0) * 100)}%
          {b.deadline && ` · ${new Date(b.deadline).toLocaleString()}`}
        </p>
      ))}
      {schedule.unavailable && (
        <p role="status" className="text-xs text-slate-500">
          {schedule.days.length
            ? "NHL schedule may be out of date."
            : "NHL schedule unavailable."}
        </p>
      )}
      {replacing ? null : blocked ? (
        <p role="alert">More than eight reserves. Swaps are unavailable.</p>
      ) : !reserves.length || !ids.length ? (
        <p>A swap requires players on both sides.</p>
      ) : null}
      <div
        ref={rosterRef}
        className="-mx-1.5 scroll-mt-32 space-y-3 rounded-2xl border bg-gray-50 px-0.5 py-2 sm:mx-0 sm:px-2"
      >
        {(
          [
            ["Forwards", lines],
            ["Defense", main.filter((s) => s.position === "D")],
            ["Goalies", main.filter((s) => s.position === "G")],
          ] as const
        ).map(([title, slots]) => (
          <section key={title}>
            <h3 className="mb-1 px-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 sm:px-0">
              {title}
            </h3>
            <div
              className={`grid gap-x-[3px] gap-y-1 sm:gap-x-1 ${title === "Forwards" ? "grid-cols-3" : "grid-cols-2"}`}
            >
              {slots.map(({ player, position }, i) =>
                card(player, position, i),
              )}
            </div>
          </section>
        ))}
        <div className="space-y-1.5 border-t border-slate-200 px-1 pt-2">
          <ul
            aria-label="Roster legend"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-medium text-slate-600"
          >
            {[
              ...[
                contractStyles.term,
                contractStyles.RFA,
                contractStyles.UFA,
              ].map(({ label, border, shade }) => [
                label,
                border + " " + shade,
              ]),
              ["Open spot", "border-dashed border-slate-400"],
              ...(cardDetails.schedule?.length
                ? [["Today", "border-sky-200 bg-sky-100"]]
                : []),
              ...(picked.length || replacing
                ? [
                    [
                      replacing ? "Add" : "Promote",
                      "border-2 border-emerald-600 bg-emerald-50",
                    ],
                    [
                      replacing ? "Drop" : "Demote",
                      "border-2 border-amber-600 bg-amber-50",
                    ],
                  ]
                : []),
            ].map(([label, color]) => (
              <li key={label} className="inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-[3px] border ${color}`}
                />
                {label}
              </li>
            ))}
          </ul>
          <RatingLegend compact />
        </div>
      </div>
      <section className="-mx-1.5 rounded-2xl border border-slate-300 bg-slate-200/70 px-0.5 py-2 sm:mx-0 sm:px-2">
        <h3 className="mb-2 px-1.5 font-semibold sm:px-0">
          Reserves · {reserves.length}/{reserveLimit}
        </h3>
        <div className="grid grid-cols-2 gap-x-[3px] gap-y-1.5 sm:gap-x-1.5">
          {Array.from(
            { length: Math.max(reserveLimit, reserves.length) },
            (_, i) => card(reserves[i] ?? null, "Reserve", i, true),
          )}
        </div>
      </section>
      {canEdit && (
        <section className="rounded-2xl border bg-slate-50 p-2">
          <button
            type="button"
            aria-expanded={wire}
            disabled={actions.pending}
            className="flex min-h-11 w-full items-center gap-2 px-1 font-semibold"
            onClick={() => {
              setPicked([]);
              waiver.choose(null);
              toggleWire();
            }}
          >
            <span className="mr-auto">Waivers</span>
            {reserved > 0 && (
              <span className="text-xs text-slate-600">{reserved} pending</span>
            )}
            <AllowanceSummary
              left={waiverLimit - adds - reserved}
              limit={waiverLimit}
              label="adds"
            />
            <span aria-hidden="true">{wire ? "▴" : "▾"}</span>
          </button>
          {wire && (
            <>
              <Link
                href={buildLockerRoomNavigationHref("", {
                  view: "waivers",
                  owner: props.currentTeam.ownerId,
                  season: props.currentTeam.seasonId,
                })}
                className="mb-2 flex min-h-11 items-center justify-center rounded-lg bg-slate-900 text-sm font-semibold text-white"
              >
                View all waivers
              </Link>
              <WaiverWire
                {...cardDetails}
                activeSchedule={schedule.days}
                categoryLookup={categories.waiverLookup}
                selection={waiver}
                onPick={() => setPicked([])}
                remaining={schedule.remaining}
                nhlTeamByAbbr={nhlTeamByAbbr}
                seasonId={props.currentTeam.seasonId}
              />
            </>
          )}
        </section>
      )}
      {canEdit && (
        <WaiverConfirmation
          selection={waiver}
          actions={actions}
          onRoster={() => rosterRef.current?.scrollIntoView({ block: "start" })}
        />
      )}
      {picked.length > 0 ? (
        <div className="sticky bottom-[calc(var(--app-primary-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 space-y-2 rounded-xl bg-slate-900 p-3 text-xs text-white shadow-lg lg:bottom-3">
          <div role="status" className="space-y-1">
            <p className="text-sm font-semibold tabular-nums">
              Moves left {remaining}
              {(next !== null || up.length !== down.length) && (
                <> → {remaining - Math.max(up.length, down.length)}</>
              )}
              {up.length !== down.length && (
                <span className="text-xs font-normal text-slate-300">
                  {" "}
                  if paired
                </span>
              )}
              {next && (
                <span className="text-xs font-normal text-slate-300">
                  {" "}
                  · Binding exchange
                </span>
              )}
            </p>
            <p>
              <strong className="text-amber-200">↓ Down ({down.length})</strong>{" "}
              {down.map((p) => p.fullName).join(", ")}
            </p>
            <p>
              <strong className="text-emerald-200">↑ Up ({up.length})</strong>{" "}
              {up.map((p) => p.fullName).join(", ")}
            </p>
            {!next && (
              <p>
                {up.length !== down.length
                  ? `Select ${Math.abs(up.length - down.length)} more from ${up.length > down.length ? "the lineup" : "reserves"}.`
                  : "These players don’t fit the lineup positions. Adjust your selection."}
              </p>
            )}
          </div>
          {actions.error && <p role="alert">{actions.error}</p>}
          <div className="flex gap-3">
            <button
              type="button"
              className="min-h-11 px-2"
              disabled={actions.pending}
              onClick={() => {
                setPicked([]);
                actions.clearError();
              }}
            >
              Clear
            </button>
            <button
              type="button"
              className="min-h-11 flex-1 rounded-lg bg-white px-2 font-semibold text-slate-900 disabled:opacity-50"
              disabled={!next || actions.pending || !canEdit}
              onClick={() => {
                if (!next) return;
                void actions.exchange(
                  up.map((p) => p.id),
                  down.map((p) => p.id),
                );
              }}
            >
              {next
                ? `Confirm ${up.length}-for-${up.length} · ${up.length} move${up.length === 1 ? "" : "s"}`
                : "Confirm exchange"}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
