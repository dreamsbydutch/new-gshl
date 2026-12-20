"use client";

import { useRef } from "react";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useAdminTradeEvaluator } from "@gshl-hooks/features/useAdminTradeEvaluator";
import type { AdminAssetFilterScope } from "@gshl-lib/types/trades";
import { AdminPanelSkeleton } from "@gshl-skeletons";
import { Button, Input, Select } from "@gshl-ui";
import {
  EVEN_TRADE_MARGIN,
  type EvaluatedTrade,
  type EvaluatedTradeSide,
  type TradeVerdict,
} from "@gshl-utils/features/trade-evaluation";
import type { TradeAsset } from "@gshl-utils/features/trade-values";

function VerdictBanner({
  verdict,
  sideA,
  sideB,
}: {
  verdict: TradeVerdict;
  sideA: EvaluatedTradeSide;
  sideB: EvaluatedTradeSide;
}) {
  const tone =
    verdict.status === "winner"
      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
      : verdict.status === "unpriced"
        ? "border-amber-200 bg-amber-50/70 text-amber-950"
        : "border-slate-200 bg-slate-50 text-slate-900";

  return (
    <div
      aria-live="polite"
      className={`space-y-2 rounded-lg border p-3 text-sm ${tone}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{verdict.summary}</p>
        {verdict.status === "winner" && verdict.winnerName && verdict.loserName ? (
          <div className="flex flex-wrap gap-2 text-xs font-semibold tabular-nums">
            <span className="rounded bg-emerald-600 px-2 py-0.5 text-white">
              Winner: {verdict.winnerName} (+{verdict.margin} pts)
            </span>
            <span className="rounded bg-rose-100 px-2 py-0.5 text-rose-900">
              Loser: {verdict.loserName} (−{verdict.margin} pts)
            </span>
          </div>
        ) : verdict.status === "even" ? (
          <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800">
            Even / Wash (±{EVEN_TRADE_MARGIN} pts)
          </span>
        ) : null}
      </div>

      {verdict.status === "winner" || verdict.status === "even" ? (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-slate-600 tabular-nums">
            <span>
              {sideA.teamName}: {sideA.totalPoints} pts ({verdict.shareA}%)
            </span>
            <span>
              {sideB.teamName}: {sideB.totalPoints} pts ({verdict.shareB}%)
            </span>
          </div>
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200"
            role="img"
            aria-label={`${sideA.teamName} ${verdict.shareA}% vs ${sideB.teamName} ${verdict.shareB}%`}
          >
            <div
              className={
                verdict.winnerTeamId === sideA.teamId &&
                verdict.status === "winner"
                  ? "bg-emerald-600"
                  : "bg-slate-500"
              }
              style={{ width: `${verdict.shareA}%` }}
            />
            <div
              className={
                verdict.winnerTeamId === sideB.teamId &&
                verdict.status === "winner"
                  ? "bg-emerald-600"
                  : "bg-slate-400"
              }
              style={{ width: `${verdict.shareB}%` }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AssetBreakdownList({
  assets,
  contractedAssetIds,
  sideLabel,
  onRemove,
}: {
  assets: TradeAsset[];
  contractedAssetIds: Set<string>;
  sideLabel: string;
  onRemove?: (assetId: string) => void;
}) {
  if (!assets.length) {
    return (
      <p className="py-2 text-xs text-slate-500">No assets on this side.</p>
    );
  }
  return (
    <ul className="divide-y divide-slate-200">
      {assets.map((asset) => {
        const isPlayer = asset.id.startsWith("player-");
        const playerId = isPlayer ? asset.id.slice("player-".length) : null;
        return (
          <li
            key={asset.id}
            className="flex items-start justify-between gap-2 py-2.5 text-sm"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <strong className="font-semibold">
                  {playerId ? (
                    <PlayerProfileTrigger
                      playerId={playerId}
                      name={asset.label}
                    />
                  ) : (
                    asset.label
                  )}
                </strong>
                <span className="font-semibold tabular-nums">
                  {asset.unpriced ? "Unpriced" : `${asset.points} pts`}
                </span>
                {contractedAssetIds.has(asset.id) ? (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs font-semibold text-blue-900">
                    Under contract
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-600">{asset.detail}</p>
              {asset.favorite?.name ? (
                <p className="text-xs text-slate-600">
                  Most likely selection: {asset.favorite.name} (
                  {Math.round(asset.favorite.probability * 100)}%)
                </p>
              ) : null}
              {asset.eliteSelectionProbability !== undefined ? (
                <p className="text-xs text-slate-600">
                  Any elite returner:{" "}
                  {Math.round(asset.eliteSelectionProbability * 100)}%
                </p>
              ) : null}
              {asset.draftDay ? (
                <p className="text-xs text-slate-600">
                  {asset.draftDay.year} drafting franchise:{" "}
                  {Math.round(asset.draftDay.total)} draft-day pts (
                  {Math.round(asset.draftDay.playing)} playing +{" "}
                  {Math.round(asset.draftDay.option)} signing rights)
                </p>
              ) : null}
              {asset.renewal ? (
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer">
                    Possible signing · +{Math.round(asset.renewal.points)} pts
                    at ${(asset.renewal.salary / 1e6).toFixed(2)}M/yr
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-3">
                    {asset.renewal.terms.map((frequency, term) => (
                      <li key={term}>
                        {term === 0 ? "No signing" : `${term}-year deal`} ·{" "}
                        {Math.round(frequency * 100)}% weight ·{" "}
                        {Math.round(asset.renewal!.netByTerm[term]!)} net pts
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {asset.seasons && asset.seasons.length > 0 ? (
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer">
                    Season breakdown ({asset.seasons.length}{" "}
                    {asset.seasons.length === 1 ? "season" : "seasons"})
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-3">
                    {asset.seasons.map((season, index) => (
                      <li key={index}>
                        {season.name} · ${(season.cap / 1e6).toFixed(2)}M cap ·{" "}
                        {Math.round(season.share * 100)}% of season · (
                        {Math.round(season.playing)} playing −{" "}
                        {Math.round(season.capCost)} cap −{" "}
                        {Math.round(season.pickCost)} pick) ×{" "}
                        {season.weight.toFixed(2)} = {Math.round(season.net)}{" "}
                        pts
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
            {onRemove ? (
              <button
                type="button"
                className="shrink-0 text-xs underline text-slate-600 hover:text-slate-900"
                aria-label={`Remove ${asset.label} from ${sideLabel}`}
                onClick={() => onRemove(asset.id)}
              >
                Remove
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function CustomAssetPicker({
  assets,
  draftYears,
  contractedAssetIds,
  franchiseByAsset,
  franchiseNameById,
  sideLabel,
  scope,
  query,
  hasFranchise,
  onScopeChange,
  onQueryChange,
  onAdd,
}: {
  assets: TradeAsset[];
  draftYears: string[];
  contractedAssetIds: Set<string>;
  franchiseByAsset: Map<string, string>;
  franchiseNameById: Map<string, string>;
  sideLabel: string;
  scope: AdminAssetFilterScope;
  query: string;
  hasFranchise: boolean;
  onScopeChange: (scope: AdminAssetFilterScope) => void;
  onQueryChange: (query: string) => void;
  onAdd: (assetId: string) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const players = assets
    .filter((asset) => !asset.draftYear)
    .sort((a, b) => a.label.localeCompare(b.label));

  function renderOption(asset: TradeAsset) {
    const ownerFranchiseId = franchiseByAsset.get(asset.id);
    const ownerName = ownerFranchiseId
      ? franchiseNameById.get(ownerFranchiseId)
      : undefined;
    return (
      <button
        key={asset.id}
        type="button"
        disabled={asset.unpriced}
        className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100 focus-visible:outline disabled:opacity-50"
        onClick={() => {
          onAdd(asset.id);
          if (menu.current) menu.current.open = false;
          trigger.current?.focus();
        }}
      >
        <span className="min-w-0 truncate">
          {asset.label}
          {ownerName ? (
            <span className="ml-1.5 text-xs text-slate-500">({ownerName})</span>
          ) : null}
          {contractedAssetIds.has(asset.id) ? (
            <span className="ml-1.5 inline-block rounded bg-blue-100 px-1 py-0.5 text-[11px] font-semibold text-blue-900">
              Contract
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-right text-xs font-semibold tabular-nums">
          {asset.unpriced ? "Unpriced" : `${asset.points} pts`}
        </span>
      </button>
    );
  }

  return (
    <details ref={menu} className="rounded border border-slate-200">
      <summary
        ref={trigger}
        aria-label={`Add received player or draft pick for ${sideLabel}`}
        className="cursor-pointer px-3 py-2 text-sm font-medium"
      >
        Add received player or pick
      </summary>
      <div className="space-y-2 border-t border-slate-200 p-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search player, pick, or team…"
            aria-label={`Filter assets for ${sideLabel}`}
            className="h-8 flex-1 text-sm"
          />
          {hasFranchise ? (
            <Select
              aria-label={`Asset scope for ${sideLabel}`}
              value={scope}
              onChange={(event) =>
                onScopeChange(event.target.value as AdminAssetFilterScope)
              }
              className="h-8 w-auto text-xs"
            >
              <option value="all">All league assets</option>
              <option value="receiving">Currently on this team</option>
            </Select>
          ) : null}
        </div>
        <p className="px-1 text-xs font-semibold uppercase text-slate-500">
          Players ({players.length})
        </p>
        <div className="max-h-52 overflow-y-auto">
          {players.length ? (
            players.map(renderOption)
          ) : (
            <p className="px-2 py-1 text-xs text-slate-500">
              No matching players.
            </p>
          )}
        </div>
        {draftYears.map((year) => {
          const picks = assets.filter((asset) => asset.draftYear === year);
          return (
            <details key={year} className="border-t border-slate-200 pt-1">
              <summary className="cursor-pointer px-1 py-1.5 text-xs font-semibold uppercase text-slate-600">
                {year} draft picks ({picks.length})
              </summary>
              <div className="max-h-48 overflow-y-auto">
                {picks.length ? (
                  picks.map(renderOption)
                ) : (
                  <p className="px-2 py-1 text-xs text-slate-500">
                    No matching picks.
                  </p>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </details>
  );
}

function RecordedTradeCard({
  trade,
  contractedAssetIds,
  onLoad,
}: {
  trade: EvaluatedTrade;
  contractedAssetIds: Set<string>;
  onLoad: (trade: EvaluatedTrade) => void;
}) {
  return (
    <article className="space-y-3 rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="font-semibold">
            {trade.sideA.teamName} ↔ {trade.sideB.teamName}
          </h4>
          <p className="text-xs text-slate-500">Trade date: {trade.date}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onLoad(trade)}
        >
          Load into custom evaluator
        </Button>
      </div>

      <VerdictBanner
        verdict={trade.verdict}
        sideA={trade.sideA}
        sideB={trade.sideB}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {[trade.sideA, trade.sideB].map((side) => {
          const isWinner =
            trade.verdict.status === "winner" &&
            trade.verdict.winnerTeamId === side.teamId;
          return (
            <div
              key={side.teamId}
              className={`rounded-md border p-3 ${
                isWinner
                  ? "border-emerald-200 bg-emerald-50/30"
                  : "border-slate-200"
              }`}
            >
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <h5 className="text-sm font-semibold">
                  {side.teamName} received
                </h5>
                <span className="text-sm font-semibold tabular-nums">
                  {side.hasUnpriced
                    ? "Unpriced"
                    : `${side.totalPoints} pts`}
                </span>
              </div>
              <AssetBreakdownList
                assets={side.received}
                contractedAssetIds={contractedAssetIds}
                sideLabel={`${side.teamName} received`}
              />
            </div>
          );
        })}
      </div>

      {trade.notes ? (
        <p className="text-xs text-slate-600">Notes: {trade.notes}</p>
      ) : null}
    </article>
  );
}

export function AdminTradeEvaluator() {
  const vm = useAdminTradeEvaluator();
  const customRef = useRef<HTMLElement>(null);

  if (vm.loading) return <AdminPanelSkeleton />;

  const { sideA, sideB, verdict } = vm.customEvaluation;

  return (
    <div className="space-y-8">
      {!vm.hasAssets ? (
        <p className="text-sm text-slate-600">
          Upcoming draft values are unavailable for the current season.
        </p>
      ) : null}

      {vm.awaitingFirstPicks || vm.awaitingPicks ? (
        <p className="text-xs text-slate-600">
          {[
            vm.awaitingFirstPicks && vm.draftSeason?.name,
            vm.awaitingPicks && vm.followingDraftSeason?.name,
          ]
            .filter(Boolean)
            .join(" and ")}{" "}
          pick numbers are current standings/placement estimates. Issued pick
          numbers take precedence once published.
        </p>
      ) : null}

      <section aria-labelledby="recent-trades-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="recent-trades-heading" className="font-oswald text-xl">
            Recent recorded trades
          </h3>
          {vm.activeSeason ? (
            <span className="text-xs text-slate-500">
              {vm.activeSeason.name} ·{" "}
              {vm.recentTradesLoading
                ? "Loading…"
                : `${vm.evaluatedRecentTrades.length} recorded`}
            </span>
          ) : null}
        </div>

        {vm.recentTradesLoading ? (
          <p role="status" className="text-sm text-slate-500">
            Loading recent recorded trades…
          </p>
        ) : vm.evaluatedRecentTrades.length ? (
          <div className="space-y-4">
            {vm.evaluatedRecentTrades.map((trade) => (
              <RecordedTradeCard
                key={trade.id}
                trade={trade}
                contractedAssetIds={vm.contractedAssetIds}
                onLoad={(selected) => {
                  vm.loadRecordedTrade(selected);
                  customRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
            No trades have been recorded for{" "}
            {vm.activeSeason?.name ?? "this season"} yet. Use the custom
            evaluator below to grade any recent trade between players and draft
            picks.
          </p>
        )}
      </section>

      <section
        ref={customRef}
        aria-labelledby="custom-trade-evaluator-heading"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              id="custom-trade-evaluator-heading"
              className="font-oswald text-xl"
            >
              Evaluate any recent trade
            </h3>
            <p className="text-xs text-slate-600">
              Select the players and draft picks each franchise received to see
              who won and lost under the current points scale.
            </p>
          </div>
          {sideA.received.length > 0 || sideB.received.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={vm.resetCustom}
            >
              Clear assets
            </Button>
          ) : null}
        </div>

        <VerdictBanner verdict={verdict} sideA={sideA} sideB={sideB} />

        <div className="grid gap-4 md:grid-cols-2">
          {([0, 1] as const).map((sideIndex) => {
            const side = sideIndex === 0 ? sideA : sideB;
            const otherFranchiseId = vm.franchiseIds[1 - sideIndex];
            const isWinner =
              verdict.status === "winner" &&
              verdict.winnerTeamId === side.teamId;
            return (
              <fieldset
                key={sideIndex}
                className={`min-w-0 space-y-3 rounded-lg border p-4 ${
                  isWinner
                    ? "border-emerald-300 bg-emerald-50/20"
                    : "border-slate-200"
                }`}
              >
                <legend className="px-1 text-sm font-semibold">
                  {side.teamName} received ·{" "}
                  <span className="tabular-nums">
                    {side.hasUnpriced ? "Unpriced" : `${side.totalPoints} pts`}
                  </span>
                </legend>
                <label className="grid gap-1 text-xs font-medium text-slate-600">
                  Franchise
                  <Select
                    aria-label={`Franchise for side ${sideIndex === 0 ? "A" : "B"}`}
                    value={vm.franchiseIds[sideIndex]}
                    onChange={(event) =>
                      vm.setFranchise(sideIndex, event.target.value)
                    }
                  >
                    <option value="">
                      Choose franchise (optional label)
                    </option>
                    {vm.franchises
                      .filter((f) => f.id !== otherFranchiseId)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </Select>
                </label>

                <CustomAssetPicker
                  assets={vm.availableAssetsForSide(sideIndex)}
                  draftYears={vm.draftYears}
                  contractedAssetIds={vm.contractedAssetIds}
                  franchiseByAsset={vm.franchiseByAsset}
                  franchiseNameById={vm.franchiseNameById}
                  sideLabel={`${side.teamName} received`}
                  scope={vm.scopes[sideIndex]}
                  query={vm.queries[sideIndex]}
                  hasFranchise={Boolean(vm.franchiseIds[sideIndex])}
                  onScopeChange={(scope) => vm.setScope(sideIndex, scope)}
                  onQueryChange={(query) => vm.setQuery(sideIndex, query)}
                  onAdd={(assetId) => vm.addAsset(sideIndex, assetId)}
                />

                <AssetBreakdownList
                  assets={side.received}
                  contractedAssetIds={vm.contractedAssetIds}
                  sideLabel={`${side.teamName} received`}
                  onRemove={(assetId) => vm.removeAsset(sideIndex, assetId)}
                />
              </fieldset>
            );
          })}
        </div>
      </section>

      <details className="rounded border border-slate-200 p-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-800">
          How winner and loser verdicts work
        </summary>
        <p className="mt-2">
          Both players and draft picks are priced in expected NHL production
          above replacement on the same points scale as of today, incorporating
          exact-age forecasts, remaining contract cap hits, keeper-pick costs,
          and probability-weighted signing rights. Margins within{" "}
          {EVEN_TRADE_MARGIN} points are labeled essentially even to reflect the
          model&apos;s historical uncertainty across draft-depth groups.
        </p>
      </details>
    </div>
  );
}
