import assert from "node:assert/strict";
import test from "node:test";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";
import { market, remove, saveBatch } from "./tradeBlock";

function setup() {
  const f = mutationFixture();
  for (const owner of ["a", "b"]) {
    f.put("authUsers", "user" + owner, {
      role: "owner",
      ownerId: owner,
      status: "active",
    });
    f.put("franchises", "f" + owner, {
      ownerId: owner,
      name: "Team " + owner,
      abbr: owner.toUpperCase(),
      isActive: true,
    });
    f.put("players", "p" + owner, {
      ownerId: owner,
      fullName: "Player " + owner,
      nhlPos: ["C"],
      posGroup: "F",
    });
  }
  for (const year of [1, 2, 3, 4]) {
    const seasonId = "s" + year;
    f.put("seasons", seasonId, {
      name: "Draft " + year,
      startDate: Date.now() + year * 365 * 86400000,
      nhlOnly: year === 2,
    });
    for (const owner of ["a", "b"]) {
      const team = seasonId + owner;
      f.put("teams", team, { seasonId, franchiseId: "f" + owner });
      f.put("draftPicks", "pick" + team, {
        seasonId,
        round: 1,
        pick: 1,
        gshlTeamId: team,
        originalTeamId: seasonId + "b",
      });
    }
  }
  f.signIn("usera");
  const board = () =>
    invokeMutation(market, f.ctx, { includePicks: true }) as Promise<{
      picks: {
        pickId: string;
        listingId: string | null;
        fullName: string;
        note: string | null;
      }[];
      listings: {
        playerId: string;
        note: string;
        contractSalary: number | null;
        yearsRemaining: number | null;
        expiryStatus: string | null;
      }[];
    }>;
  return { ...f, board };
}

void test("trade listings use salary and remaining playing years even when cap terms differ", async () => {
  const f = setup();
  const year = new Date().getUTCFullYear() + 1;
  f.put("seasons", "current", {
    isActive: true,
    year: String(year),
    nhlOnly: false,
  });
  f.put("contracts", "signed", {
    ownerId: "a",
    playerId: "pa",
    contractType: ["STANDARD"],
    contractSalary: 4250000,
    expiryStatus: "UFA",
    capHit: 3000000,
    contractLength: 5,
    startDate: Date.UTC(year - 4, 8, 1),
    expiryDate: Date.UTC(year + 1, 5, 30),
    capHitEndDate: Date.UTC(year + 2, 5, 30),
  });
  await invokeMutation(saveBatch, f.ctx, { items: [{ playerId: "pa" }] });
  const [listing] = (await f.board()).listings;
  assert.equal(listing?.contractSalary, 4250000);
  assert.equal(listing?.yearsRemaining, 2);
  assert.equal(listing?.expiryStatus, "UFA");
});

void test("lists a mixed batch with distinct notes and only offers owned picks in the next two fantasy drafts", async () => {
  const f = setup();
  const first = await f.board();
  assert.deepEqual(
    first.picks.map((row) => row.pickId),
    ["picks1a", "picks3a"],
  );
  assert.match(first.picks[0]!.fullName, /B$/);
  const items = [
    { playerId: "pa", note: "  Need   defense " },
    { pickId: "picks1a", note: "Skaters" },
  ];
  await invokeMutation(saveBatch, f.ctx, { items });
  await invokeMutation(saveBatch, f.ctx, {
    items: [{ pickId: "picks1a", note: "Goalies" }],
  });
  assert.equal(f.rows("tradeBlockEntries").length, 2);
  f.signIn("userb");
  const board = await f.board();
  assert.equal(board.listings[0]?.note, "Need defense");
  const listed = board.picks.find((p) => p.pickId === "picks1a")!;
  assert.equal(listed.note, "Goalies");
  assert.equal(
    board.picks.some((p) => p.pickId === "picks3a"),
    false,
  );
  await assert.rejects(
    invokeMutation(remove, f.ctx, { listingId: listed.listingId }),
    /Forbidden/,
  );
  f.signIn("usera");
  await invokeMutation(remove, f.ctx, { listingId: listed.listingId });
  assert.equal(f.rows("tradeBlockEntries").length, 1);
});

void test("rejects other owners, unavailable picks, duplicates and excessive notes before writing", async () => {
  const f = setup();
  f.put("draftPicks", "signed", {
    seasonId: "s1",
    gshlTeamId: "s1a",
    isSigning: true,
  });
  f.put("draftPicks", "used", {
    seasonId: "s1",
    gshlTeamId: "s1a",
    playerId: "pa",
  });
  f.put("draftPicks", "clock", {
    seasonId: "s1",
    gshlTeamId: "s1a",
    onClockStartedAt: Date.now(),
  });
  for (const item of [
    { playerId: "pb" },
    { playerId: "pa" },
    { pickId: "picks1b" },
    { pickId: "picks4a" },
    { pickId: "signed" },
    { pickId: "used" },
    { pickId: "clock" },
    { pickId: "picks3a", note: "x".repeat(181) },
  ]) {
    await assert.rejects(
      invokeMutation(saveBatch, f.ctx, { items: [{ playerId: "pa" }, item] }),
    );
  }
  assert.equal(f.rows("tradeBlockEntries").length, 0);
});

void test("transferred picks hide old notes and a started draft cannot be listed", async () => {
  const f = setup();
  await invokeMutation(saveBatch, f.ctx, {
    items: [{ pickId: "picks1a", note: "Old" }],
  });
  f.put("draftPicks", "picks1a", {
    seasonId: "s1",
    gshlTeamId: "s1b",
    round: 1,
  });
  assert.equal(
    (await f.board()).picks.some((row) => row.pickId === "picks1a"),
    false,
  );
  f.signIn("userb");
  assert.equal(
    (await f.board()).picks.find((row) => row.pickId === "picks1a")?.note,
    null,
  );
  f.put("seasons", "s1", {
    startDate: Date.now() + 86400000 * 90,
    draftStartAt: Date.now() - 1000,
  });
  await assert.rejects(
    invokeMutation(saveBatch, f.ctx, { items: [{ pickId: "picks1a" }] }),
  );
});
