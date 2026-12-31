import { buildDraftDataset } from "../scripts/src/domains/ranking/draft-replay";
import { MARKET_RATING_VERSION } from "../src/lib/utils/domain/rating-versions";
import {
  DRAFT_BENCHMARK_VERSION,
  draftBoardKey,
  scoreDraftPicks,
  teamDraftGrades,
} from "../src/lib/utils/domain/draft-merit";
import {
  teamDraftInputs,
  previewDraftSeason,
  applyDraftSeason,
} from "./lib/draftRatings";
import { withFrozenDraft } from "./lib/draftForecast";
import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  DefaultFunctionArgs,
  RegisteredMutation,
  RegisteredQuery,
} from "convex/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  adminPicks,
  correctPicks,
  correctionHistory,
  notifyState,
  setTeamMode,
  state,
  submitPick,
  undoPick,
} from "./draft";
import {
  draftCorrectionSnapshot,
  draftCorrectionVersion,
} from "./lib/draftCorrection";
import type { Doc } from "./_generated/dataModel";
import { nextDraftMode } from "./lib/draftMode";
function handler<A extends DefaultFunctionArgs>(
  fn:
    | RegisteredMutation<"internal" | "public", A, unknown>
    | RegisteredQuery<"internal" | "public", A, unknown>,
) {
  return (
    fn as unknown as {
      _handler: (ctx: MutationCtx, args: A) => Promise<unknown>;
    }
  )._handler;
}

// Exercises real handlers against the indexed reads/writes they request.
function fixture() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const scheduled: unknown[] = [];
  let subject: string | null = "user";
  function rows(table: string) {
    if (!tables.has(table)) tables.set(table, new Map());
    return tables.get(table)!;
  }
  function put(table: string, id: string, value: Record<string, unknown>) {
    rows(table).set(id, { _id: id, _creationTime: Date.now(), ...value });
  }
  function get(id: string) {
    for (const table of tables.values())
      if (table.has(id)) return table.get(id)!;
    return null;
  }
  put("authUsers", "user", {
    status: "active",
    role: "owner",
    ownerId: "owner",
    createdAt: 1,
  });
  const ctx = {
    auth: { getUserIdentity: async () => (subject ? { subject } : null) },
    db: {
      get: async (id: string) => get(id),
      query: (table: string) => {
        const conditions: [string, unknown][] = [];
        const predicates: ((row: Record<string, unknown>) => boolean)[] = [];
        const range = {
          gte: (key: string, value: number) => {
            predicates.push((row) => Number(row[key]) >= value);
            return range;
          },
          eq: (key: string, value: unknown) => {
            conditions.push([key, value]);
            return range;
          },
        };
        const selected = () =>
          [...rows(table).values()].filter(
            (row) =>
              predicates.every((fn) => fn(row)) &&
              conditions.every(([key, value]) => row[key] === value),
          );
        const query = {
          withIndex: (_name: string, filter: (q: typeof range) => unknown) => {
            filter(range);
            return query;
          },
          filter: (
            fn: (q: {
              field: (key: string) => string;
              lt: (key: string, value: number) => void;
            }) => void,
          ) => {
            fn({
              field: (key) => key,
              lt: (key, value) =>
                predicates.push(
                  (row) => row[key] == null || Number(row[key]) < value,
                ),
            });
            return query;
          },
          unique: async () => {
            assert.ok(selected().length <= 1);
            return selected()[0] ?? null;
          },
          collect: async () => selected(),
          order: () => query,
          take: async (limit: number) => selected().slice(0, limit),
          paginate: async () => ({
            page: selected(),
            isDone: true,
            continueCursor: "",
          }),
        };
        return query;
      },
      insert: async (table: string, value: Record<string, unknown>) => {
        const id = `${table}:${rows(table).size}`;
        put(table, id, value);
        return id;
      },
      patch: async (id: string, value: Record<string, unknown>) => {
        const row = get(id);
        assert.ok(row);
        Object.assign(row, value);
      },
      delete: async (id: string) => {
        for (const table of tables.values()) table.delete(id);
      },
    },
    scheduler: {
      runAfter: async (...args: unknown[]) => scheduled.push(args),
      runAt: async (...args: unknown[]) => scheduled.push(args),
    },
  } as unknown as MutationCtx;
  return {
    ctx,
    put,
    get,
    rows,
    scheduled,
    signIn: (id: string | null) => {
      subject = id;
    },
  };
}

