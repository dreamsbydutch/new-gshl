"use client";

import { useState } from "react";
import type { LineupTier, Player } from "@gshl-types";
import type { useBestBall, useWaivers } from "../main/useBestBall";
import {
  reserveLimit,
  waiverFitsLineup,
  waiverLimit,
} from "@gshl-utils/features/best-ball-roster";

export function useWaiverSelection(
  actions: ReturnType<typeof useBestBall>,
  players: readonly Player[],
  contractedIds: ReadonlySet<string>,
) {
  const [target, setTarget] = useState<
    ReturnType<typeof useWaivers>["players"][number] | "drop" | null
  >(null);
  const [dropId, setDropId] = useState("");
  const data = actions.data;
  const main: readonly string[] = data?.main ?? [];
  const incoming = target === "drop" ? null : target;
  const bids = data?.bids ?? [];
  const reservedSpots = bids.filter(
    (b) => b.tier === "reserve" && !b.dropId,
  ).length;
  const reserveCount = players.length - main.length + reservedSpots;
  const openMain =
    !!incoming &&
    reserveCount <= reserveLimit &&
    waiverFitsLineup(players, main, incoming.positions, undefined, bids);
  const openReserve = !!incoming && reserveCount < reserveLimit;
  const needsDrop = !!target && !openMain && !openReserve;
  const drop = needsDrop ? players.find((p) => p.id === dropId) : undefined;
  const tier = drop ? (main.includes(drop.id) ? "main" : "reserve") : null;
  const buyout = !!drop && contractedIds.has(drop.id);
  const blocked = !data?.canEdit || actions.pending;
  const problem = (() => {
    if (!data || !target) return "";
    if (incoming && data.bids.some((b) => b.playerId === incoming.id))
      return "You already bid for this player.";
    if (
      incoming &&
      !incoming.windowId &&
      data.adds + data.reserved >= waiverLimit
    )
      return "Both adds for this matchup are used or reserved.";
    if (needsDrop && dropId && !drop)
      return "Choose a player still on your roster.";
    if (drop && data.bids.some((b) => b.dropId === drop.id))
      return "This player is committed to a pending bid.";
    if (
      tier === "main" &&
      incoming &&
      !waiverFitsLineup(players, main, incoming.positions, dropId, bids)
    )
      return `${incoming.name} can’t replace ${drop?.fullName} in the starting lineup. Choose another player.`;
    return "";
  })();
  const ready = !blocked && !problem && !!drop;

  function choose(next: typeof target) {
    if (actions.pending) return;
    actions.clearError();
    setTarget(
      next &&
        target &&
        next !== "drop" &&
        target !== "drop" &&
        next.id === target.id
        ? null
        : next,
    );
    setDropId("");
  }
  function toggleDrop(id: string) {
    if (blocked || !needsDrop) return;
    actions.clearError();
    setDropId(dropId === id ? "" : id);
  }
  async function addTo(destination: LineupTier) {
    if (
      blocked ||
      problem ||
      !incoming ||
      !(destination === "main" ? openMain : openReserve)
    )
      return;
    if (await actions.claim(incoming.id, incoming.windowId, destination, ""))
      choose(null);
  }
  async function confirm() {
    if (!ready || !tier) return;
    const saved = incoming
      ? await actions.claim(incoming.id, incoming.windowId, tier, dropId)
      : await actions.drop(dropId);
    if (saved) choose(null);
  }
  return {
    target,
    incoming,
    drop,
    tier,
    needsDrop,
    openMain,
    openReserve,
    blocked,
    ready,
    buyout,
    problem,
    choose,
    toggleDrop,
    addTo,
    confirm,
  };
}
