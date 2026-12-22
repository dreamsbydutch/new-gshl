"use client";

import { useState } from "react";
import Image from "next/image";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Inbox,
  Send,
  X,
} from "lucide-react";
import type { TradeProposalItem } from "@gshl-lib/types/trades";
import { Button } from "@gshl-ui";
import { cn } from "@gshl-utils";

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.max(1, Math.round(diffMs / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function TradeProposalsTray({
  incoming,
  outgoing,
  recent,
  busyProposalId,
  onAccept,
  onDecline,
  onCancel,
  onCounter,
}: {
  incoming: readonly TradeProposalItem[];
  outgoing: readonly TradeProposalItem[];
  recent: readonly TradeProposalItem[];
  busyProposalId: string | null;
  onAccept: (proposal: TradeProposalItem) => Promise<void>;
  onDecline: (proposal: TradeProposalItem) => Promise<void>;
  onCancel: (proposal: TradeProposalItem) => Promise<void>;
  onCounter: (proposal: TradeProposalItem) => void;
}) {
  const [confirmAcceptId, setConfirmAcceptId] = useState<string | null>(null);
  const [showRecent, setShowRecent] = useState(false);

  if (!incoming.length && !outgoing.length && !recent.length) {
    return null;
  }

  return (
    <div className="space-y-3">
      {/* Incoming Trade Offers */}
      {incoming.length > 0 && (
        <section
          aria-label="Incoming trade offers"
          className="rounded-xl border border-emerald-300 bg-emerald-50/40 p-3.5 shadow-xs"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox size={16} className="text-emerald-700" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-900">
                Incoming trade {incoming.length === 1 ? "offer" : "offers"}
              </h3>
              <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                {incoming.length}
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              Accepting processes immediately
            </span>
          </div>

          <div className="space-y-2.5">
            {incoming.map((proposal) => {
              const isBusy = busyProposalId === proposal.id;
              const isConfirming = confirmAcceptId === proposal.id;

              return (
                <div
                  key={proposal.id}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {proposal.proposerTeamLogoUrl && (
                        <Image
                          src={proposal.proposerTeamLogoUrl}
                          alt=""
                          width={20}
                          height={20}
                          className="size-5 shrink-0 object-contain"
                        />
                      )}
                      <span className="text-sm font-semibold text-slate-900">
                        {proposal.proposerTeamName}
                      </span>
                      <span className="text-xs text-slate-400">
                        · {formatRelativeTime(proposal.createdAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isConfirming ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              void onAccept(proposal).finally(() =>
                                setConfirmAcceptId(null),
                              );
                            }}
                            className="gap-1 bg-emerald-700 text-white hover:bg-emerald-800"
                          >
                            <Check size={13} aria-hidden="true" />
                            {isBusy ? "Processing…" : "Confirm accept"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => setConfirmAcceptId(null)}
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
                            className="gap-1 bg-emerald-700 text-white hover:bg-emerald-800"
                          >
                            <Check size={13} aria-hidden="true" />
                            Accept
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => onCounter(proposal)}
                            className="gap-1"
                          >
                            <ArrowLeftRight size={13} aria-hidden="true" />
                            Counter
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void onDecline(proposal)}
                            className="gap-1 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                          >
                            <X size={13} aria-hidden="true" />
                            Decline
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-md border border-emerald-200/70 bg-emerald-50/40 px-2.5 py-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                        You receive ({proposal.proposerTeamName})
                      </div>
                      <ul className="mt-1 space-y-0.5 text-xs font-medium text-slate-900">
                        {proposal.proposerAssetsSummary.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        You send ({proposal.recipientTeamName})
                      </div>
                      <ul className="mt-1 space-y-0.5 text-xs font-medium text-slate-900">
                        {proposal.recipientAssetsSummary.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {proposal.note && (
                    <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 text-xs italic text-slate-600">
                      &ldquo;{proposal.note}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Outgoing Pending Offers */}
      {outgoing.length > 0 && (
        <section
          aria-label="Outgoing trade offers"
          className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
        >
          <div className="mb-2 flex items-center gap-2">
            <Send size={15} className="text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Sent offers awaiting response ({outgoing.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200">
            {outgoing.map((proposal) => {
              const isBusy = busyProposalId === proposal.id;
              return (
                <div
                  key={proposal.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-semibold text-slate-900">
                        To {proposal.recipientTeamName}
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.25 text-[10px] font-semibold text-amber-800">
                        <Clock size={10} aria-hidden="true" />
                        Pending
                      </span>
                      <span className="text-slate-400">
                        · {formatRelativeTime(proposal.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">
                        You send:
                      </span>{" "}
                      {proposal.proposerAssetsSummary.join(", ")} ·{" "}
                      <span className="font-medium text-slate-800">
                        You get:
                      </span>{" "}
                      {proposal.recipientAssetsSummary.join(", ")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => void onCancel(proposal)}
                    className="shrink-0 text-xs"
                  >
                    {isBusy ? "Cancelling…" : "Cancel offer"}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Resolved Activity */}
      {recent.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
          <button
            type="button"
            aria-expanded={showRecent}
            onClick={() => setShowRecent((open) => !open)}
            className="flex w-full items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <span className="inline-flex items-center gap-1.5">
              {showRecent ? (
                <ChevronDown size={14} aria-hidden="true" />
              ) : (
                <ChevronRight size={14} aria-hidden="true" />
              )}
              Recent trade responses ({recent.length})
            </span>
          </button>
          {showRecent && (
            <ul className="mt-2 divide-y divide-slate-200 border-t border-slate-200 pt-1 text-xs">
              {recent.map((proposal) => (
                <li
                  key={proposal.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                >
                  <div className="min-w-0 flex-1 text-slate-700">
                    <span className="font-semibold text-slate-900">
                      {proposal.proposerTeamName}
                    </span>{" "}
                    ({proposal.proposerAssetsSummary.join(", ")}) ↔{" "}
                    <span className="font-semibold text-slate-900">
                      {proposal.recipientTeamName}
                    </span>{" "}
                    ({proposal.recipientAssetsSummary.join(", ")})
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      proposal.status === "accepted"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-700",
                    )}
                  >
                    {proposal.status === "accepted"
                      ? "Accepted & processed"
                      : "Declined"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
