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
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { PlayerTradeBlockBadge } from "@gshl-components/player/PlayerTradeBlockBadge";
import type {
  TradeProposalAssetDetail,
  TradeProposalItem,
} from "@gshl-lib/types/trades";
import type { NHLTeam } from "@gshl-types";
import { Button } from "@gshl-ui";
import {
  cn,
  findNhlTeamByAbbreviation,
  formatNumber,
} from "@gshl-utils";
import { contractOutlook } from "@gshl-utils/features/contract-outlook";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import { formatContractTermLabel } from "@gshl-utils/features/trade-block";

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.max(1, Math.round(diffMs / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}$${m >= 10 ? m.toFixed(1) : m.toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function summarizeTradeScope(
  receiveAssets: readonly TradeProposalAssetDetail[],
  sendAssets: readonly TradeProposalAssetDetail[],
  receiveSalary: number,
  sendSalary: number,
) {
  const countLabel = (assets: readonly TradeProposalAssetDetail[]) => {
    const players = assets.filter((a) => a.kind === "player").length;
    const picks = assets.filter((a) => a.kind === "pick").length;
    const parts: string[] = [];
    if (players) parts.push(`${players} ${players === 1 ? "player" : "players"}`);
    if (picks) parts.push(`${picks} ${picks === 1 ? "pick" : "picks"}`);
    return parts.join(" + ") || "0 assets";
  };

  const avgTalent = (assets: readonly TradeProposalAssetDetail[]) => {
    const ratings = assets
      .filter((a) => a.kind === "player" && a.overallRating != null)
      .map((a) => (a.kind === "player" ? (a.overallRating ?? 0) : 0));
    if (!ratings.length) return null;
    return ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
  };

  const receiveAvg = avgTalent(receiveAssets);
  const sendAvg = avgTalent(sendAssets);
  const netCapDelta = sendSalary - receiveSalary; // positive = viewer frees cap space

  return {
    structureLabel: `${countLabel(receiveAssets)} for ${countLabel(sendAssets)}`,
    receiveAvg,
    sendAvg,
    netCapDelta,
  };
}

export function TradeProposalAssetList({
  heading,
  teamLogoUrl,
  salaryTotal,
  assets,
  nhlTeams,
  tone,
  compact = false,
}: {
  heading: string;
  teamLogoUrl?: string | null;
  salaryTotal: number;
  assets: readonly TradeProposalAssetDetail[];
  nhlTeams: NHLTeam[];
  tone: "receive" | "send";
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border",
        tone === "receive"
          ? "border-emerald-200/80 bg-emerald-50/30"
          : "border-slate-200 bg-slate-50/60",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {teamLogoUrl && (
            <Image
              src={teamLogoUrl}
              alt=""
              width={16}
              height={16}
              className="size-4 shrink-0 object-contain"
            />
          )}
          <span
            className={cn(
              "truncate text-[10px] font-semibold uppercase tracking-wide",
              tone === "receive" ? "text-emerald-800" : "text-slate-600",
            )}
          >
            {heading}
          </span>
        </div>
        {salaryTotal > 0 && (
          <span className="shrink-0 text-[10px] font-semibold tabular-nums text-slate-600">
            {formatCompactMoney(salaryTotal)}
          </span>
        )}
      </div>

      <ul className="divide-y divide-slate-200/70 bg-white">
        {assets.map((asset) => {
          if (asset.kind === "player") {
            const nhlTeam = findNhlTeamByAbbreviation(nhlTeams, asset.nhlTeam);
            const tier = playerRatingTier(asset.overallRank, "overall");
            const outlook = asset.isUnderContract
              ? contractOutlook(asset.yearsRemaining, asset.expiryStatus)
              : undefined;

            return (
              <li
                key={asset.id}
                className={cn(
                  "flex items-center justify-between gap-2",
                  compact ? "px-2 py-1.5" : "px-2.5 py-2",
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  {nhlTeam && (
                    <NHLLogo
                      team={nhlTeam}
                      size={compact ? 16 : 18}
                      className="mx-0 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        "flex min-w-0 items-center gap-1 font-semibold leading-snug text-slate-900",
                        compact ? "text-xs" : "text-[13px]",
                      )}
                    >
                      <PlayerProfileTrigger
                        playerId={asset.id}
                        name={asset.fullName}
                      />
                      <PlayerTradeBlockBadge playerId={asset.id} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-600">
                      <span className="font-medium">
                        {asset.nhlPos.join("/") || asset.posGroup}
                      </span>
                      {asset.isUnderContract && (
                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-1 py-0.25 font-semibold tabular-nums",
                            outlook
                              ? `${outlook.shade} ${outlook.border} ${outlook.text}`
                              : "border-emerald-200 bg-emerald-50 text-emerald-800",
                          )}
                        >
                          {asset.capHit != null && asset.capHit > 0
                            ? formatCompactMoney(asset.capHit)
                            : "Signed"}
                          {!compact &&
                            ` · ${formatContractTermLabel(asset.yearsRemaining, asset.expiryStatus)}`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {asset.overallRating != null && (
                  <div className="flex shrink-0 flex-col items-end tabular-nums">
                    <span
                      title="Overall talent rating"
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold",
                        compact ? "text-[10px]" : "text-[11px]",
                        tier?.class ?? "bg-slate-100 text-slate-800",
                      )}
                    >
                      {formatNumber(asset.overallRating, 1)}
                    </span>
                    {!compact && asset.overallRank != null && (
                      <span className="text-[9px] text-slate-500">
                        #{asset.overallRank}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          }

          return (
            <li
              key={asset.id}
              className={cn(
                "flex items-center gap-2",
                compact ? "px-2 py-1.5" : "px-2.5 py-2",
              )}
            >
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                Rd {asset.round || "–"}
              </span>
              <span
                className={cn(
                  "truncate font-semibold text-slate-900",
                  compact ? "text-xs" : "text-[13px]",
                )}
              >
                {asset.label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function TradeScopeStrip({
  receiveAssets,
  sendAssets,
  receiveSalary,
  sendSalary,
  compact = false,
}: {
  receiveAssets: readonly TradeProposalAssetDetail[];
  sendAssets: readonly TradeProposalAssetDetail[];
  receiveSalary: number;
  sendSalary: number;
  compact?: boolean;
}) {
  const scope = summarizeTradeScope(
    receiveAssets,
    sendAssets,
    receiveSalary,
    sendSalary,
  );

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md bg-slate-100/80 px-2.5 py-1 text-slate-700 tabular-nums",
        compact ? "text-[10px]" : "text-[11px]",
      )}
    >
      <span className="font-semibold text-slate-800">
        {scope.structureLabel}
      </span>
      {scope.receiveAvg != null && scope.sendAvg != null && (
        <span className="text-slate-600">
          Avg Talent:{" "}
          <strong className="text-emerald-800">
            {formatNumber(scope.receiveAvg, 1)}
          </strong>{" "}
          in vs{" "}
          <strong className="text-slate-900">
            {formatNumber(scope.sendAvg, 1)}
          </strong>{" "}
          out
        </span>
      )}
      {(receiveSalary > 0 || sendSalary > 0) && (
        <span
          className={cn(
            "font-semibold",
            scope.netCapDelta > 0
              ? "text-emerald-700"
              : scope.netCapDelta < 0
                ? "text-amber-700"
                : "text-slate-600",
          )}
        >
          {scope.netCapDelta === 0
            ? "Even cap"
            : `Cap: ${scope.netCapDelta > 0 ? "+" : "-"}${formatCompactMoney(Math.abs(scope.netCapDelta))}`}
        </span>
      )}
    </div>
  );
}

export function TradeProposalsTray({
  incoming,
  outgoing,
  recent,
  nhlTeams = [],
  busyProposalId,
  onAccept,
  onDecline,
  onCancel,
  onCounter,
}: {
  incoming: readonly TradeProposalItem[];
  outgoing: readonly TradeProposalItem[];
  recent: readonly TradeProposalItem[];
  nhlTeams?: NHLTeam[];
  busyProposalId: string | null;
  onAccept: (proposal: TradeProposalItem) => Promise<void>;
  onDecline: (proposal: TradeProposalItem) => Promise<void>;
  onCancel: (proposal: TradeProposalItem) => Promise<void>;
  onCounter: (proposal: TradeProposalItem) => void;
}) {
  const [confirmAcceptId, setConfirmAcceptId] = useState<string | null>(null);
  const [showIncoming, setShowIncoming] = useState(false);
  const [showOutgoing, setShowOutgoing] = useState(false);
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
          className={cn(
            "rounded-xl transition-colors",
            showIncoming
              ? "border border-emerald-300 bg-emerald-50/40 p-3.5 shadow-xs"
              : "border-2 border-emerald-500 bg-emerald-50 px-4 py-3 shadow-sm hover:bg-emerald-100/70",
          )}
        >
          {showIncoming ? (
            <button
              type="button"
              aria-expanded={true}
              onClick={() => setShowIncoming(false)}
              className="mb-2.5 flex w-full flex-wrap items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2">
                <ChevronDown
                  size={15}
                  className="shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <Inbox
                  size={16}
                  className="text-emerald-700"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-900">
                  Incoming trade {incoming.length === 1 ? "offer" : "offers"}
                </h3>
                <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {incoming.length}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-[11px]">
                <span className="hidden text-slate-500 sm:inline">
                  Accepting processes immediately
                </span>
                <span className="font-medium text-emerald-800">Hide</span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setShowIncoming(true)}
              className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-700 text-white shadow-xs">
                  <Inbox size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-emerald-950 sm:text-base">
                      {incoming.length === 1
                        ? "1 Incoming Trade Offer"
                        : `${incoming.length} Incoming Trade Offers`}
                    </h3>
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      Action needed
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-medium text-emerald-900/80">
                    From{" "}
                    {[...new Set(incoming.map((p) => p.proposerTeamName))].join(
                      ", ",
                    )}
                    {incoming.length === 1 && incoming[0]
                      ? ` · ${incoming[0].proposerAssetsSummary.join(", ")} for ${incoming[0].recipientAssetsSummary.join(", ")}`
                      : ""}
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs">
                Review {incoming.length === 1 ? "offer" : "offers"}
                <ChevronRight size={14} aria-hidden="true" />
              </span>
            </button>
          )}

          {showIncoming && (
            <div className="space-y-2.5">
            {incoming.map((proposal) => {
              const isBusy = busyProposalId === proposal.id;
              const isConfirming = confirmAcceptId === proposal.id;

              return (
                <div
                  key={proposal.id}
                  className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {proposal.proposerTeamLogoUrl && (
                        <Image
                          src={proposal.proposerTeamLogoUrl}
                          alt=""
                          width={22}
                          height={22}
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

                  <TradeScopeStrip
                    receiveAssets={proposal.proposerAssets}
                    sendAssets={proposal.recipientAssets}
                    receiveSalary={proposal.proposerSalaryTotal}
                    sendSalary={proposal.recipientSalaryTotal}
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <TradeProposalAssetList
                      heading={`You receive (${proposal.proposerTeamName})`}
                      teamLogoUrl={proposal.proposerTeamLogoUrl}
                      salaryTotal={proposal.proposerSalaryTotal}
                      assets={proposal.proposerAssets}
                      nhlTeams={nhlTeams}
                      tone="receive"
                    />
                    <TradeProposalAssetList
                      heading={`You send (${proposal.recipientTeamName})`}
                      teamLogoUrl={proposal.recipientTeamLogoUrl}
                      salaryTotal={proposal.recipientSalaryTotal}
                      assets={proposal.recipientAssets}
                      nhlTeams={nhlTeams}
                      tone="send"
                    />
                  </div>

                  {proposal.note && (
                    <p className="rounded bg-slate-50 px-2.5 py-1.5 text-xs italic text-slate-600">
                      &ldquo;{proposal.note}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
            </div>
          )}
        </section>
      )}

      {/* Outgoing Pending Offers */}
      {outgoing.length > 0 && (
        <section
          aria-label="Outgoing trade offers"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs"
        >
          <button
            type="button"
            aria-expanded={showOutgoing}
            onClick={() => setShowOutgoing((open) => !open)}
            className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
          >
            <div className="flex min-w-0 items-center gap-2">
              {showOutgoing ? (
                <ChevronDown
                  size={15}
                  className="shrink-0 text-slate-600"
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight
                  size={15}
                  className="shrink-0 text-slate-600"
                  aria-hidden="true"
                />
              )}
              <Send
                size={14}
                className="shrink-0 text-slate-600"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-slate-900">
                Sent offers awaiting response
              </h3>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                {outgoing.length}
              </span>
              {!showOutgoing && (
                <span className="hidden truncate text-xs text-slate-500 sm:inline">
                  to{" "}
                  {[...new Set(outgoing.map((p) => p.recipientTeamName))].join(
                    ", ",
                  )}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-slate-600">
              {showOutgoing ? "Hide" : "View"}
            </span>
          </button>
          {showOutgoing && (
            <div className="mt-2.5 space-y-2.5 border-t border-slate-200 pt-2.5">
            {outgoing.map((proposal) => {
              const isBusy = busyProposalId === proposal.id;
              return (
                <div
                  key={proposal.id}
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/40 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {proposal.recipientTeamLogoUrl && (
                        <Image
                          src={proposal.recipientTeamLogoUrl}
                          alt=""
                          width={20}
                          height={20}
                          className="size-5 shrink-0 object-contain"
                        />
                      )}
                      <span className="text-sm font-semibold text-slate-900">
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

                  <TradeScopeStrip
                    receiveAssets={proposal.recipientAssets}
                    sendAssets={proposal.proposerAssets}
                    receiveSalary={proposal.recipientSalaryTotal}
                    sendSalary={proposal.proposerSalaryTotal}
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <TradeProposalAssetList
                      heading={`You send (${proposal.proposerTeamName})`}
                      teamLogoUrl={proposal.proposerTeamLogoUrl}
                      salaryTotal={proposal.proposerSalaryTotal}
                      assets={proposal.proposerAssets}
                      nhlTeams={nhlTeams}
                      tone="send"
                    />
                    <TradeProposalAssetList
                      heading={`You receive (${proposal.recipientTeamName})`}
                      teamLogoUrl={proposal.recipientTeamLogoUrl}
                      salaryTotal={proposal.recipientSalaryTotal}
                      assets={proposal.recipientAssets}
                      nhlTeams={nhlTeams}
                      tone="receive"
                    />
                  </div>

                  {proposal.note && (
                    <p className="rounded bg-white px-2.5 py-1.5 text-xs italic text-slate-600">
                      &ldquo;{proposal.note}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
            </div>
          )}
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
