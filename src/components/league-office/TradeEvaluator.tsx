"use client";

import { useState } from "react";
import { useTradeValues } from "@gshl-hooks/features/useTradeValues";
import type { TradeAsset } from "@gshl-utils/features/trade-values";

type FranchisePackages = Pick<
  ReturnType<typeof useTradeValues>,
  "assets" | "franchises" | "ownFranchise" | "franchiseByAsset"
>;

function Packages({
  assets,
  franchises,
  ownFranchise,
  franchiseByAsset,
}: FranchisePackages) {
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
              <select
                disabled={!franchiseIds[side]}
                aria-label={`Add an asset to package ${name}`}
                value=""
                className="w-full rounded border p-2"
                onChange={(e) => update(side, e.target.value, true)}
              >
                <option value="">Add a player or pick…</option>
                {assets
                  .filter(
                    (asset) =>
                      franchiseIds[side] &&
                      franchiseByAsset.get(asset.id) === franchiseIds[side] &&
                      !used.has(asset.id),
                  )
                  .map((asset) => (
                    <option
                      key={asset.id}
                      value={asset.id}
                      disabled={asset.unpriced}
                    >
                      {asset.label} (
                      {asset.unpriced ? asset.detail : asset.points + " pts"})
                    </option>
                  ))}
              </select>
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
                      <p>{asset.detail}</p>
                      {asset.seasons?.map((s, index) => (
                        <p key={index} className="mt-1 text-xs">
                          {s.name} · ${(s.cap / 1e6).toFixed(2)}M cap
                          {s.projectedSalary !== undefined &&
                            ` vs $${(s.projectedSalary / 1e6).toFixed(2)}M projected`}{" "}
                          · {Math.round(s.share * 100)}% of season · (
                          {Math.round(s.playing)} playing, including{" "}
                          {Math.round(s.playoff)} playoff pts{" "}
                          {(s.salaryAdjustment ?? 0) < 0 ? "−" : "+"}{" "}
                          {Math.round(Math.abs(s.salaryAdjustment ?? 0))} salary
                          adjustment − {Math.round(s.pickCost)} pick) ×{" "}
                          {s.weight.toFixed(2)} = {Math.round(s.net)} pts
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
          slot estimates inform valuations. Each franchise can offer its issued picks.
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
      />
      <details className="mt-4 text-sm">
        <summary>How trade points work</summary>
        <p className="mt-2">
          Each signed season compares its cap hit with the GSHL salary projected
          from current overall rating, season rating and age across active
          players. Savings add points and overpayments subtract them in
          proportion to the cap space involved and the days under contract. A
          market-rate deal has zero salary adjustment. Future years use today’s
          projection.
        </p>
        <p className="mt-2">
          Each draft uses its own projected eligible class and contract-era
          chart. The second draft receives one additional 20% discount for the
          extra season of waiting. Until the order is set, projected picks are
          numbered within rounds after excluding signings. Player ratings are
          compared with the eligible draft class to estimate an equivalent pick
          price. Tied ratings share the average price. Replacement-level talent
          is worth zero.
        </p>
        <p className="mt-2">
          Signed players include the remaining days of this season and each
          covered season through expiry. A rostered rental gets 70% of its
          full-season playing value from the regular season and 30% from the
          fantasy playoffs. Each portion is prorated over its own remaining
          days. We use scheduled playoff weeks when available and estimate the
          final three weeks otherwise. Cap cost follows calendar days. Future
          keeper seasons cost one late pick. Each later season carries 80% of
          the previous season’s weight at today’s rating. Upcoming picks and
          hypothetical unsigned playing rights use the same time discount.
          Totals use unrounded values. Renewals count once a contract is
          recorded.
        </p>
      </details>
    </section>
  );
}
