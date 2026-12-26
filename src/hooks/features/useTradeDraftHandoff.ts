"use client";

import { useSyncExternalStore } from "react";
import type {
  TradeAsset,
  TradeDraftHandoff,
  TradeProposalItem,
} from "@gshl-lib/types/trades";

let currentHandoff: TradeDraftHandoff | null = null;
let nextNonce = 1;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTradeDraftHandoff(): TradeDraftHandoff | null {
  return currentHandoff;
}

export function setTradeTargetHandoff(asset: TradeAsset | null) {
  currentHandoff = asset
    ? { kind: "target", asset, nonce: nextNonce++ }
    : null;
  notify();
}

export function setTradeCounterHandoff(proposal: TradeProposalItem) {
  currentHandoff = { kind: "counter", proposal, nonce: nextNonce++ };
  notify();
}

export function clearTradeDraftHandoff(nonce?: number) {
  if (nonce !== undefined && currentHandoff?.nonce !== nonce) return;
  if (currentHandoff === null) return;
  currentHandoff = null;
  notify();
}

export function useTradeDraftHandoff(): TradeDraftHandoff | null {
  return useSyncExternalStore(
    subscribe,
    getTradeDraftHandoff,
    () => null,
  );
}
