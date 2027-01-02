import { marketPolicy } from "../src/lib/config/market";
import assert from "node:assert/strict";
import test, { after, mock } from "node:test";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";
import { prepareTrade, playingTradeContract } from "./lib/tradeTransaction";
import type { TradeRequest } from "./lib/types/tradeTransaction";
import {
  accept,
  cancel,
  decline,
  incomingCount,
  list,
  propose,
} from "./tradeProposals";
import { issueFuturePicks, recent, record } from "./trades";
import { getTorontoDate } from "../src/lib/utils/domain/contracts";
import { projectTrade } from "./lib/tradeProjection";
import type { Doc } from "./_generated/dataModel";

// Exercise the transaction engine independently of the live Yahoo policy.
const policy = mock.method(marketPolicy, "usesYahoo", () => false);
after(() => policy.mock.restore());

function fixture() {
  const f = mutationFixture();
  const today = getTorontoDate(),
    year = Number(today.slice(0, 4));
  for (const [id, y] of [
    ["current", year],
    ["future", year + 1],
  ] as const)
    f.put("seasons", id, {
      year: y,
      name: String(y),
      startDate: `${y}-01-01`,
      endDate: `${y}-12-31`,
      isActive: id === "current",
      draftStartAt: Date.now() + 365 * 86400000,
    });
  for (const side of ["A", "B"]) {
    f.put("franchises", "franchise" + side, {
      ownerId: "owner" + side,
      name: "Team " + side,
      logoUrl: null,
    });
    for (const season of ["current", "future"])
      f.put("teams", season + side, {
        seasonId: season,
        franchiseId: "franchise" + side,
      });
    f.put("players", "player" + side, {
      ownerId: "owner" + side,
      gshlTeamId: "current" + side,
      fullName: "Player " + side,
      isActive: true,
      nhlPos: ["C"],
      lineupPos: "C",
      overallRating: 50,
    });
    f.put("contracts", "contract" + side, {
      ownerId: "owner" + side,
      playerId: "player" + side,
      seasonId: "current",
      contractType: "STANDARD",
      contractLength: 2,
      contractSalary: side === "A" ? 5000000 : 3000000,
      capHit: side === "A" ? 5000000 : 3000000,
      signingStatus: "RFA",
      expiryStatus: "UFA",
      signingDate: `${year - 1}-06-01`,
      startDate: `${year}-01-01`,
      expiryDate: `${year + 1}-12-31`,
      capHitEndDate: `${year + 1}-12-31`,
    });
    for (const round of [1, 5])
      f.put("draftPicks", side + round, {
        seasonId: "future",
        gshlTeamId: "future" + side,
        originalTeamId: "future" + side,
        round,
        pick: 1,
        playerId: round === 5 ? "player" + side : null,
        isSigning: round === 5,
        isTraded: false,
        onClockStartedAt: null,
        onClockExpiresAt: null,
        onClockEndedAt: null,
      });
  }
  const request = {
    seasonId: "current",
    teamAId: "currentA",
    teamBId: "currentB",
    effectiveDate: today,
    playerIdsA: ["playerA"],
    playerIdsB: ["playerB"],
    pickIdsA: ["A1"],
    pickIdsB: [],
    notes: "Agreed deal",
  } as unknown as TradeRequest;
  return { f, request };
}

void test("a package can contain both upcoming drafts and cannot transfer a third draft", async () => {
  const { f, request } = fixture();
  const year = Number(request.effectiveDate.slice(0, 4));
  for (const offset of [2, 3]) {
    const id = "later" + offset;
    f.put("seasons", id, {
      year: year + offset,
      name: id,
      startDate: `${year + offset}-01-01`,
      endDate: `${year + offset}-12-31`,
    });
    for (const side of ["A", "B"])
      f.put("teams", id + side, {
        seasonId: id,
        franchiseId: "franchise" + side,
      });
    f.put("draftPicks", id, {
      seasonId: id,
      gshlTeamId: id + "A",
      originalTeamId: id + "A",
      round: 1,
      pick: 1,
      isSigning: false,
    });
  }
  const proposal = {
    ...request,
    playerIdsA: [],
    playerIdsB: [],
    pickIdsA: ["A1", "later2"] as TradeRequest["pickIdsA"],
  };
  await prepareTrade(f.ctx, proposal);
  await assert.rejects(
    prepareTrade(f.ctx, {
      ...proposal,
      pickIdsA: ["later3"] as TradeRequest["pickIdsA"],
    }),
    /next two drafts/,
  );
});