const seasonId = "season" as Id<"seasons">;
const teamId = "team" as Id<"teams">;
void test("saved draft mode survives fresh hub reads and scheduled processing", async () => {
  const f = draftFixture(Date.now() + 60000);
  for (const auto of [true, false, true]) {
    await handler(setTeamMode)(f.ctx, { teamId, auto });
    await handler(notifyState)(f.ctx, { seasonId });
    for (let read = 0; read < 2; read++) {
      const result = (await handler(state)(f.ctx, { seasonId })) as {
        teams: { id: string; draftAuto: boolean }[];
      };
      assert.equal(
        result.teams.find((team) => team.id === teamId)?.draftAuto,
        auto,
      );
    }
  }
});
function draftFixture(start = Date.now() - 300000) {
  const f = fixture();
  f.put("seasons", "season", {
    draftStartAt: start,
    startDate: start,
    name: "Draft",
  });
  f.put("franchises", "franchise", { ownerId: "owner", name: "Team" });
  f.put("teams", "team", { seasonId: "season", franchiseId: "franchise" });
  for (let i = 1; i <= 4; i++) {
    f.put("draftPicks", "pick" + i, {
      seasonId: "season",
      gshlTeamId: "team",
      round: i,
      pick: 1,
      isSigning: false,
    });
    f.put("players", "player" + i, {
      isActive: true,
      fullName: "Player " + i,
      nhlPos: ["C"],
      overallRating: 100 - i,
      overallRk: i,
    });
  }
  return f;
}
void test("two consecutive timeouts switch to Auto and the following pick skips its clock", async () => {
  const f = draftFixture();
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("team")!.draftTimeoutStreak, 1);
  assert.equal(f.get("team")!.draftAuto, false);
  assert.ok(f.get("pick1")!.playerId);
  f.get("pick2")!.onClockStartedAt = Date.now() - 300000;
  f.get("pick2")!.onClockExpiresAt = Date.now() - 1;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("team")!.draftAuto, true);
  assert.ok(Number(f.get("pick3")!.onClockExpiresAt) > Date.now());
  await handler(notifyState)(f.ctx, { seasonId });
  assert.ok(f.get("pick3")!.playerId);
  await handler(setTeamMode)(f.ctx, { teamId, auto: false });
  assert.equal(f.get("team")!.draftTimeoutStreak, 0);
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick4")!.playerId, undefined);
});
void test("Auto never picks before the draft starts; repeated workers do not pick live turns early", async () => {
  const f = draftFixture(Date.now() + 60000);
  await handler(setTeamMode)(f.ctx, { teamId, auto: true });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, undefined);
  await handler(setTeamMode)(f.ctx, { teamId, auto: false });
  f.get("season")!.draftStartAt = Date.now() - 1000;
  await handler(notifyState)(f.ctx, { seasonId });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, undefined);
});
void test("manual pick breaks the timeout streak", async () => {
  const f = draftFixture(Date.now() - 1000);
  f.get("team")!.draftTimeoutStreak = 1;
  await handler(submitPick)(f.ctx, {
    seasonId,
    pickId: "pick1",
    playerId: "player1",
  });
  assert.equal(f.get("team")!.draftTimeoutStreak, 0);
  assert.equal(nextDraftMode({ draftTimeoutStreak: 0 }, true).draftAuto, false);
});
void test("mode changes enforce owner, commissioner, viewer and inactive access", async () => {
  const f = draftFixture();
  f.get("user")!.ownerId = "another-owner";
  await assert.rejects(
    handler(setTeamMode)(f.ctx, { teamId, auto: true }),
    /Only this team's owner/,
  );
  f.get("user")!.role = "commissioner";
  await handler(setTeamMode)(f.ctx, { teamId, auto: true });
  assert.equal(f.get("team")!.draftAuto, true);
  f.get("user")!.role = "viewer";
  await assert.rejects(
    handler(setTeamMode)(f.ctx, { teamId, auto: false }),
    /Forbidden/,
  );
  f.get("user")!.status = "inactive";
  await assert.rejects(
    handler(setTeamMode)(f.ctx, { teamId, auto: false }),
    /Unauthenticated/,
  );
});
void test("auto selection excludes contracted and already drafted players", async () => {
  const f = draftFixture();
  f.put("contracts", "contract", {
    playerId: "player1",
    ownerId: "owner",
    startDate: 0,
    expiryDate: Date.now() + 86400000,
  });
  f.get("pick4")!.playerId = "player2";
  f.get("pick4")!.isSigning = true;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, "player3");
});

void test("undo clears timeout streak while preserving persistent mode", async () => {
  const f = draftFixture();
  await handler(notifyState)(f.ctx, { seasonId });
  f.get("user")!.role = "commissioner";
  await handler(undoPick)(f.ctx, {
    seasonId,
    pickId: "pick1",
  });
  assert.equal(f.get("team")!.draftTimeoutStreak, 0);
  assert.equal(f.get("pick1")!.playerId, null);
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, null);
});
void test("timeouts belong to the current pick team, independent of intervening teams", async () => {
  const f = draftFixture();
  f.put("franchises", "other-franchise", { ownerId: "other-owner" });
  f.put("teams", "other-team", {
    seasonId: "season",
    franchiseId: "other-franchise",
  });
  f.get("pick2")!.gshlTeamId = "other-team";
  await handler(notifyState)(f.ctx, { seasonId });
  f.get("pick2")!.onClockExpiresAt = Date.now() - 1;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("other-team")!.draftTimeoutStreak, 1);
  assert.equal(f.get("team")!.draftTimeoutStreak, 1);
  f.get("pick3")!.onClockExpiresAt = Date.now() - 1;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("team")!.draftAuto, true);
  assert.equal(f.get("other-team")!.draftAuto, false);
});

