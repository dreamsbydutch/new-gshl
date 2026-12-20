"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { buildLockerRoomNavigationHref } from "@gshl-utils/features/contextual-navigation";
import { TeamRosterSkeleton } from "@gshl-skeletons";
import type { Player, TeamRosterProps } from "@gshl-types";
import { useTeamRosterView } from "@gshl-hooks";
import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import { useRosterSchedule } from "@gshl-hooks/features/useRosterSchedule";
import { useBestBall } from "@gshl-hooks/main/useBestBall";
import { WaiverWire } from "./WaiverWire";
import { useRosterCategories } from "@gshl-hooks/features/useRosterCategories";
import { CategoryPeriodSelect } from "./CategoryPeriodSelect";
import { RosterPlayerCard } from "@gshl-components/team/roster/RosterPlayerCard";
import {
  appearanceLimits,
  arrangeRoster,
  moveLimit,
  planMove,
  reserveLimit,
  waiverLimit,
} from "@gshl-utils/features/best-ball-roster";

const cardOptions = { stats: "Stats", schedule: "Schedule" } as const;
const preferenceKey = "gshl.roster.cardDetails";

function useCardDetails() {
  const [visible, setVisible] = useState({ stats: true, schedule: true });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (!saved) return;
      const value: unknown = JSON.parse(saved);
      if (
        value &&
        typeof value === "object" &&
        "stats" in value &&
        "schedule" in value &&
        typeof value.stats === "boolean" &&
        typeof value.schedule === "boolean"
      ) {
        setVisible({ stats: value.stats, schedule: value.schedule });
      }
    } catch {
      // Keep the defaults if browser storage is unavailable.
    }
  }, []);
  function toggle(key: keyof typeof cardOptions) {
    const next = { ...visible, [key]: !visible[key] };
    setVisible(next);
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next));
    } catch {
      // The controls still work for this visit.
    }
  }
  return { visible, toggle };
}

export function BestBallPlanner(props: TeamRosterProps) {
  const view = useTeamRosterView(props);
  const day = useLeagueToday();
  const actions = useBestBall(props.currentTeam.id, day);
  const details = useCardDetails();
  const categories = useRosterCategories(details.visible.stats);
  if (view.isLoading || !actions.data) return <TeamRosterSkeleton />;
  return (
    <RosterBoard
      key={actions.data.revision + "-" + actions.data.weekId}
      {...props}
      view={view}
      details={details}
      categories={categories}
      actions={actions}
    />
  );
}

function RosterBoard(
  props: TeamRosterProps & {
    view: ReturnType<typeof useTeamRosterView>;
    details: ReturnType<typeof useCardDetails>;
    categories: ReturnType<typeof useRosterCategories>;
    actions: ReturnType<typeof useBestBall>;
  },
) {
  const {
    currentRoster: players,
    contractByPlayerId,
    contractedPlayerIds,
    nhlTeamByAbbr,
  } = props.view;
  const { actions, details } = props;
  const { moves: used, adds, reserved, weekNum, canEdit, bids } = actions.data!;
  const ids: string[] = actions.data!.main;
  const [wire, setWire] = useState(false);
  const schedule = useRosterSchedule(
    actions.data!.weekId,
    details.visible.schedule || wire,
  );
  const cardDetails = {
    schedule: details.visible.schedule ? schedule.days : undefined,
    categoryLookup: details.visible.stats ? props.categories.lookup : undefined,
  };
  const [picked, setPicked] = useState<string[]>([]);
  const [days, setDays] = useState(7);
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
    const selected = picked.includes(player.id);
    const disabled =
      !canEdit ||
      actions.pending ||
      wire ||
      blocked ||
      !reserves.length ||
      !ids.length ||
      (!selected && (reserve ? up : down).length >= remaining);
    return (
      <div
        key={player.id}
        className={`flex min-w-0 flex-col rounded-lg border ${selected ? (reserve ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-amber-600 bg-amber-50 ring-1 ring-amber-600") : "border-slate-200 bg-white"}`}
      >
        <RosterPlayerCard
          player={player}
          contract={contractByPlayerId.get(player.id)}
          isUnderContract={contractedPlayerIds.has(player.id)}
          showSalaries={Boolean(props.showSalaries)}
          nhlTeamByAbbr={nhlTeamByAbbr}
          seasonId={props.currentTeam.seasonId}
          {...cardDetails}
          className="flex-1 grid-cols-3 grid-rows-[1fr_auto] px-1 pb-0.5 pt-1 [overflow-wrap:anywhere]"
          selection={{
            label: `${reserve ? "Promote" : "Demote"} ${player.fullName}`,
            pressed: selected,
            disabled,
            onToggle: () =>
              setPicked(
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
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">
          Roster · {players.length}/23
        </h2>
        <span>{weekNum != null ? `Week ${weekNum}` : "No active matchup"}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          {remaining}/{moveLimit} moves left
        </span>
        <span>
          {waiverLimit - adds - reserved}/{waiverLimit} adds left
          {reserved > 0 && ` (${reserved} pending)`}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div
          role="group"
          aria-label="Player card details"
          className="flex gap-1.5"
        >
          {(["stats", "schedule"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={details.visible[key]}
              onClick={() => details.toggle(key)}
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-600 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
            >
              {cardOptions[key]}
            </button>
          ))}
        </div>
        {details.visible.stats && (
          <CategoryPeriodSelect {...props.categories} />
        )}
      </div>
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
      {blocked ? (
        <p role="alert">More than eight reserves. Swaps are unavailable.</p>
      ) : !remaining ? (
        <p>All four moves are used.</p>
      ) : !reserves.length || !ids.length ? (
        <p>A swap requires players on both sides.</p>
      ) : null}
      <div className="-mx-1.5 space-y-3 rounded-2xl border bg-gray-50 px-0.5 py-2 sm:mx-0 sm:px-2">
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
      </div>
      <section className="-mx-1.5 rounded-2xl border border-amber-200 bg-brown-50 px-0.5 py-2 sm:mx-0 sm:px-2">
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
            className="flex min-h-11 w-full items-center justify-between px-1 font-semibold"
            onClick={() => {
              setPicked([]);
              actions.clearError();
              setWire(!wire);
            }}
          >
            Waivers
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
                actions={actions}
                players={players}
                main={ids}
                remaining={schedule.remaining}
                nhlTeamByAbbr={nhlTeamByAbbr}
                seasonId={props.currentTeam.seasonId}
              />
            </>
          )}
        </section>
      )}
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
              <p>
                Binding exchange · {remaining - up.length} moves left afterward.
              </p>
            ) : (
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