void test("live contract signing instants use the Toronto trade date", () => {
  const contract = {
    contractType: "STANDARD",
    expiryStatus: "UFA",
    signingDate: Date.parse("2026-11-02T02:00:00Z"),
    expiryDate: "2027-06-01",
  } as Doc<"contracts">;
  assert.equal(playingTradeContract(contract, "2026-11-01"), true);
  assert.equal(playingTradeContract(contract, "2026-10-31"), false);
});
async function execute(
  f: ReturnType<typeof mutationFixture>,
  request: TradeRequest,
  requestId = "one",
) {
  const preview = await prepareTrade(f.ctx, request);
  assert.match(preview.version, /^[a-f0-9]{64}$/);
  const args = { ...request, requestId, expectedVersion: preview.version };
  return { id: await invokeMutation(record, f.ctx, args), args, preview };
}

void test("one trade preserves contract terms, transfers future picks, reallocates keeper picks and updates both rosters", async () => {
  const { f, request } = fixture();
  const before = { ...f.get("contractA") };
  const { args } = await execute(f, request);
  assert.equal(f.get("contractA")?.ownerId, "ownerB");
  for (const key of Object.keys(before).filter(
    (k) => !["ownerId", "updatedAt"].includes(k),
  ))
    assert.deepEqual(f.get("contractA")?.[key], before[key]);
  assert.equal(f.get("contractB")?.ownerId, "ownerA");
  assert.equal(f.get("A1")?.gshlTeamId, "futureB");
  assert.equal(f.get("A1")?.originalTeamId, "futureA");
  assert.equal(f.get("A1")?.isTraded, true);
  assert.equal(f.get("A5")?.playerId, "playerB");
  assert.equal(f.get("B5")?.playerId, "playerA");
  assert.equal(f.get("playerA")?.gshlTeamId, "currentB");
  assert.equal(f.get("playerB")?.ownerId, "ownerA");
  assert.equal(f.rows("trades").length, 1);
  const publicTrade = projectTrade(
    f.rows("trades")[0] as unknown as Doc<"trades">,
  );
  assert.equal(publicTrade.players.length, 2);
  assert.equal(publicTrade.picks.length, 1);
  assert.equal("contractTransfers" in publicTrade, false);
  assert.equal("createdBy" in publicTrade, false);
  assert.equal("pickChanges" in publicTrade, false);
  assert.equal((f.rows("trades")[0]?.pickChanges as unknown[]).length, 3);
  assert.equal(f.rows("trades")[0]?.players instanceof Array, true);
  await invokeMutation(record, f.ctx, args);
  assert.equal(
    f.rows("trades").length,
    1,
    "network retries must not execute the trade twice",
  );
});

void test("accepts a roster already updated by Yahoo and moves the outstanding contract", async () => {
  const { f, request } = fixture();
  Object.assign(f.get("playerA")!, {
    ownerId: "ownerB",
    gshlTeamId: "currentB",
  });
  await execute(f, request);
  assert.equal(f.get("contractA")?.ownerId, "ownerB");
  assert.equal(f.get("playerA")?.gshlTeamId, "currentB");
});

void test("cap failures and missing keeper picks are rejected before any writes", async () => {
  for (const failure of ["cap", "picks"]) {
    const { f, request } = fixture();
    request.playerIdsB = [];
    if (failure === "cap")
      Object.assign(f.get("contractB")!, {
        contractSalary: 23000000,
        capHit: 23000000,
      });
    else
      for (const id of ["A1", "B1", "B5"])
        Object.assign(f.get(id)!, { isSigning: true, playerId: "other" });
    if (failure === "picks") request.pickIdsA = [];
    const before = JSON.stringify([
      f.rows("contracts"),
      f.rows("players"),
      f.rows("draftPicks"),
    ]);
    await assert.rejects(
      () => execute(f, request),
      failure === "cap" ? /salary cap/ : /keeper pick/,
    );
    assert.equal(
      JSON.stringify([
        f.rows("contracts"),
        f.rows("players"),
        f.rows("draftPicks"),
      ]),
      before,
    );
    assert.equal(f.rows("trades").length, 0);
  }
});

