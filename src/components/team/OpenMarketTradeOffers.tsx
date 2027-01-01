"use client";

import { marketPolicy } from "@gshl-lib/config/market";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronRight } from "lucide-react";
import {
  useAuthSession,
  useNHLTeams,
  useToast,
  useTradeProposals,
} from "@gshl-hooks";
import { isActiveTeamManager } from "@gshl-utils/domain/auth";
import type { TradeProposalItem } from "@gshl-types";
import { TradeProposalsTray } from "./TradeProposalsTray";
import type { OpenMarketTradeOffersProps } from "@gshl-lib/types/team-props";

export function OpenMarketTradeOffers({
  variant = "full",
  onCounter,
}: OpenMarketTradeOffersProps) {
  const { session } = useAuthSession();
  const enabled =
    !marketPolicy.usesYahoo() && isActiveTeamManager(session?.user);
  const proposalsQuery = useTradeProposals(enabled);
  const incoming = proposalsQuery.data?.incoming ?? [];
  const outgoing = proposalsQuery.data?.outgoing ?? [];
  const recent = proposalsQuery.data?.recent ?? [];

  const { data: nhlTeams = [] } = useNHLTeams({
    enabled: incoming.length + outgoing.length + recent.length > 0,
  });
  const { toast } = useToast();
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);

  if (!enabled) return null;

  async function handleAccept(proposal: TradeProposalItem) {
    if (busyProposalId) return;
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.accept.mutateAsync({ proposalId: proposal.id });
      toast({
        title: "Trade accepted & processed",
        description: `Rosters, contracts, and draft picks with ${proposal.proposerTeamName} have been updated.`,
      });
    } catch (error) {
      toast({
        title: "Could not complete trade",
        description:
          error instanceof Error ? error.message : "Trade validation failed.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  async function handleDecline(proposal: TradeProposalItem) {
    if (busyProposalId) return;
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.decline.mutateAsync({ proposalId: proposal.id });
      toast({
        title: "Trade offer declined",
        description: `${proposal.proposerTeamName} has been notified.`,
      });
    } catch (error) {
      toast({
        title: "Could not decline offer",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  async function handleCancel(proposal: TradeProposalItem) {
    if (busyProposalId) return;
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.cancel.mutateAsync({ proposalId: proposal.id });
      toast({ title: "Trade offer cancelled" });
    } catch (error) {
      toast({
        title: "Could not cancel offer",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  const compact = variant === "compact";
  const tray = (
    <TradeProposalsTray
      compact={compact}
      incoming={incoming}
      outgoing={outgoing}
      recent={compact ? [] : recent}
      nhlTeams={nhlTeams}
      busyProposalId={busyProposalId}
      onAccept={handleAccept}
      onDecline={handleDecline}
      onCancel={handleCancel}
      onCounter={onCounter}
    />
  );
  if (!compact) return <div className="mb-3">{tray}</div>;
  if (!incoming.length && !outgoing.length) return null;

  return (
    <div
      aria-label="Active trade offers"
      className="mb-3 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <ArrowLeftRight
            size={14}
            className="text-emerald-700"
            aria-hidden="true"
          />
          <span>Active trade offers</span>
          {incoming.length > 0 && (
            <span className="py-0.25 rounded-full bg-emerald-700 px-1.5 text-[10px] font-semibold text-white">
              {incoming.length} incoming
            </span>
          )}
        </div>
        <Link
          href="/lockerroom?view=makeTrade"
          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-800 hover:underline"
        >
          Trade center
          <ChevronRight size={13} aria-hidden="true" />
        </Link>
      </div>

      {tray}
    </div>
  );
}