void test("stale pick timers cannot act on a later or restarted clock", async () => {
  const f = draftFixture();
  await handler(notifyState)(f.ctx, { seasonId });
  f.get("pick2")!.onClockExpiresAt = Date.now() - 1;
  await handler(notifyState)(f.ctx, {
    seasonId,
    expectedPickId: "pick1",
    expectedClockStartedAt: 1,
  });
  assert.equal(f.get("pick2")!.playerId, undefined);
  await handler(notifyState)(f.ctx, {
    seasonId,
    expectedPickId: "pick2",
    expectedClockStartedAt: 1,
  });
  assert.equal(f.get("pick2")!.playerId, undefined);
});

void test("server auto picks follow the combined ranking rather than raw talent", async () => {
  const f = draftFixture();
  for (let i = 1; i <= 4; i++)
    Object.assign(f.get("player" + i)!, {
      yahooDraftRk: 100,
      dailyFaceoffRk: 100,
      nhlRk: 100,
    });
  Object.assign(f.get("player2")!, {
    overallRating: null,
    yahooDraftRk: 1,
    dailyFaceoffRk: 1,
    nhlRk: 1,
  });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, "player2");
});

for (const mode of ["timeout", "auto"] as const) {
  void test(`${mode} selects the fifth-best eligible player after exclusions`, async () => {
    const f = draftFixture(mode === "auto" ? Date.now() - 1000 : undefined);
    for (let rank = 1; rank <= 8; rank++) {
      f.put("players", "player" + rank, {
        isActive: true,
        fullName: "Player " + rank,
        nhlPos: ["C"],
        overallRk: rank,
        yahooDraftRk: rank,
        dailyFaceoffRk: rank,
        nhlRk: rank,
      });
    }
    f.put("contracts", "contract", {
      playerId: "player1",
      ownerId: "other-owner",
      startDate: 0,
      expiryDate: Date.now() + 86400000,
    });
    f.get("pick4")!.playerId = "player2";
    f.get("pick4")!.isSigning = true;
    if (mode === "auto")
      await handler(setTeamMode)(f.ctx, { teamId, auto: true });
    await handler(notifyState)(f.ctx, { seasonId });
    assert.equal(f.get("pick1")!.playerId, "player7");
  });
}

void test("server auto picks account for the contracted roster using the same composite", async () => {
  const f = draftFixture();
  for (let i = 1; i <= 4; i++) {
    const rank = i === 4 ? 200 : i;
    Object.assign(f.get("player" + i)!, {
      overallRk: rank,
      yahooDraftRk: rank,
      dailyFaceoffRk: rank,
      nhlRk: rank,
    });
  }
  f.get("player3")!.nhlPos = ["RW"];
  f.put("contracts", "contract", {
    playerId: "player1",
    ownerId: "owner",
    startDate: 0,
    expiryDate: Date.now() + 86400000,
  });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.get("pick1")!.playerId, "player3");
});

for (const [fromRound, toRound, minutes] of [
  [4, 5, 3],
  [6, 7, 2],
] as const) {
  void test(`advancing into round ${toRound} and undoing its pick both use ${minutes} minutes`, async () => {
    const f = draftFixture(Date.now() - 1000);
    for (let i = 1; i <= 4; i++) f.get("pick" + i)!.round = fromRound + i - 1;
    await handler(submitPick)(f.ctx, {
      seasonId,
      pickId: "pick1",
      playerId: "player1",
    });
    assert.equal(
      Number(f.get("pick2")!.onClockExpiresAt) -
        Number(f.get("pick2")!.onClockStartedAt),
      minutes * 60000,
    );
    await handler(submitPick)(f.ctx, {
      seasonId,
      pickId: "pick2",
      playerId: "player2",
    });
    f.get("user")!.role = "commissioner";
    await handler(undoPick)(f.ctx, { seasonId, pickId: "pick2" });
    assert.equal(
      Number(f.get("pick2")!.onClockExpiresAt) -
        Number(f.get("pick2")!.onClockStartedAt),
      minutes * 60000,
    );
    f.get("pick2")!.onClockExpiresAt = Date.now() - 1;
    await handler(notifyState)(f.ctx, { seasonId });
    assert.ok(f.get("pick2")!.playerId);
  });
}

function correctionFixture() {
  const f = draftFixture();
  f.get("user")!.role = "commissioner";
  f.put("teams", "other-team", {
    seasonId: "season",
    franchiseId: "other-franchise",
  });
  f.put("franchises", "other-franchise", {
    ownerId: "other-owner",
    name: "Other team",
  });
  for (let i = 1; i <= 4; i++) f.get("pick" + i)!.playerId = "player" + i;
  f.get("pick2")!.gshlTeamId = "other-team";
  function edit(id: string, changes: Partial<Doc<"draftPicks">> = {}) {
    const row = f.get(id) as unknown as Doc<"draftPicks">;
    const snapshot = draftCorrectionSnapshot(row);
    return {
      pickId: row._id,
      expectedVersion: draftCorrectionVersion(row),
      changes: {
        ...snapshot,
        gshlTeamId: row.gshlTeamId!,
        round: Number(row.round),
        pick: Number(row.pick),
        ...changes,
      },
    };
  }
  return { ...f, edit };
}