void test("rejects unauthorized, stale, duplicate, third-team and reserved-pick requests", async () => {
  {
    const { f, request } = fixture();
    const plan = await prepareTrade(f.ctx, request);
    const args = {
      ...request,
      expectedVersion: plan.version,
      requestId: "one",
    };
    f.signIn(null);
    await assert.rejects(
      () => invokeMutation(record, f.ctx, args),
      /Unauthenticated/,
    );
    f.signIn("commissioner");
    f.put("authUsers", "ownerUser", { role: "owner", status: "active" });
    f.signIn("ownerUser");
    await assert.rejects(
      () => invokeMutation(record, f.ctx, args),
      /Forbidden/,
    );
    f.signIn("commissioner");
    Object.assign(f.get("A1")!, { round: 2 });
    await assert.rejects(() => invokeMutation(record, f.ctx, args), /changed/);
    assert.equal(f.rows("trades").length, 0);
  }
  for (const failure of ["duplicate", "third-team", "reserved"]) {
    const { f, request } = fixture();
    if (failure === "duplicate") request.playerIdsB = [...request.playerIdsA];
    if (failure === "third-team") f.get("playerA")!.ownerId = "outside";
    if (failure === "reserved")
      request.pickIdsA = ["A5"] as typeof request.pickIdsA;
    await assert.rejects(
      () => execute(f, request),
      failure === "duplicate"
        ? /unique/
        : failure === "third-team"
          ? /third team/
          : /unreserved/,
    );
    assert.equal(f.rows("trades").length, 0);
  }
});

void test("picks-only trades leave contracts and rosters untouched", async () => {
  const { f, request } = fixture();
  request.playerIdsA = [];
  request.playerIdsB = [];
  const before = JSON.stringify([f.rows("players"), f.rows("contracts")]);
  const { args } = await execute(f, request);
  assert.equal(
    JSON.stringify([f.rows("players"), f.rows("contracts")]),
    before,
  );
  assert.equal(f.get("A1")?.gshlTeamId, "futureB");
  assert.equal(f.get("A5")?.playerId, "playerA");
  await assert.rejects(
    () => invokeMutation(record, f.ctx, { ...args, notes: "Different deal" }),
    /another trade/,
  );
});

void test("an unbalanced contract trade compacts the sender's remaining keepers onto its latest picks", async () => {
  const { f, request } = fixture();
  f.put("players", "retained", {
    ...f.get("playerA")!,
    _id: "retained",
    fullName: "Retained Keeper",
  });
  f.put("contracts", "retained-contract", {
    ...f.get("contractA")!,
    _id: "retained-contract",
    playerId: "retained",
    contractSalary: 2000000,
    capHit: 2000000,
  });
  f.put("draftPicks", "A4", {
    ...f.get("A5")!,
    _id: "A4",
    round: 4,
    playerId: "retained",
  });
  request.playerIdsB = [];
  await execute(f, request);
  assert.equal(f.get("A5")?.playerId, "retained");
  assert.equal(f.get("A4")?.playerId, null);
  assert.equal(f.get("A4")?.isSigning, false);
  assert.equal(f.get("retained-contract")?.ownerId, "ownerA");
});

void test("buyout cap charges stay with their original owner when that player is traded", async () => {
  const { f, request } = fixture();
  f.put("contracts", "buyout", {
    ...f.get("contractA")!,
    _id: "buyout",
    expiryStatus: "Buyout",
    contractSalary: 1000000,
    capHit: 500000,
  });
  await execute(f, request);
  assert.equal(f.get("buyout")?.ownerId, "ownerA");
  assert.equal(f.get("contractA")?.ownerId, "ownerB");
});

void test("rejects active draft clocks, missing receiving teams and overlapping contracts", async () => {
  for (const failure of ["clock", "team", "overlap"]) {
    const { f, request } = fixture();
    if (failure === "clock")
      f.get("A1")!.onClockExpiresAt = Date.now() + 100000;
    if (failure === "team") f.get("futureB")!.franchiseId = "third";
    if (failure === "overlap")
      f.put("contracts", "overlap", { ...f.get("contractA")!, _id: "overlap" });
    await assert.rejects(
      () => execute(f, request),
      failure === "clock"
        ? /unreserved/
        : failure === "team"
          ? /receiving owner/
          : /overlapping/,
    );
    assert.equal(f.rows("trades").length, 0);
    assert.equal(f.get("contractA")?.ownerId, "ownerA");
  }
});

