import assert from "node:assert/strict";
import test from "node:test";
import { capPointsPerMillion, playingPoints } from "./draft-pick-values";
import type { Contract } from "@gshl-types";
import {
  buildTradeAssets,
  nextProjectedDraft,
  tradeDraftWindow,
  tradeAssetOwnership,
} from "./trade-values";

void test("prices equal talent on the pick scale and discounts contract costs for each controlled year", () => {
  const players = [100, 80, 40, 100].map((r, i) => ({
    id: String(i),
    fullName: String(i),
    salary: 10_000_000,
    overallRating: r,
  }));
  const picks = ["a", "b"].map((id) => ({
    id,
    round: "1",
    pick: "",
    isSigning: false,
  }));
  const contract = {
    contractType: ["STANDARD"],
    playerId: "3",
    startDate: "2026-09-01",
    expiryDate: "2029-06-30",
    capHit: 2500000,
  } as Contract;
  const nextSeason = { startDate: "2027-10-01", endDate: "2028-04-19" };
  const assets = buildTradeAssets(nextSeason, picks, players, [contract]);
  const noDepth = buildTradeAssets(nextSeason, picks, players.slice(0, 2), []);
  assert.ok(noDepth.find((a) => a.id === "player-0")!.points > 0);
  const traded = buildTradeAssets(nextSeason, picks, players, [
    { ...contract, expiryStatus: "Trade" },
  ]);
  assert.deepEqual(traded, buildTradeAssets(nextSeason, picks, players, []));
  const shortCap = buildTradeAssets(nextSeason, picks, players, [
    { ...contract, capHitEndDate: "2027-12-31" },
  ]).find((a) => a.id === "player-3")!.seasons!;
  assert.equal(shortCap[1]!.share, 1);
  assert.equal(shortCap[1]!.capCost, 0);
  const points = (id: string) => assets.find((a) => a.id === id)!.points;
  assert.equal(points("player-0"), Math.round(playingPoints(100)));
  assert.equal(points("player-1"), Math.round(playingPoints(80)));
  assert.equal(points("player-2"), 0);
  const seasons = assets.find((a) => a.id === "player-3")!.seasons!;
  assert.equal(
    points("player-3"),
    Math.round(seasons.reduce((sum, s) => sum + s.net, 0)),
  );
  assert.equal(seasons[0]!.pickCost, points("pick-b"));
  for (const [capHit, expected] of [
    [2_500_000, 7.5 * capPointsPerMillion],
    [10_000_000, 0],
    [12_500_000, -2.5 * capPointsPerMillion],
  ] as const) {
    const entry = buildTradeAssets(nextSeason, picks, players, [
      { ...contract, capHit },
    ]).find((a) => a.id === "player-3")!.seasons![0]!;
    assert.equal(entry.projectedSalary, 10_000_000);
    assert.ok(Math.abs(entry.salaryAdjustment! - expected) < 1e-8);
  }
  const today = buildTradeAssets(
    nextSeason,
    picks,
    players,
    [contract],
    [{ startDate: "2026-10-01", endDate: "2027-04-19" }, nextSeason],
    "2026-12-05",
  );
  const term = today.find((a) => a.id === "player-3")!.seasons!;
  assert.deepEqual(
    term.map((s) => s.weight),
    [1, 0.8, 0.8 ** 2],
  );
  assert.ok(term[0]!.share > 0 && term[0]!.share < 1);
  assert.equal(term[0]!.pickCost, 0);
  const current = { startDate: "2026-10-01", endDate: "2027-04-19" };
  const playoff = { startDate: "2027-04-01", endDate: "2027-04-19" };
  const rental = (date: string, expiryDate: string) =>
    buildTradeAssets(
      nextSeason,
      picks,
      players.map((p) => ({ ...p, ownerId: "team" })),
      [{ ...contract, expiryDate }],
      [current, nextSeason],
      date,
      undefined,
      playoff,
    );
  const opening = rental(playoff.startDate, current.endDate);
  const unsigned = opening.find((a) => a.id === "player-0")!.seasons![0]!;
  const atStart = rental(current.startDate, current.endDate).find(
    (a) => a.id === "player-0",
  )!.seasons![0]!;
  assert.ok(Math.abs(unsigned.playing - atStart.playing * 0.3) < 1e-8);
  assert.equal(unsigned.capCost, 0);
  const signed = opening.find((a) => a.id === "player-3")!.seasons![0]!;
  assert.equal(signed.playoff, signed.playing);
  assert.ok(signed.capCost > 0 && signed.share < 0.1);
  const last = rental(current.endDate, current.endDate).find(
    (a) => a.id === "player-3",
  )!.seasons![0]!;
  assert.ok(Math.abs(last.playoff * 19 - signed.playoff) < 1e-8);
  assert.equal(term[1]!.share, 1);
  const later = {
    startDate: "2030-10-01",
    endDate: "2031-04-19",
    name: "2030–31",
  };
  const first = {
    startDate: "2029-10-01",
    endDate: "2030-04-19",
    name: "2029–30",
  };
  const laterPicks = picks.map((p) => ({ ...p, id: "later-" + p.id }));
  const expiring = { ...contract, expiryDate: "2030-04-19" };
  const twoDrafts = buildTradeAssets(
    first,
    picks,
    players,
    [expiring],
    [first, later],
    "2029-07-01",
    { season: later, picks: laterPicks },
  );
  const laterPick = twoDrafts.find((a) => a.id === "pick-later-b")!;
  const rawPoints = Number(laterPick.detail.split(" / ")[1]!.split(" ")[0]);
  assert.equal(laterPick.points, Math.round(rawPoints * 0.8));
  assert.notEqual(
    twoDrafts.find((a) => a.id === "pick-later-b")!.points,
    Math.round(twoDrafts.find((a) => a.id === "pick-b")!.points * 0.8),
  );
  assert.equal(twoDrafts.filter((a) => a.id === "player-3").length, 1);
  assert.equal(
    today.find((a) => a.id === "pick-a")!.points,
    Math.round(points("pick-a") * 0.8),
  );
});