void test("completed pick swaps preserve team selections, rosters, contracts and clocks, with an audit per pick", async () => {
  const f = correctionFixture();
  f.put("contracts", "contract", { playerId: "player1", ownerId: "owner" });
  f.get("player1")!.ownerId = "owner";
  f.get("pick1")!.onClockEndedAt = 123;
  const roster = JSON.stringify([...f.rows("players").values()]);
  const contracts = JSON.stringify([...f.rows("contracts").values()]);
  await handler(correctPicks)(f.ctx, {
    seasonId,
    reason: "Correct allocation",
    edits: [
      f.edit("pick1", {
        gshlTeamId: "other-team" as Id<"teams">,
        playerId: "player2" as Id<"players">,
      }),
      f.edit("pick2", {
        gshlTeamId: "team" as Id<"teams">,
        playerId: "player1" as Id<"players">,
      }),
    ],
  });
  assert.equal(f.get("pick1")!.gshlTeamId, "other-team");
  assert.equal(f.get("pick1")!.playerId, "player2");
  assert.equal(f.get("pick2")!.gshlTeamId, "team");
  assert.equal(f.get("pick2")!.playerId, "player1");
  assert.equal(f.get("pick1")!.onClockEndedAt, 123);
  assert.equal(JSON.stringify([...f.rows("players").values()]), roster);
  assert.equal(JSON.stringify([...f.rows("contracts").values()]), contracts);
  assert.equal(f.rows("draftPickCorrections").size, 2);
  const audit = [...f.rows("draftPickCorrections").values()][0]!;
  assert.equal(audit.userId, "user");
  assert.equal(audit.reason, "Correct allocation");
  assert.match(String(audit.before), /player1/);
  assert.match(String(audit.after), /player2/);
  assert.equal(f.scheduled.length, 0);
});

void test("completed pick ownership can be corrected without moving players or contracts", async () => {
  const f = correctionFixture();
  f.put("contracts", "contract", { playerId: "player1", ownerId: "owner" });
  f.get("player1")!.ownerId = "owner";
  f.get("pick1")!.onClockEndedAt = 123;
  const roster = JSON.stringify([...f.rows("players").values()]);
  const contracts = JSON.stringify([...f.rows("contracts").values()]);
  const result = await handler(correctPicks)(f.ctx, {
    seasonId,
    reason: "Repair pick ownership only",
    edits: [f.edit("pick1", { gshlTeamId: "other-team" as Id<"teams"> })],
  });
  assert.deepEqual(result, { correctedCount: 1 });
  assert.equal(f.get("pick1")!.gshlTeamId, "other-team");
  assert.equal(f.get("pick1")!.playerId, "player1");
  assert.equal(f.get("pick1")!.onClockEndedAt, 123);
  assert.equal(JSON.stringify([...f.rows("players").values()]), roster);
  assert.equal(JSON.stringify([...f.rows("contracts").values()]), contracts);
  const audits = [...f.rows("draftPickCorrections").values()];
  assert.equal(audits.length, 1);
  assert.match(String(audits[0]!.before), /"gshlTeamId":"team"/);
  assert.match(String(audits[0]!.after), /"gshlTeamId":"other-team"/);
  assert.equal(f.scheduled.length, 0);
});

void test("round and pick swaps validate the final batch", async () => {
  const f = correctionFixture();
  await handler(correctPicks)(f.ctx, {
    seasonId,
    reason: "Correct order",
    edits: [f.edit("pick1", { round: 2 }), f.edit("pick2", { round: 1 })],
  });
  assert.equal(f.get("pick1")!.round, 2);
  assert.equal(f.get("pick2")!.round, 1);
});

void test("correction reads and writes reject owners, viewers, inactive and anonymous users", async () => {
  for (const role of ["owner", "viewer", "inactive", "anonymous"]) {
    const f = correctionFixture();
    if (role === "anonymous") f.signIn(null);
    else if (role === "inactive") f.get("user")!.status = "inactive";
    else f.get("user")!.role = role;
    await assert.rejects(
      handler(adminPicks)(f.ctx, { seasonId }),
      /Forbidden|Unauthenticated/,
    );
    await assert.rejects(
      handler(correctionHistory)(f.ctx, {
        pickId: "pick1",
      }),
      /Forbidden|Unauthenticated/,
    );
    await assert.rejects(
      handler(correctPicks)(f.ctx, {
        seasonId,
        reason: "Fix",
        edits: [f.edit("pick1", { isTraded: true })],
      }),
      /Forbidden|Unauthenticated/,
    );
    assert.equal(f.rows("draftPickCorrections").size, 0);
  }
});