void test("commissioner can issue unnumbered picks, trade one, and rerun issuance without changing its owner", async () => {
  const { f, request } = fixture();
  const year = Number(request.effectiveDate.slice(0, 4)) + 2;
  for (const side of ["A", "B"])
    f.put("franchises", "franchise" + side, {
      ...f.get("franchise" + side),
      isActive: true,
    });
  const args = {
    activeSeasonId: "current",
    year: String(year),
    startDate: year + "-10-01",
    endDate: year + 1 + "-04-20",
  };
  f.signIn(null);
  await assert.rejects(invokeMutation(issueFuturePicks, f.ctx, args));
  f.signIn("commissioner");
  assert.deepEqual(await invokeMutation(issueFuturePicks, f.ctx, args), {
    created: 30,
  });
  const season = f.rows("seasons").find((s) => s.year === String(year))!;
  const team = (side: string) =>
    f
      .rows("teams")
      .find(
        (t) =>
          t.seasonId === season._id && t.franchiseId === "franchise" + side,
      )!._id;
  const pick = f
    .rows("draftPicks")
    .find(
      (p) =>
        p.seasonId === season._id &&
        p.gshlTeamId === team("A") &&
        p.round === 2,
    )!;
  assert.equal(pick.pick, null);
  f.put("draftPicks", pick._id, { ...pick, round: "02" });
  const proposal = {
    ...request,
    playerIdsA: [],
    playerIdsB: [],
    pickIdsA: [pick._id] as TradeRequest["pickIdsA"],
    pickIdsB: [],
  };
  await execute(f, proposal);
  assert.equal(f.get(pick._id)?.gshlTeamId, team("B"));
  assert.equal(f.get(pick._id)?.originalTeamId, team("A"));
  assert.deepEqual(await invokeMutation(issueFuturePicks, f.ctx, args), {
    created: 0,
  });
  assert.equal(f.get(pick._id)?.gshlTeamId, team("B"));
  await assert.rejects(prepareTrade(f.ctx, proposal), /no longer belongs/);
  await assert.rejects(
    invokeMutation(issueFuturePicks, f.ctx, {
      ...args,
      year: String(year + 1),
    }),
    /next two/,
  );
});

void test("issuance checks NHL reference collisions against the season's canonical end year", async () => {
  const { f, request } = fixture();
  const base = Number(request.effectiveDate.slice(0, 4));
  f.put("seasons", "current", { ...f.get("current"), year: String(base + 1) });
  f.put("seasons", "future", { ...f.get("future"), year: String(base + 2) });
  f.put("seasons", "reference", { nhlOnly: true, year: String(base + 3) });
  await assert.rejects(
    invokeMutation(issueFuturePicks, f.ctx, {
      activeSeasonId: "current",
      year: String(base + 2),
      startDate: base + 2 + "-10-01",
      endDate: base + 3 + "-04-20",
    }),
    /NHL reference season/,
  );
  assert.equal(f.rows("seasons").length, 3);
});

