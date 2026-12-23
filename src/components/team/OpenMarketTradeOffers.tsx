"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Clock,
  Inbox,
  Send,
  X,
} from "lucide-react";
import {
  useAuthSession,
  useNHLTeams,
  useToast,
  useTradeProposals,
} from "@gshl-hooks";
import { setTradeCounterHandoff } from "@gshl-hooks/features/useTradeDraftHandoff";
import { canManageOwnTeam } from "@gshl-utils/domain/auth";
import type { TradeProposalItem } from "@gshl-lib/types/trades";
import { Button } from "@gshl-ui";
import {
  TradeProposalAssetList,
  TradeProposalsTray,
  TradeScopeStrip,
} from "./TradeProposalsTray";

export function OpenMarketTradeOffers({
  variant = "full",
  onCounter,
}: {
  variant?: "full" | "compact";
  onCounter?: (proposal: TradeProposalItem) => void;
}) {
  const { session } = useAuthSession();
  const enabled =
    session?.user.status === "active" &&
    Boolean(session.user.ownerId) &&
    canManageOwnTeam(session.user.role);
  const proposalsQuery = useTradeProposals(enabled);
  const incoming = proposalsQuery.data?.incoming ?? [];
  const outgoing = proposalsQuery.data?.outgoing ?? [];
  const recent = proposalsQuery.data?.recent ?? [];

  const { data: nhlTeams = [] } = useNHLTeams({
    enabled: incoming.length + outgoing.length + recent.length > 0,
  });
  const { toast } = useToast();
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [confirmAcceptId, setConfirmAcceptId] = useState<string | null>(null);

  if (!enabled) return null;

  async function handleAccept(proposal: TradeProposalItem) {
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
      setConfirmAcceptId(null);
    }
  }

  async function handleDecline(proposal: TradeProposalItem) {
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

  if (variant === "full") {
    return (
      <div className="mb-3">
        <TradeProposalsTray
          incoming={incoming}
          outgoing={outgoing}
          recent={recent}
          nhlTeams={nhlTeams}
          busyProposalId={busyProposalId}
          onAccept={handleAccept}
          onDecline={handleDecline}
          onCancel={handleCancel}
          onCounter={(proposal) => onCounter?.(proposal)}
        />
      </div>
    );
  }

  // Compact variant for Home page transaction/activity area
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

      <ul className="space-y-2.5">
        {incoming.map((proposal) => {
          const isBusy = busyProposalId === proposal.id;
          const isConfirming = confirmAcceptId === proposal.id;
          return (
            <li
              key={proposal.id}
              className="space-y-2 rounded-lg border border-emerald-200/80 bg-white p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Inbox
                    size={13}
                    className="shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  {proposal.proposerTeamLogoUrl && (
                    <Image
                      src={proposal.proposerTeamLogoUrl}
                      alt=""
                      width={16}
                      height={16}
                      className="size-4 shrink-0 object-contain"
                    />
                  )}
                  <span className="truncate font-semibold text-slate-900">
                    Offer from {proposal.proposerTeamName}
                  </span>
                </div>
              </div>

              <TradeScopeStrip
                compact
                receiveAssets={proposal.proposerAssets}
                sendAssets={proposal.recipientAssets}
                receiveSalary={proposal.proposerSalaryTotal}
                sendSalary={proposal.recipientSalaryTotal}
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <TradeProposalAssetList
                  compact
                  heading="You receive"
                  teamLogoUrl={proposal.proposerTeamLogoUrl}
                  salaryTotal={proposal.proposerSalaryTotal}
                  assets={proposal.proposerAssets}
                  nhlTeams={nhlTeams}
                  tone="receive"
                />
                <TradeProposalAssetList
                  compact
                  heading="You send"
                  teamLogoUrl={proposal.recipientTeamLogoUrl}
                  salaryTotal={proposal.recipientSalaryTotal}
                  assets={proposal.recipientAssets}
                  nhlTeams={nhlTeams}
                  tone="send"
                />
              </div>

              {proposal.note && (
                <p className="rounded bg-slate-50 px-2 py-1 text-[11px] italic text-slate-600">
                  &ldquo;{proposal.note}&rdquo;
                </p>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {isConfirming ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleAccept(proposal)}
                      className="h-7 gap-1 bg-emerald-700 px-2 text-[11px] text-white hover:bg-emerald-800"
                    >
                      <Check size={12} aria-hidden="true" />
                      {isBusy ? "Processing…" : "Confirm accept"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => setConfirmAcceptId(null)}
                      className="h-7 px-2 text-[11px]"
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setConfirmAcceptId(proposal.id)}
                      className="h-7 gap-1 bg-emerald-700 px-2 text-[11px] text-white hover:bg-emerald-800"
                    >
                      <Check size={12} aria-hidden="true" />
                      Accept
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void handleDecline(proposal)}
                      className="h-7 gap-1 px-2 text-[11px] text-rose-700 hover:bg-rose-50"
                    >
                      <X size={12} aria-hidden="true" />
                      Decline
                    </Button>
                    <Link
                      href="/lockerroom?view=makeTrade"
                      onClick={() => setTradeCounterHandoff(proposal)}
                      className="ml-auto text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                    >
                      Review / counter
                    </Link>
                  </>
                )}
              </div>
            </li>
          );
        })}

        {outgoing.map((proposal) => {
          const isBusy = busyProposalId === proposal.id;
          return (
            <li
              key={proposal.id}
              className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Send
                    size={12}
                    className="shrink-0 text-slate-500"
                    aria-hidden="true"
                  />
                  {proposal.recipientTeamLogoUrl && (
                    <Image
                      src={proposal.recipientTeamLogoUrl}
                      alt=""
                      width={16}
                      height={16}
                      className="size-4 shrink-0 object-contain"
                    />
                  )}
                  <span className="truncate font-semibold text-slate-900">
                    Sent to {proposal.recipientTeamName}
                  </span>
                  <span className="py-0.25 inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">
                    <Clock size={9} aria-hidden="true" />
                    Pending
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleCancel(proposal)}
                  className="shrink-0 text-[11px] font-medium text-slate-500 hover:text-rose-700 hover:underline disabled:opacity-50"
                >
                  {isBusy ? "…" : "Cancel"}
                </button>
              </div>

              <TradeScopeStrip
                compact
                receiveAssets={proposal.recipientAssets}
                sendAssets={proposal.proposerAssets}
                receiveSalary={proposal.recipientSalaryTotal}
                sendSalary={proposal.proposerSalaryTotal}
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <TradeProposalAssetList
                  compact
                  heading="You send"
                  teamLogoUrl={proposal.proposerTeamLogoUrl}
                  salaryTotal={proposal.proposerSalaryTotal}
                  assets={proposal.proposerAssets}
                  nhlTeams={nhlTeams}
                  tone="send"
                />
                <TradeProposalAssetList
                  compact
                  heading="You receive"
                  teamLogoUrl={proposal.recipientTeamLogoUrl}
                  salaryTotal={proposal.recipientSalaryTotal}
                  assets={proposal.recipientAssets}
                  nhlTeams={nhlTeams}
                  tone="receive"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