void test("invalid batches fail before any write, including when a later edit is stale", async () => {
  for (const scenario of [
    "team",
    "slot",
    "player",
    "reopen",
    "stale",
    "reason",
    "number",
    "live",
    "duplicate",
    "season",
  ] as const) {
    const f = correctionFixture();
    let edits = [
      f.edit("pick1", { isTraded: true }),
      f.edit("pick2", { isTraded: true }),
    ];
    let reason = "Correction";
    if (scenario === "team") {
      f.get("other-team")!.seasonId = "other-season";
    }
    if (scenario === "slot") edits[1]!.changes.round = 1;
    if (scenario === "player")
      edits[1]!.changes.playerId = "player1" as Id<"players">;
    if (scenario === "reopen") edits[1]!.changes.playerId = null;
    if (scenario === "stale") f.get("pick2")!.updatedAt = 999;
    if (scenario === "reason") reason = " ";
    if (scenario === "number") edits[1]!.changes.round = 1.5;
    if (scenario === "live") f.get("pick4")!.playerId = null;
    if (scenario === "duplicate") edits = [edits[0]!, edits[0]!];
    if (scenario === "season") f.get("pick2")!.seasonId = "other-season";
    const before = JSON.stringify([...f.rows("draftPicks").values()]);
    await assert.rejects(
      handler(correctPicks)(f.ctx, { seasonId, reason, edits }),
      /./,
      scenario,
    );
    assert.equal(
      JSON.stringify([...f.rows("draftPicks").values()]),
      before,
      scenario,
    );
    assert.equal(f.rows("draftPickCorrections").size, 0, scenario);
  }
});

void test("draft and undo rebuild the union roster without reassigning conflicting memberships", async () => {
  const f = draftFixture(Date.now() - 1000);
  f.put("authUsers", "user", { status: "active", role: "commissioner" });
  f.put("players", "ownedElsewhere", {
    ownerId: "owner",
    gshlTeamId: "otherTeam",
    isActive: true,
    nhlPos: ["D"],
    overallRating: null,
    lineupPos: "IR",
  });
  f.put("players", "teamOnly", {
    ownerId: "otherOwner",
    gshlTeamId: "team",
    isActive: true,
    nhlPos: ["G"],
    overallRating: 75,
  });
  f.put("players", "inactive", {
    ownerId: "owner",
    gshlTeamId: "team",
    isActive: false,
    nhlPos: ["C"],
    lineupPos: "IRplus",
  });
  await handler(submitPick)(f.ctx, {
    seasonId,
    pickId: "pick1",
    playerId: "player1",
  });
  assert.equal(f.get("player1")!.lineupPos, "C");
  assert.equal(f.get("teamOnly")!.lineupPos, "G");
  assert.equal(f.get("ownedElsewhere")!.lineupPos, "IR");
  await handler(undoPick)(f.ctx, {
    seasonId,
    pickId: "pick1",
  });
  assert.equal(f.get("player1")!.ownerId, null);
  assert.equal(f.get("player1")!.gshlTeamId, undefined);
  assert.equal(f.get("player1")!.lineupPos, null);
  assert.equal(f.get("ownedElsewhere")!.gshlTeamId, "otherTeam");
  assert.equal(f.get("teamOnly")!.ownerId, "otherOwner");
  assert.equal(f.get("teamOnly")!.lineupPos, "G");
  assert.equal(f.get("inactive")!.updatedAt, undefined);
});

void test("correcting a completed draft republishes pick merits, Calder and GM together", async () => {
  const f = correctionFixture();
  Object.assign(f.get("season")!, {
    year: 2026,
    startDate: Date.UTC(2025, 9, 1),
    endDate: Date.UTC(2026, 3, 19),
  });
  for (let i = 1; i <= 4; i++) f.get("pick" + i)!.pick = i;
  for (const id of ["team", "other-team"])
    f.put("teamSeasonStatLines", "stats-" + id, {
      seasonId,
      gshlTeamId: id,
      seasonType: "RS",
      performanceRating: 65,
      calderRating: 50,
      GMOYRating: 60,
    });
  for (let i = 1; i <= 4; i++)
    f.put("playerTotalStatLines", "total" + i, {
      seasonId,
      seasonType: "RS",
      playerId: "player" + i,
      Rating: i === 1 ? 100 : 0,
      ratingVersion: "gshl-category-impact-v3",
    });
  f.put("playerSplitStatLines", "split", {
    seasonId,
    seasonType: "RS",
    gshlTeamId: "team",
    playerId: "player1",
    Rating: 0,
    ratingVersion: "gshl-category-impact-v3",
  });
  await handler(correctPicks)(f.ctx, {
    seasonId,
    reason: "Correct players",
    edits: [
      f.edit("pick1", { playerId: "player2" as Id<"players"> }),
      f.edit("pick2", { playerId: "player1" as Id<"players"> }),
    ],
  });
  const winner = f.get("stats-other-team")!;
  assert.equal(winner.calderRk, 1);
  assert.equal(winner.GMOYRk, 1);
  assert.equal(
    winner.GMOYRating,
    60 + 0.17 * (Number(winner.calderRating) - 50),
  );
  assert.match(String(winner.draftMeritSnapshot), /player1/);
});
void test("live state sends pick IDs without repeating team or player objects", async () => {
  const f = correctionFixture();
  const result = (await handler(state)(f.ctx, { seasonId })) as {
    picks: Record<string, unknown>[];
  };
  assert.equal(result.picks[0]?.playerId, "player1");
  assert(!("team" in result.picks[0]) && !("player" in result.picks[0]));
});

