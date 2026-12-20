"use client";

import { useState } from "react";
import type { Player } from "@gshl-types";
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
  const [opening, setOpening] = useState<"main" | "reserve" | null>(null);
  const data = actions.data;
  const main: readonly string[] = data?.main ?? [];
  const drop = players.find((p) => p.id === dropId);
  const tier = drop ? (main.includes(drop.id) ? "main" : "reserve") : opening;
  const incoming = target === "drop" ? null : target;
  const buyout = !!drop && contractedIds.has(drop.id);
  const openMain =
    !!incoming && waiverFitsLineup(players, main, incoming.positions);
  const openReserve = !!incoming && players.length - main.length < reserveLimit;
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
    if (dropId && !drop) return "Choose a player still on your roster.";
    if (drop && data.bids.some((b) => b.dropId === drop.id))
      return "This player is committed to a pending bid.";
    if (
      tier === "main" &&
      incoming &&
      !waiverFitsLineup(players, main, incoming.positions, dropId)
    )
      return "That change won’t fit the lineup. Choose another player.";
    return "";
  })();
  const ready =
    !blocked && !problem && !!target && (target === "drop" ? !!drop : !!tier);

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
    setOpening(null);
  }
  function toggleDrop(id: string) {
    if (blocked || !target) return;
    actions.clearError();
    setOpening(null);
    setDropId(dropId === id ? "" : id);
  }
  function toggleOpening(next: "main" | "reserve") {
    if (blocked || !incoming) return;
    actions.clearError();
    setDropId("");
    setOpening(opening === next ? null : next);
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
    opening,
    openMain,
    openReserve,
    blocked,
    ready,
    buyout,
    problem,
    choose,
    toggleDrop,
    toggleOpening,
    confirm,
  };
}
