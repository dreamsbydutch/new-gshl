"use client";

import { useRef, useState } from "react";
import { useTradeValues } from "@gshl-hooks/features/useTradeValues";
import type { TradeAsset } from "@gshl-utils/features/trade-values";

function AssetPicker({
  assets,
  years,
  contractedAssetIds,
  name,
  onAdd,
}: {
  assets: TradeAsset[];
  years: string[];
  contractedAssetIds: Set<string>;
  name: string;
  onAdd: (id: string) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const players = assets
    .filter((a) => !a.draftYear)
    .sort((a, b) => a.label.localeCompare(b.label));
  function option(asset: TradeAsset) {
    return (
      <button
        key={asset.id}
        type="button"
        disabled={asset.unpriced}
        className="flex w-full items-center justify-between gap-3 rounded px-2 py-2 text-left text-sm hover:bg-slate-100 focus-visible:outline disabled:opacity-60"
        onClick={() => {
          onAdd(asset.id);
          if (menu.current) menu.current.open = false;
          trigger.current?.focus();
        }}
      >
        <span>
          {asset.label}{" "}
          {contractedAssetIds.has(asset.id) && (
            <span className="inline-block rounded bg-blue-100 px-1.5 py-0.5 text-xs font-semibold text-blue-900">
              Under contract
            </span>
          )}
        </span>
        <span className="text-right tabular-nums">
          {asset.unpriced ? asset.detail : asset.points + " pts"}
        </span>
      </button>
    );
  }
  return (
    <details ref={menu} className="rounded border">
      <summary
        ref={trigger}
        aria-label={`Add an asset to package ${name}`}
        className="cursor-pointer p-2"
      >
        Add a player or pick
      </summary>
      <div className="border-t p-2">
        <p className="px-2 text-sm font-semibold">Players</p>
        <div className="max-h-60 overflow-y-auto">
          {players.length ? (
            players.map(option)
          ) : (
            <p className="p-2 text-sm">No players available.</p>
          )}
        </div>
        {years.map((year) => {
          const picks = assets.filter((a) => a.draftYear === year);
          return (
            <details key={year} className="mt-1 border-t">
              <summary className="cursor-pointer px-2 py-2 text-sm font-semibold">
                {year} draft picks ({picks.length})
              </summary>
              {picks.length ? (
                picks.map(option)
              ) : (
                <p className="px-2 pb-2 text-sm">No picks available.</p>
              )}
            </details>
          );
        })}
      </div>
    </details>
  );
}

function Packages({
  assets,
  franchises,
  ownFranchise,
  franchiseByAsset,
  contractedAssetIds,
  years,
}: { years: string[] } & Pick<
  ReturnType<typeof useTradeValues>,
  | "assets"
  | "franchises"
  | "ownFranchise"
  | "franchiseByAsset"
  | "contractedAssetIds"
>) {
  const [chosen, setChosen] = useState<[string | undefined, string]>([
    undefined,
    "",
  ]);
  const franchiseIds = [
    chosen[0] ?? (ownFranchise !== chosen[1] ? ownFranchise : "") ?? "",
    chosen[1],
  ];
  function changeFranchise(side: number, id: string) {
    setChosen((current) => (side === 0 ? [id, current[1]] : [current[0], id]));
    setPackages((current) =>
      side === 0 ? [[], current[1]] : [current[0], []],
    );
  }
  const [packages, setPackages] = useState<[TradeAsset[], TradeAsset[]]>([
    [],
    [],
  ]);
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const sides = packages.map((items, side) =>
    items.map(
      (item) =>
        (franchiseByAsset.get(item.id) === franchiseIds[side]
          ? byId.get(item.id)
          : undefined) ?? {
          ...item,
          points: 0,
          unpriced: true,
          seasons: [],
          detail:
            "This asset is no longer available. Remove it to compare the packages.",
        },
    ),
  );
  const totals = sides.map((side) =>
    side.reduce((sum, asset) => sum + asset.points, 0),
  );
  const gap = totals[0]! - totals[1]!;
  const used = new Set(packages.flat().map((asset) => asset.id));
  function update(side: number, id: string, add: boolean) {
    setPackages((current) => {
      const asset = byId.get(id);
      if (
        add &&
        (!asset ||
          franchiseByAsset.get(id) !== franchiseIds[side] ||
          asset.unpriced ||
          current.some((items) => items.some((item) => item.id === id)))
      )
        return current;
      const updated: [TradeAsset[], TradeAsset[]] = [...current];
      updated[side] = add
        ? [...current[side]!, asset!]
        : current[side]!.filter((item) => item.id !== id);
      return updated;
    });
  }
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {sides.map((items, side) => {
          const name = side === 0 ? "A" : "B";
          return (
            <fieldset key={name} className="min-w-0 rounded-lg border p-3">
              <legend className="px-1 font-semibold">
                Package {name} ·{" "}
                {items.some((a) => a.unpriced)
                  ? "Value unavailable"
                  : totals[side] + " pts"}
              </legend>
              <label className="mb-2 block">
                Franchise
                <select
                  aria-label={`Franchise for package ${name}`}
                  className="w-full rounded border p-2"
                  value={franchiseIds[side]}
                  onChange={(e) => changeFranchise(side, e.target.value)}
                >
                  <option value="">Choose a franchise</option>
                  {franchises
                    .filter((f) => f.id !== franchiseIds[1 - side])
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </label>
              {franchiseIds[side] ? (
                <AssetPicker
                  key={franchiseIds[side]}
                  name={name}
                  years={years}
                  contractedAssetIds={contractedAssetIds}
                  assets={assets.filter(
                    (a) =>
                      franchiseByAsset.get(a.id) === franchiseIds[side] &&
                      !used.has(a.id),
                  )}
                  onAdd={(id) => update(side, id, true)}
                />
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full rounded border p-2 text-left opacity-60"
                >
                  Choose a franchise to add assets
                </button>
              )}
              <ul>
                {items.map((asset) => (
                  <li
                    key={asset.id}
                    className="flex items-center justify-between gap-2 border-b py-2 text-sm"
                  >
                    <div>
                      <strong>
                        {asset.label} ·{" "}
                        {asset.unpriced
                          ? "Value unavailable"
                          : asset.points + " pts"}
                      </strong>
                      {contractedAssetIds.has(asset.id) && (
                        <span className="ml-2 text-xs font-semibold text-blue-800">
                          Under contract
                        </span>
                      )}
                      <p>{asset.detail}</p>
                      {asset.favorite?.name && (
                        <p className="text-xs">
                          Most likely selection: {asset.favorite.name} (
                          {Math.round(asset.favorite.probability * 100)}%)
                        </p>
                      )}

                      {asset.eliteSelectionProbability !== undefined && (
                        <div className="text-xs">
                          Any elite returner:{" "}
                          {Math.round(asset.eliteSelectionProbability * 100)}%
                        </div>
                      )}
                      {asset.draftDay && (
                        <p className="mt-1 text-xs">
                          {asset.draftDay.year} drafting franchise:{" "}
                          {Math.round(asset.draftDay.total)} projected draft-day
                          pts ({Math.round(asset.draftDay.playing)} playing +{" "}
                          {Math.round(asset.draftDay.option)} expected signing
                          rights). The package total counts only the rights
                          transferable today.
                        </p>
                      )}
                      {asset.renewal && (
                        <details className="mt-1 text-xs">
                          <summary>
                            Possible signing · +
                            {Math.round(asset.renewal.points)} pts at $
                            {(asset.renewal.salary / 1e6).toFixed(2)}M/year
                          </summary>
                          <ul>
                            {asset.renewal.terms.map((frequency, term) => (
                              <li key={term}>
                                {term === 0
                                  ? "No signing"
                                  : term + "-year deal"}{" "}
                                · {Math.round(frequency * 100)}% historical
                                weight ·{" "}
                                {Math.round(asset.renewal!.netByTerm[term]!)}{" "}
                                net pts
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {asset.seasons?.map((s, index) => (
                        <p key={index} className="mt-1 text-xs">
                          {s.name} · ${(s.cap / 1e6).toFixed(2)}M cap
                          {s.projectedSalary !== undefined &&
                            ` vs $${(s.projectedSalary / 1e6).toFixed(2)}M projected`}{" "}
                          · {Math.round(s.share * 100)}% of season · (
                          {Math.round(s.playing)} playing, including{" "}
                          {Math.round(s.playoff)} playoff pts minus{" "}
                          {Math.round(s.capCost)} cap cost −{" "}
                          {Math.round(s.pickCost)} pick) × {s.weight.toFixed(2)}{" "}
                          = {Math.round(s.net)} pts
                        </p>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="underline"
                      aria-label={`Remove ${asset.label} from package ${name}`}
                      onClick={() => update(side, asset.id, false)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </fieldset>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-3 font-semibold">
        {sides.some((side) => side.some((asset) => asset.unpriced))
          ? "A selected asset cannot be priced."
          : sides.every((side) => side.length)
            ? gap === 0
              ? "Both packages have equal estimated value."
              : `Package ${gap > 0 ? "A" : "B"} is worth ${Math.abs(gap)} more points. Add that value to package ${gap > 0 ? "B" : "A"} to balance.`
            : "Add at least one asset to each package to compare."}
      </p>
    </>
  );
}

export function TradeEvaluator() {
  const {
    season,
    following,
    awaitingPicks,
    awaitingFirstPicks,
    assets,
    franchises,
    ownFranchise,
    franchiseByAsset,
    contractedAssetIds,
    loading,
  } = useTradeValues();
  return (
    <section className="gshl-page">
      <h1 className="gshl-section-title">
        Trade evaluator{season && ` · ${season.name}`}
        {following && ` and ${following.name}`}
      </h1>
      {!loading && (awaitingFirstPicks || awaitingPicks) && (
        <p className="mb-3 text-sm">
          {[
            awaitingFirstPicks && season?.name,
            awaitingPicks && following?.name,
          ]
            .filter(Boolean)
            .join(" and ")}{" "}
          pick numbers are estimates. Reverse standings set the starting order.
          Placement games update the next draft, and issued pick numbers take
          precedence.
        </p>
      )}
      {loading ? (
        <p>Loading players and picks…</p>
      ) : !assets.length ? (
        <p>Upcoming draft values are unavailable.</p>
      ) : null}
      <Packages
        assets={loading ? [] : assets}
        franchises={franchises}
        ownFranchise={ownFranchise}
        franchiseByAsset={franchiseByAsset}
        contractedAssetIds={contractedAssetIds}
        years={[season, following].flatMap((s) =>
          s ? [s.startDate.slice(0, 4)] : [],
        )}
      />
      <details className="mt-4 text-sm">
        <summary>How trade points work</summary>
        <p className="mt-2">
          A point measures expected NHL production above replacement on the same
          scale for players and picks. The pick curve uses five GSHL drafts
          beginning in 2021, including selections whose players did not play in
          the NHL. The top and bottom of each projected class shift its range.
          The early 2027 picks include the expected signing value of the seven
          elite returners, after salary and keeper costs. Mandatory returns
          count in full and possible renewals reduce availability. The second
          draft receives an additional 20% discount.
        </p>
        <p className="mt-2">
          Player forecasts use historical outcomes for comparable keeper grades
          and ages. The current season grade gains weight as the season
          progresses. Playoffs account for 30% of full-season playing value.
          Recorded terms use the actual cap hit and a late keeper pick. Each
          future season is discounted by 20%.
        </p>
        <p className="mt-2">
          A possible signing is valued separately using historical frequencies
          for no signing and one-, two- and three-year deals. Projected terms
          use the current published base salary, including the 15% RFA premium
          where applicable. A team can pass on an uneconomic deal. The estimates
          hold the current quote constant and do not predict individual owners’
          cap space or decisions.
        </p>
      </details>
    </section>
  );
}