void test("pre-draft reminder freezes once per cutoff and omits signed players", async () => {
  const f = fixture();
  const start = Date.now() + 600000;
  f.put("seasons", "season", {
    name: "Draft",
    year: 2029,
    draftStartAt: start,
    startDate: start + 86400000,
  });
  f.put("draftPicks", "pick", { seasonId, round: 1, pick: 1 });
  f.put("draftPicks", "signed", {
    seasonId,
    round: 2,
    pick: 2,
    isSigning: true,
    playerId: "b",
  });
  for (const id of ["a", "b", "c"])
    f.put("players", id, {
      fullName: id,
      isActive: true,
      overallRating: 70,
      posGroup: "F",
      overallRk: id === "a" ? 1 : 2,
    });
  await handler(notifyState)(f.ctx, { seasonId });
  f.get("a")!.overallRk = 99;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.rows("rankingSnapshots").size, 1);
  const rows = [{ playerId: "a" }, { playerId: "b" }];
  const frozen = await withFrozenDraft(f.ctx.db, seasonId, start, rows);
  assert.equal(frozen[0]?.frozenDraft?.rank, 1);
  assert.ok(frozen[0]?.frozenDraft?.impact);
  assert.equal(frozen[1]?.frozenDraft, undefined);
  assert.deepEqual(
    await withFrozenDraft(f.ctx.db, seasonId, start + 1, rows),
    rows,
  );
});

void test("completed draft shows frozen grades only until the regular season begins", async () => {
  const f = correctionFixture(),
    season = f.get("season")!;
  for (let i = 1; i <= 4; i++) f.get("pick" + i)!.pick = i;
  const start = Date.now() - 50000;
  Object.assign(season, {
    year: 2029,
    draftStartAt: start,
    startDate: Date.now() + 86400000,
  });
  f.put("rankingSnapshots", "board", {
    key: "draft-v1:season:" + start,
    publishedAt: start - 1000,
    payload: {
      rankings: [
        { strength: 1 },
        ...[1, 2, 3, 4].map((i) => ["player" + i, i, 80 - i * 10, "F"]),
      ],
    },
  });
  const getState = async () =>
    (await handler(state)(f.ctx, { seasonId })) as {
      teams: { draftDay?: number; capitalRating?: number }[];
    };
  const result = await getState();
  assert.ok(
    result.teams.every((t) => t.draftDay != null && t.capitalRating != null),
  );
  assert.ok(!JSON.stringify(result).includes("rankings"));
  season.startDate = Date.now() - 1000;
  assert.ok((await getState()).teams.every((t) => t.draftDay == null));
});

function backfillFixture(count = 2) {
  const f = fixture();
  f.put("seasons", "season", {
    year: 2026,
    startDate: Date.UTC(2025, 9, 1),
    endDate: Date.UTC(2026, 3, 19),
  });
  for (let i = 0; i < count; i++) {
    const gshlTeamId = "t" + i,
      playerId = "p" + i;
    f.put("teams", gshlTeamId, { seasonId });
    f.put("teamSeasonStatLines", "s" + i, {
      seasonId,
      seasonType: "RS",
      gshlTeamId,
      performanceRating: 65,
      calderRating: 50,
      GMOYRating: 60,
      hartRating: 55,
    });
    f.put("draftPicks", "d" + i, {
      seasonId,
      gshlTeamId,
      playerId,
      pick: i + 1,
      round: 1,
      isSigning: false,
    });
    const impact = {
      seasonId,
      seasonType: "RS",
      playerId,
      Rating: 10 + i,
      ratingVersion: "gshl-category-impact-v3",
    };
    f.put("playerTotalStatLines", "total" + i, impact);
    f.put("playerSplitStatLines", "split" + i, { ...impact, gshlTeamId });
  }
  return f;
}
void test("a reviewed season larger than a maintenance batch commits once and can be retried", async () => {
  const f = backfillFixture(30);
  f.put("performanceSnapshots", "cache", {
    seasonId,
    table: "teamSeasonStatLines",
    status: "ready",
  });
  const plan = await previewDraftSeason(f.ctx.db, seasonId);
  assert.ok(plan && !("skipped" in plan));
  assert.equal(plan.patches.length, 30);
  assert.equal(plan.picks.length, 30);
  assert.ok(plan.picks.every((p) => Number.isFinite(p.individualRating)));
  assert.equal(f.get("s0")!.draftMeritSnapshot, undefined);
  assert.equal(await applyDraftSeason(f.ctx.db, seasonId, plan.revision), 30);
  for (const p of plan.patches) {
    assert.equal(f.get(p.id)!.hartRating, 55);
    for (const [k, v] of Object.entries(p.data))
      assert.equal(f.get(p.id)![k], v);
  }
  assert.equal(f.get("cache")!.status, "idle");
  assert.equal(await applyDraftSeason(f.ctx.db, seasonId, plan.revision), 0);
  f.get("total1")!.updatedAt = Date.now();
  await assert.rejects(
    applyDraftSeason(f.ctx.db, seasonId, plan.revision),
    /source changed/,
  );
});
void test("stale sources abort before the first season write", async () => {
  for (const [id, change] of [
    ["s1", { GMOYRating: 48 }],
    ["total1", { Rating: 999 }],
    ["split1", { Rating: -4 }],
    ["d1", { gshlTeamId: "t0" }],
  ] as const) {
    const f = backfillFixture();
    const review = await previewDraftSeason(f.ctx.db, seasonId);
    assert.ok(review && !("skipped" in review));
    Object.assign(f.get(id)!, change);
    await assert.rejects(
      applyDraftSeason(f.ctx.db, seasonId, review.revision),
      /source changed/,
    );
    assert.equal(f.get("s0")!.draftMeritSnapshot, undefined);
  }
});
void test("publication rejects incomplete membership, empty or corrupt feeds and unresolved slots", async () => {
  for (const corrupt of [
    (f: ReturnType<typeof backfillFixture>) =>
      f.put("teams", "extra", { seasonId }),
    (f: ReturnType<typeof backfillFixture>) =>
      f.rows("playerTotalStatLines").clear(),
    (f: ReturnType<typeof backfillFixture>) =>
      f.rows("playerSplitStatLines").clear(),
    (f: ReturnType<typeof backfillFixture>) =>
      f.put("playerTotalStatLines", "duplicate", f.get("total1")!),
    (f: ReturnType<typeof backfillFixture>) =>
      f.put("playerSplitStatLines", "duplicate", f.get("split1")!),
    (f: ReturnType<typeof backfillFixture>) =>
      Object.assign(f.get("split1")!, {
        ratingVersion: "gshl-category-impact-v3-market-v1",
      }),
    (f: ReturnType<typeof backfillFixture>) =>
      Object.assign(f.get("total1")!, { Rating: null }),
    (f: ReturnType<typeof backfillFixture>) =>
      Object.assign(f.get("d1")!, { pick: 1 }),
    (f: ReturnType<typeof backfillFixture>) =>
      Object.assign(f.get("d1")!, { playerId: "p0" }),
    (f: ReturnType<typeof backfillFixture>) =>
      Object.assign(f.get("d1")!, { playerId: null }),
  ]) {
    const f = backfillFixture();
    corrupt(f);
    await assert.rejects(
      previewDraftSeason(f.ctx.db, seasonId),
      /membership|impact|selection/i,
    );
  }
  const f = backfillFixture();
  f.rows("playerTotalStatLines").delete("total0");
  f.rows("playerSplitStatLines").delete("split0");
  assert.ok(await previewDraftSeason(f.ctx.db, seasonId));
});