void test("recent returns recorded season trades for commissioners and rejects non-commissioners", async () => {
  const { f, request } = fixture();
  await execute(f, request);
  const rows = await invokeMutation(recent, f.ctx, {
    seasonId: "current",
    limit: 10,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.teamA.id, "currentA");
  assert.equal(rows[0]!.teamB.id, "currentB");
  assert.equal(rows[0]!.players.length, 2);

  f.put("authUsers", "commissioner", {
    ...f.get("commissioner"),
    role: "owner",
  });
  await assert.rejects(
    invokeMutation(recent, f.ctx, { seasonId: "current" }),
    /Forbidden/,
  );
});

function ownerFixture() {
  const { f } = fixture();
  for (const side of ["A", "B"]) {
    f.put("owners", "owner" + side, { isActive: true });
    f.put("authUsers", "user" + side, {
      status: "active",
      role: "owner",
      ownerId: "owner" + side,
    });
    f.get("franchise" + side)!.isActive = true;
  }
  f.signIn("userA");
  const offer = {
    recipientOwnerId: "ownerB",
    proposerPlayerIds: ["playerA"],
    recipientPlayerIds: ["playerB"],
    proposerPickIds: ["A1"],
    recipientPickIds: [],
  };
  return { f, offer };
}

void test("offers are private, recipient-only, and settle once with overlapping offers expired", async () => {
  const { f, offer } = ownerFixture();
  const proposalId = await invokeMutation(propose, f.ctx, offer);
  const other = await invokeMutation(propose, f.ctx, {
    ...offer,
    proposerPickIds: [],
  });
  await assert.rejects(
    invokeMutation(accept, f.ctx, { proposalId }),
    /receiving owner/,
  );
  await assert.rejects(
    invokeMutation(decline, f.ctx, { proposalId }),
    /receiving owner/,
  );
  f.signIn("commissioner");
  assert.deepEqual(await invokeMutation(list, f.ctx, {}), {
    incoming: [],
    outgoing: [],
    recent: [],
  });
  await assert.rejects(
    invokeMutation(accept, f.ctx, { proposalId }),
    /Forbidden/,
  );
  f.signIn("userB");
  await assert.rejects(
    invokeMutation(cancel, f.ctx, { proposalId }),
    /proposing owner/,
  );
  assert.equal(await invokeMutation(incomingCount, f.ctx, {}), 2);
  const { incoming } = await invokeMutation(list, f.ctx, {});
  assert.equal(incoming.length, 2);
  assert.equal(incoming[0]?.proposerSalaryTotal, 5000000);
  await invokeMutation(accept, f.ctx, { proposalId });
  assert.equal(f.get(other)?.status, "expired");
  assert.equal(f.get("playerA")?.ownerId, "ownerB");
  assert.equal(f.get("A1")?.gshlTeamId, "futureB");
  await assert.rejects(
    invokeMutation(accept, f.ctx, { proposalId }),
    /already accepted/,
  );
  assert.equal(f.rows("trades").length, 1);
  assert.equal(await invokeMutation(incomingCount, f.ctx, {}), 0);
});

void test("a pending offer cannot transfer assets after an owner becomes inactive", async () => {
  const { f, offer } = ownerFixture();
  const proposalId = await invokeMutation(propose, f.ctx, offer);
  f.signIn("userB");
  f.get("ownerA")!.isActive = false;
  await assert.rejects(
    invokeMutation(accept, f.ctx, { proposalId }),
    /ownership changed/,
  );
  assert.equal(f.rows("trades").length, 0);
  assert.equal(f.get("playerA")?.ownerId, "ownerA");
});

void test("expired offers cannot hide current offers or be accepted", async () => {
  const { f, offer } = ownerFixture();
  const proposalId = await invokeMutation(propose, f.ctx, offer);
  const old = Date.now() - 8 * 86400000;
  for (let i = 0; i < 55; i++)
    f.put("tradeProposals", "old" + i, {
      ...f.get(proposalId),
      createdAt: old,
      updatedAt: old,
      expiresAt: old + 7 * 86400000,
    });
  f.signIn("userB");
  assert.equal(await invokeMutation(incomingCount, f.ctx, {}), 1);
  assert.deepEqual(
    (await invokeMutation(list, f.ctx, {})).incoming.map((p) => p.id),
    [proposalId],
  );
  await assert.rejects(
    invokeMutation(accept, f.ctx, { proposalId: "old0" }),
    /expired/,
  );
  await assert.rejects(
    invokeMutation(decline, f.ctx, { proposalId: "old0" }),
    /expired/,
  );
  f.signIn("userA");
  await assert.rejects(
    invokeMutation(cancel, f.ctx, { proposalId: "old0" }),
    /expired/,
  );
  assert.equal(f.rows("trades").length, 0);
});

void test("an owner cannot misrepresent a partner's unsigned player as their own", async () => {
  const { f, offer } = ownerFixture();
  f.put("players", "unsigned", {
    isActive: true,
    ownerId: "ownerB",
    gshlTeamId: "currentB",
    fullName: "Unsigned",
  });
  await assert.rejects(
    invokeMutation(propose, f.ctx, {
      ...offer,
      proposerPlayerIds: ["unsigned"],
    }),
    /sending team/,
  );
  assert.equal(f.rows("tradeProposals").length, 0);
});

void test("both teams contribute and repeated offers cannot crowd out pending trades", async () => {
  const { f, offer } = ownerFixture();
  await assert.rejects(
    invokeMutation(propose, f.ctx, { ...offer, recipientPlayerIds: [] }),
    /both sides/,
  );
  await invokeMutation(propose, f.ctx, offer);
  await assert.rejects(
    invokeMutation(propose, f.ctx, { ...offer, note: "Same assets" }),
    /already pending/,
  );
  assert.equal(f.rows("tradeProposals").length, 1);
});