void test("both upcoming drafts can be valued before future seasons or pick records exist", () => {
  const previous = { startDate: "2026-10-01", endDate: "2027-04-19" };
  const today = "2026-12-05";
  const first = nextProjectedDraft(previous, today);
  const second = nextProjectedDraft(first, today);
  assert.deepEqual([first.name, second.name], ["2027-28", "2028-29"]);
  const template = [
    {
      id: "old",
      round: "1",
      pick: "1",
      playerId: "old-player",
      isSigning: false,
    },
  ];
  const players = [90, 80, 70].map((overallRating, i) => ({
    id: String(i),
    fullName: String(i),
    overallRating,
  }));
  const assets = buildTradeAssets(
    first,
    [],
    players,
    [],
    [previous],
    today,
    { season: second, picks: [] },
    undefined,
    template,
  );
  assert.ok(assets.some((asset) => asset.id === "player-0" && !asset.unpriced));
  for (const season of [first, second]) {
    assert.ok(
      assets.some(
        (asset) => asset.id.includes(season.startDate) && asset.points > 0,
      ),
    );
  }
  assert.ok(!assets.some((asset) => asset.id === "pick-old"));
});

void test("fills calendar gaps and considers contract-era templates newest first", () => {
  const data = [2020, 2025, 2026, 2028].map((year) => ({
    id: String(year),
    startDate: year + "-10-01",
    endDate: year + 1 + "-04-19",
  }));
  const { season, following, history } = tradeDraftWindow(
    data,
    "2026-12-05",
    0,
  );
  assert.equal(season?.name, "2027-28");
  assert.equal(following?.id, "2028");
  assert.deepEqual(history, ["2026", "2025"]);
});

void test("franchise packages use playing rights and the current holder of issued picks", () => {
  const franchises = [
    { id: "A", ownerId: "oa" },
    { id: "B", ownerId: "ob" },
  ];
  const teams = [
    { id: "futureB", franchiseId: "B" },
    { id: "currentA", franchiseId: "A" },
  ];
  const players = [
    { id: "signed" },
    { id: "rostered", gshlTeamId: "currentA" },
    { id: "unsigned" },
    { id: "owned", ownerId: "oa" },
  ];
  const contract = {
    playerId: "signed",
    ownerId: "ob",
    contractType: ["STANDARD"],
    startDate: "2026-10-01",
    expiryDate: "2027-06-30",
  } as Contract;
  for (const signing of [
    { signingDate: "2026-11-02T02:00:00Z" },
    { signingDate: "2026-11-02", tradeSigningDate: "2026-11-01" },
    { signingDate: "2026-11-01" },
  ]) {
    const holder = (today: string) =>
      tradeAssetOwnership(
        franchises,
        teams,
        [{ id: "signed", ownerId: "oa" }],
        [{ ...contract, ...signing }],
        [],
        today,
      ).franchiseByAsset.get("player-signed");
    assert.equal(holder("2026-11-01"), "B");
    assert.equal(holder("2026-10-31"), "A");
  }
  const rights = tradeAssetOwnership(
    franchises,
    teams,
    players,
    [contract],
    [{ id: "traded", gshlTeamId: "futureB" }],
    "2026-12-06",
  );
  assert.deepEqual([...rights.contractedAssetIds], ["player-signed"]);
  assert.deepEqual(Object.fromEntries(rights.franchiseByAsset), {
    "player-signed": "B",
    "player-rostered": "A",
    "player-owned": "A",
    "pick-traded": "B",
  });
});
void test("an optional signing adds only its probability-weighted surplus and mandatory returns have no option", () => {
  const season = { startDate: "2027-10-01", endDate: "2028-04-19" };
  const current = { startDate: "2026-10-01", endDate: "2027-04-19" };
  const picks = [{ id: "a", round: "1", pick: "1", isSigning: false }];
  const players = [
    {
      id: "young",
      fullName: "Young",
      age: 22,
      overallRating: 85,
      salary: 1e6,
      ownerId: "owner",
      isSignable: true,
      isResignable: "DRAFT" as const,
    },
    { id: "depth", fullName: "Depth", overallRating: 45 },
  ];
  const get = (salary: number, contracts: Contract[] = []) =>
    buildTradeAssets(
      season,
      picks,
      players.map((p) => ({ ...p, salary })),
      contracts,
      [current, season],
      "2027-01-01",
    ).find((a) => a.id === "player-young")!;
  const cheap = get(1e6),
    costly = get(10e6);
  assert.ok(cheap.renewal!.points > costly.renewal!.points);
  assert.ok(
    Math.abs(cheap.renewal!.terms.reduce((a, b) => a + b, 0) - 1) < 1e-8,
  );
  assert.equal(cheap.seasons![0]!.playing, costly.seasons![0]!.playing);
  assert.equal(
    cheap.points,
    Math.round(cheap.renewal!.points + cheap.seasons![0]!.net),
  );
  const deal = {
    contractType: ["STANDARD"],
    playerId: "young",
    startDate: current.startDate,
    expiryDate: current.endDate,
    capHit: 1e6,
    expiryStatus: "UFA",
  } as Contract;
  assert.equal(get(1e6, [deal]).renewal, undefined);
  assert.equal(
    get(1e6, [{ ...deal, expiryStatus: "RFA" }]).renewal!.salary,
    1.15e6,
  );
});