void test("routine team scoring reads membership and compact draft rows together", async () => {
  const f = backfillFixture();
  f.get("d0")!.updatedAt = Date.now();
  const { teamIds, picks } = await teamDraftInputs(f.ctx.db, seasonId);
  assert.deepEqual(teamIds, ["t0", "t1"]);
  assert.equal(picks.length, 2);
  assert.equal(picks[0]!.id, "d0");
  assert.ok(!("updatedAt" in picks[0]!));
});

void test("the reminder waits for the full order and freezes supported goalie impact", async () => {
  const f = fixture();
  const start = Date.now() + 600000;
  f.put("seasons", "season", {
    name: "Draft",
    year: 2029,
    draftStartAt: start,
    startDate: start + 86400000,
  });
  f.put("draftPicks", "one", { seasonId, round: 1, pick: 1, isSigning: false });
  f.put("draftPicks", "two", {
    seasonId,
    round: 1,
    pick: null,
    isSigning: false,
  });
  f.put("players", "g", {
    isActive: true,
    fullName: "Goalie",
    overallRating: 90,
    posGroup: "G",
    overallRk: 1,
    yahooDraftRk: 2,
  });
  f.put("players", "a", {
    isActive: true,
    fullName: "A",
    overallRating: 70,
    posGroup: "F",
    overallRk: null,
    yahooDraftRk: 1,
  });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(f.rows("rankingSnapshots").size, 0);
  f.get("two")!.pick = 2;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal(
    f.scheduled.filter((args) => Array.isArray(args) && args[0] === start)
      .length,
    1,
  );
  const [goalie] = await withFrozenDraft(f.ctx.db, seasonId, start, [
    { playerId: "g" },
  ]);
  assert.equal(goalie?.frozenDraft?.rank, 1);
  assert.equal(goalie?.frozenDraft?.impact, 74.5);
});

void test("provisional backfill invalidates a stale plan and restores neutral GM credit", async () => {
  const f = backfillFixture();
  const now = Date.now(),
    day = 86400000;
  const start = Date.parse(new Date(now - 60 * day).toISOString().slice(0, 10));
  Object.assign(f.get("season")!, {
    startDate: start,
    endDate: start + 150 * day,
  });
  f.put("weeks", "rs", {
    seasonId,
    weekType: "RS",
    startDate: start,
    endDate: start + 99 * day,
    gameDays: 100,
  });
  for (const i of [0, 1])
    Object.assign(f.get("s" + i)!, { days: 10, calderRating: 70 });
  const plan = await previewDraftSeason(f.ctx.db, seasonId);
  assert.ok(plan && !("skipped" in plan));
  assert.equal(plan.progress, 0.1);
  assert.ok(
    plan.picks.every((p) => p.pickRating == null && p.individualRating == null),
  );
  assert.equal(await applyDraftSeason(f.ctx.db, seasonId, plan.revision), 2);
  assert.equal(f.get("s0")!.GMOYRating, 60 - 0.17 * 20);
  assert.equal(f.get("s0")!.calderRk, null);
  assert.equal(await applyDraftSeason(f.ctx.db, seasonId, plan.revision), 0);
  for (const i of [0, 1]) f.get("s" + i)!.days = 50;
  await assert.rejects(
    applyDraftSeason(f.ctx.db, seasonId, plan.revision),
    /source changed/,
  );
  const mid = await previewDraftSeason(f.ctx.db, seasonId);
  assert.ok(mid && !("skipped" in mid));
  assert.equal(mid.progress, 0.5);
  assert.ok(mid.picks.every((p) => p.individualRating != null));
  assert.equal(await applyDraftSeason(f.ctx.db, seasonId, mid.revision), 2);
  assert.equal(
    f.get("s0")!.GMOYRating,
    60 - 0.17 * 20 + 0.17 * (Number(f.get("s0")!.calderRating) - 50),
  );
});

void test("undoing the final pick restores clock processing after completion", async () => {
  const f = draftFixture(Date.now() - 1000);
  for (let i = 2; i <= 4; i++) f.rows("draftPicks").delete("pick" + i);
  await handler(submitPick)(f.ctx, {
    seasonId,
    pickId: "pick1",
    playerId: "player1",
  });
  await handler(notifyState)(f.ctx, { seasonId });
  assert.equal((f.get("season")!.draftWatch as { status: string }).status, "complete");
  f.get("user")!.role = "commissioner";
  await handler(undoPick)(f.ctx, { seasonId, pickId: "pick1" });
  assert.equal(f.get("season")!.draftWatch, undefined);
  const before = f.scheduled.length;
  await handler(notifyState)(f.ctx, { seasonId });
  assert.ok(f.scheduled.length > before);
});

void test("frozen class strength, alternatives and Calder results match offline replay", async () => {
  const f = fixture();
  const start = Date.UTC(2027, 8, 1);
  const picks = ["a", "b", "c", "d"].map((playerId, i) => ({
    id: "pick" + i,
    seasonId,
    playerId,
    gshlTeamId: i % 2 ? "y" : "x",
    round: 1,
    pick: i + 1,
    isSigning: false,
  }));
  const stats = picks.map((p, i) => ({
    ...p,
    seasonType: "RS",
    Rating: [60, 20, -5, 40][i]!,
    ratingVersion: MARKET_RATING_VERSION,
  }));
  const snapshot = {
    key: draftBoardKey(seasonId, start),
    publishedAt: start - 1000,
    payload: {
      rankings: [
        { strength: 1.1, benchmarkVersion: DRAFT_BENCHMARK_VERSION },
        ["a", 2, 50, "F"],
        ["b", 3, 45, "D"],
        ["c", 4, null, "G"],
        ["d", 1, 65, "F"],
        ["undrafted", 5, 32, "D"],
      ],
    },
  };
  f.put("rankingSnapshots", "board", snapshot);
  const frozen = await withFrozenDraft(f.ctx.db, seasonId, start, picks);
  assert.equal(frozen[1]!.frozenDraft?.alternativeGap, 13);
  const live = scoreDraftPicks(frozen, stats, stats, new Map(), 2, 2028);
  const teams = teamDraftGrades(live);
  const source = {
    fetchedAt: "2028-06-01",
    seasonRows: [
      { id: seasonId, year: 2028, draftStartAt: start, endDate: "2028-04-30" },
    ],
    teamSeasonRows: stats.slice(0, 2),
    draftPickRows: picks,
    playerTotalRows: stats,
    playerSplitRows: stats,
    playerNhlRows: [],
    forecastSnapshots: [snapshot],
  };
  const replay = buildDraftDataset(source).seasons[0]!;
  assert.deepEqual(
    replay.selections.map((p) => p.grade),
    live.map((p) => p.grade),
  );
  for (const t of replay.teams) {
    const actual = teams.get(t.teamId)!;
    assert.equal(t.rating, actual.score);
    assert.deepEqual(t.components, actual.components);
    assert.deepEqual(t.classReview, actual.review);
  }
  const flat = buildDraftDataset({
    ...source,
    forecastSnapshots: [],
    forecastRows: snapshot.payload.rankings.slice(1).map((row) => {
      if (!Array.isArray(row)) throw Error("Expected player");
      const [playerId, rank, projectedImpact, posGroup] = row;
      return {
        seasonId,
        playerId,
        rank,
        projectedImpact,
        posGroup,
        strength: 1.1,
        capturedAt: start - 1000,
      };
    }),
  });
  assert.deepEqual(flat.seasons[0], replay);
  snapshot.payload.rankings[0] = {
    strength: 1,
    benchmarkVersion: DRAFT_BENCHMARK_VERSION,
  };
  const neutral = buildDraftDataset(source).seasons[0]!;
  assert.notEqual(
    neutral.selections[0]!.grade!.expected,
    replay.selections[0]!.grade!.expected,
  );
});
