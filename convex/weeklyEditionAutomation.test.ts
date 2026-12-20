import assert from "node:assert/strict";
import { test } from "node:test";
import { ConvexError } from "convex/values";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";
import {
  scanDueMilestones,
  transitionAutomaticEdition,
  prepareAiGeneration,
  completeWeeklyRefresh,
} from "./weeklyEditions";
import type { WeeklyEditionFactPacket } from "../src/lib/types";

void test("manual preseason selection covers that season, not the following draft", async () => {
  const f = mutationFixture();
  for (const [id, year] of [
    ["previous", 2026],
    ["selected", 2027],
    ["next", 2028],
  ] as const) {
    f.put("seasons", id, {
      name: `${year - 1}-${year}`,
      year,
      startDate: Date.parse(`${year - 1}-10-01`),
      endDate: Date.parse(`${year}-04-15`),
      draftStartAt: `${year - 1}-09-20`,
      categories: [],
    });
    f.put("weeks", `${id}:week`, {
      seasonId: id,
      weekNum: id === "previous" ? 25 : 1,
      startDate: id === "previous" ? "2026-04-08" : `${year - 1}-10-01`,
      endDate: id === "previous" ? "2026-04-15" : `${year - 1}-10-07`,
    });
    f.put("teams", `${id}:team`, {
      seasonId: id,
      franchiseId: "club",
      confId: "conference",
    });
    f.put("draftPicks", `${id}:pick`, {
      seasonId: id,
      gshlTeamId: `${id}:team`,
      round: 1,
      pick: 1,
      isSigning: false,
      ...(id === "selected" ? { playerId: "player" } : {}),
    });
  }
  f.put("franchises", "club", {
    ownerId: "owner",
    name: "Selected club",
    abbr: "SC",
  });
  f.put("players", "player", { fullName: "Drafted player", nhlPos: ["C"] });
  f.put("contracts", "contract", {
    ownerId: "owner",
    playerId: "player",
    seasonId: "previous",
    contractLength: 1,
    startDate: Date.parse("2026-10-01"),
    expiryDate: Date.parse("2027-04-15"),
  });
  const args = {
    seasonId: "selected",
    weekId: "selected:week",
    issueType: "preseason",
    seasonSelection: "edition",
  };
  const prepared = (await invokeMutation(prepareAiGeneration, f.ctx, args)) as {
    seasonId: string;
    weekId: string;
    facts: WeeklyEditionFactPacket;
  };
  assert.equal(prepared.seasonId, "previous");
  assert.equal(prepared.weekId, "previous:week");
  assert.equal(prepared.facts.research?.analysisSeasonId, "selected");
  assert.equal(f.rows("weeklyEditions").length, 0);
  const automatic = (await invokeMutation(prepareAiGeneration, f.ctx, {
    seasonId: "previous",
    weekId: "previous:week",
    issueType: "preseason",
  })) as { facts: WeeklyEditionFactPacket };
  assert.deepEqual(prepared.facts, automatic.facts);
  f.put("draftPicks", "selected:pick", {
    seasonId: "selected",
    isSigning: false,
  });
  await assert.rejects(
    invokeMutation(prepareAiGeneration, f.ctx, args),
    (error: unknown) => {
      assert.ok(error instanceof ConvexError);
      assert.match(String(error.data), /2026-2027 draft is not complete/);
      return true;
    },
  );
});

function fixture() {
  const f = mutationFixture();
  f.put("seasons", "s", {
    name: "Current season",
    year: 2025,
    isActive: true,
    startDate: "2025-10-01",
    endDate: "2099-04-01",
    categories: ["G", "A"],
  });
  f.put("weeks", "w", {
    seasonId: "s",
    weekNum: 1,
    startDate: "2025-10-01",
    endDate: "2025-10-07",
    weeklyRefreshCompletedAt: 1,
  });
  f.put("weeks", "future", {
    seasonId: "s",
    weekNum: 2,
    startDate: "2099-10-08",
    endDate: "2099-10-14",
  });
  f.put("matchups", "unfinished", {
    seasonId: "s",
    weekId: "w",
    isComplete: true,
  });
  return f;
}

void test("template scanner does not rebuild existing milestones", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2025-10-16T12:00:00Z"),
  });
  const prior = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const f = fixture();
    f.put("weeks", "future", {
      seasonId: "s",
      weekNum: 2,
      endDate: "2025-10-14",
    });
    for (const issueType of [
      "final_recap",
      "resigning_outlook",
      "offseason_market",
      "pre_draft",
      "preseason",
    ]) {
      f.put("weeklyEditions", issueType, {
        seasonId: "s",
        editionKey: `milestone:${issueType}`,
        status: "published",
      });
    }
    const originalQuery = f.ctx.db.query.bind(f.ctx.db);
    let sourceReads = 0;
    f.ctx.db.query = ((table: Parameters<typeof originalQuery>[0]) => {
      if (!["seasons", "weeks", "weeklyEditions"].includes(table))
        sourceReads++;
      return originalQuery(table);
    }) as typeof f.ctx.db.query;
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(
      sourceReads,
      0,
      "existing milestones must not reload their source data",
    );
  } finally {
    if (prior !== undefined) process.env.OPENAI_API_KEY = prior;
  }
});

void test("weekly scanner catches a missed refreshed week when a newer week has ended", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2025-10-16T12:00:00Z"),
  });
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    f.put("weeks", "newer", {
      seasonId: "s",
      weekNum: 2,
      startDate: "2025-10-08",
      endDate: "2025-10-14",
    });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.deepEqual(
      f.rows("weeklyEditionGenerationJobs").map((job) => job.weekId),
      ["w"],
    );
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 1);
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("final recap waits for the final week's refresh and finalized matchups", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2025-10-09T12:00:00Z"),
  });
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    await f.ctx.db.delete("future" as never);
    await f.ctx.db.patch("w" as never, { weeklyRefreshCompletedAt: undefined });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 0);
    await f.ctx.db.patch("w" as never, { weeklyRefreshCompletedAt: 1 });
    await f.ctx.db.patch("unfinished" as never, { isComplete: false });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 0);
    await f.ctx.db.patch("unfinished" as never, { isComplete: true });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(
      f.rows("weeklyEditionGenerationJobs")[0]?.issueType,
      "final_recap",
    );
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("weekly scanner waits for power/standings handoff even after matchup finalization", async () => {
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    await f.ctx.db.patch("w" as never, { weeklyRefreshCompletedAt: undefined });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 0);
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("calendar-current season publishes despite a stale inactive flag", async () => {
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    await f.ctx.db.patch("s" as never, { isActive: false });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 1);
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("operator handoff enforces authorization, readiness, preview and idempotent publication", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-11-16T17:00:00Z"),
  });
  const previousSecret = process.env.CONVEX_SERVER_SECRET;
  const previousKey = process.env.OPENAI_API_KEY;
  process.env.CONVEX_SERVER_SECRET = "test-only";
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    await f.ctx.db.patch("w" as never, { weeklyRefreshCompletedAt: undefined });
    const args = {
      serverSecret: "test-only",
      seasonId: "s",
      weekId: "w",
      apply: true,
    };
    await invokeMutation(completeWeeklyRefresh, f.ctx, {
      ...args,
      apply: false,
      preflight: true,
    });
    assert.equal(f.scheduled.length, 0);
    await assert.rejects(
      invokeMutation(completeWeeklyRefresh, f.ctx, {
        ...args,
        serverSecret: "wrong",
      }),
      /Unauthorized/,
    );
    await assert.rejects(
      invokeMutation(completeWeeklyRefresh, f.ctx, args),
      /not ready/,
    );
    assert.equal(
      f.rows("weeks").find((row) => row._id === "w")!.weeklyRefreshCompletedAt,
      undefined,
    );
    f.put("teams", "t", { seasonId: "s" });
    f.put("teamWeekStatLines", "power", {
      seasonId: "s",
      weekId: "future",
      gshlTeamId: "t",
      powerRk: 1,
    });
    f.put("teamSeasonStatLines", "standings", {
      seasonId: "s",
      gshlTeamId: "t",
      overallRk: 1,
    });
    await invokeMutation(completeWeeklyRefresh, f.ctx, {
      ...args,
      apply: false,
    });
    f.put("teamWeekStatLines", "duplicate-power", {
      seasonId: "s",
      weekId: "future",
      gshlTeamId: "t",
      powerRk: 1,
    });
    await assert.rejects(
      invokeMutation(completeWeeklyRefresh, f.ctx, args),
      /not ready/,
    );
    await f.ctx.db.delete("duplicate-power" as never);
    assert.equal(f.scheduled.length, 0);
    assert.equal(
      f.rows("weeks").find((row) => row._id === "w")!.weeklyRefreshCompletedAt,
      undefined,
    );
    t.mock.timers.setTime(Date.parse("2026-11-16T08:00:00Z"));
    await assert.rejects(
      invokeMutation(completeWeeklyRefresh, f.ctx, args),
      /before noon/,
    );
    await invokeMutation(completeWeeklyRefresh, f.ctx, {
      ...args,
      provisional: true,
    });
    assert.equal(f.scheduled.length, 0);
    assert.equal(
      f.rows("weeks").find((row) => row._id === "w")!.weeklyRefreshCompletedAt,
      undefined,
    );
    assert.ok(
      f.rows("weeks").find((row) => row._id === "w")!
        .weeklyProvisionalCompletedAt,
    );
    t.mock.timers.setTime(Date.parse("2026-11-16T17:00:00Z"));
    await invokeMutation(completeWeeklyRefresh, f.ctx, args);
    await invokeMutation(completeWeeklyRefresh, f.ctx, args);
    // Edition, owner ladder, lineup totals and transactions run once each.
    assert.equal(f.scheduled.length, 4);
    assert.equal(
      f.scheduled.filter((job) => Object.keys(job.args).length === 0).length,
      1,
    );
    assert.ok(
      f.rows("weeks").find((row) => row._id === "w")!.weeklyRefreshCompletedAt,
    );
  } finally {
    if (previousSecret === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previousSecret;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

void test("weekly scanner waits for finalized matchups without spending writing retries", async () => {
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    f.put("matchups", "unfinished", {
      seasonId: "s",
      weekId: "w",
      isComplete: false,
    });
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.rows("weeklyEditionGenerationJobs").length, 0);
    assert.equal(f.scheduled.length, 0);
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("automatic scanner leases work and retries exhausted failures after cooldown", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-11-16T17:00:00Z"),
  });
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    await invokeMutation(scanDueMilestones, f.ctx, {});
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 1);
    const job = f.rows("weeklyEditionGenerationJobs")[0]!;
    assert.equal(job.editionKey, "week:w");
    for (let attempt = 1; attempt <= 3; attempt++) {
      assert.ok(
        await invokeMutation(transitionAutomaticEdition, f.ctx, {
          jobId: job._id,
          attempt,
          status: "running",
        }),
      );
      assert.equal(
        await invokeMutation(transitionAutomaticEdition, f.ctx, {
          jobId: job._id,
          attempt,
          status: "running",
        }),
        null,
      );
      await invokeMutation(transitionAutomaticEdition, f.ctx, {
        jobId: job._id,
        attempt,
        status: "failed",
        error: "Source unavailable",
      });
      await invokeMutation(scanDueMilestones, f.ctx, {});
    }
    assert.equal(f.scheduled.length, 3);
    assert.equal(job.status, "failed");
    t.mock.timers.tick(60 * 60_000);
    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 4);
    assert.equal(job.attempts, 4);
    assert.equal(
      await invokeMutation(transitionAutomaticEdition, f.ctx, {
        jobId: job._id,
        attempt: 1,
        status: "succeeded",
      }),
      null,
    );
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("automatic scanner protects human edits, hidden issues, and AI editions", async () => {
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    for (const overrides of [
      { editedBy: "commissioner" },
      { status: "hidden" },
      { generationMode: "openai" },
      { inactiveSectionIds: ["article_1"] },
    ]) {
      const f = fixture();
      f.put("weeklyEditions", "edition", {
        seasonId: "s",
        editionKey: "week:w",
        generationMode: "template",
        status: "published",
        ...overrides,
      });
      await invokeMutation(scanDueMilestones, f.ctx, {});
      assert.equal(f.scheduled.length, 0);
    }
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("automatic scanner skips an already-succeeded job without reading its edition", async () => {
  const prior = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  try {
    const f = fixture();
    f.put("weeklyEditionGenerationJobs", "job", {
      seasonId: "s",
      weekId: "w",
      editionKey: "week:w",
      issueType: "weekly",
      status: "succeeded",
      attempts: 1,
      leaseUntil: 0,
      updatedAt: Date.now(),
    });
    const originalQuery = f.ctx.db.query.bind(f.ctx.db);
    f.ctx.db.query = ((table: Parameters<typeof originalQuery>[0]) => {
      if (table === "weeklyEditions" || table === "matchups")
        throw new Error("scanner should not read sources for a completed job");
      return originalQuery(table);
    }) as typeof f.ctx.db.query;

    await invokeMutation(scanDueMilestones, f.ctx, {});
    assert.equal(f.scheduled.length, 0);
  } finally {
    if (prior === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prior;
  }
});

void test("AI preparation connects owner history, opponents and dated results without private owner data", async () => {
  const f = fixture();
  f.put("seasons", "old", { name: "Earlier season", year: 2023 });
  f.put("seasons", "gap", { name: "Intervening season", year: 2024 });
  f.put("owners", "owner", {
    firstName: "Returning",
    lastName: "Owner",
    nickName: "Returner",
    email: "private@example.invalid",
    owing: 999,
  });
  f.put("owners", "opponent", { firstName: "Other", lastName: "Owner" });
  f.put("franchises", "f", { ownerId: "owner", name: "Current club" });
  f.put("franchises", "old-f", { ownerId: "owner", name: "Earlier club" });
  f.put("franchises", "other-f", {
    ownerId: "opponent",
    name: "Opponent club",
  });
  f.put("teams", "t", {
    seasonId: "s",
    franchiseId: "f",
    confId: "conference",
  });
  f.put("teams", "other", {
    seasonId: "s",
    franchiseId: "other-f",
    confId: "conference",
  });
  f.put("teams", "old-t", { seasonId: "old", franchiseId: "old-f" });
  f.put("matchups", "m", {
    seasonId: "s",
    weekId: "w",
    homeTeamId: "t",
    awayTeamId: "other",
    homeScore: 6,
    awayScore: 3,
    isComplete: true,
    gameType: "CC",
  });
  f.put("matchups", "next", {
    seasonId: "s",
    weekId: "future",
    homeTeamId: "other",
    awayTeamId: "t",
    homeScore: 99,
    awayScore: 0,
    isComplete: false,
    gameType: "CC",
  });
  f.put("playerWeekStatLines", "pw", {
    seasonId: "s",
    weekId: "w",
    playerId: "p",
    gshlTeamId: "t",
    Rating: 80,
    P: 4,
  });
  for (const team of ["t", "other"])
    f.put("teamWeekStatLines", `stats:${team}`, {
      seasonId: "s",
      weekId: "w",
      gshlTeamId: team,
      Rating: 80,
      G: 5,
      A: 4,
    });
  const prepared = (await invokeMutation(prepareAiGeneration, f.ctx, {
    seasonId: "s",
    weekId: "w",
    issueType: "weekly",
  })) as { facts: WeeklyEditionFactPacket };
  assert.equal(
    prepared.facts.research?.owners.find((owner) => owner.ownerId === "owner")
      ?.status,
    "returning",
  );
  assert.equal(prepared.facts.nextMatchups[0]?.homeTeamId, "other");
  assert.match(
    prepared.facts.editorialCandidates.find((row) => row.id === "form:t")!
      .summary,
    /1 wins, 0 losses/,
  );
  assert.doesNotMatch(
    JSON.stringify(prepared.facts),
    /private@example|owing|"homeScore":99/,
  );
});

void test("weekly recap compares entering ranks with next week's ranks", async () => {
  const f = fixture();
  f.put("franchises", "club", {
    name: "Poo Balances",
    abbr: "PB",
    ownerId: "owner",
  });
  f.put("teams", "t", { seasonId: "s", franchiseId: "club", confId: "c" });
  f.put("playerWeekStatLines", "pw", {
    seasonId: "s",
    weekId: "w",
    playerId: "p",
    gshlTeamId: "t",
  });
  f.put("teamWeekStatLines", "current", {
    seasonId: "s",
    weekId: "w",
    gshlTeamId: "t",
    powerRk: 4,
  });
  f.put("weeks", "previous", {
    seasonId: "s",
    weekNum: 0,
    startDate: "2025-09-24",
    endDate: "2025-09-30",
  });
  f.put("teamWeekStatLines", "old", {
    seasonId: "s",
    weekId: "previous",
    gshlTeamId: "t",
    powerRk: 9,
  });
  f.put("teamWeekStatLines", "next", {
    seasonId: "s",
    weekId: "future",
    gshlTeamId: "t",
    powerRk: 7,
  });
  const prepared = (await invokeMutation(prepareAiGeneration, f.ctx, {
    seasonId: "s",
    weekId: "w",
    issueType: "weekly",
  })) as { facts: WeeklyEditionFactPacket };
  assert.equal(prepared.facts.powerMovers[0]?.previousRank, 4);
  assert.equal(prepared.facts.powerMovers[0]?.currentRank, 7);
  assert.equal(prepared.facts.powerMovers[0]?.rankChange, -3);
  await f.ctx.db.delete("next" as never);
  const missing = (await invokeMutation(prepareAiGeneration, f.ctx, {
    seasonId: "s",
    weekId: "w",
    issueType: "weekly",
  })) as { facts: WeeklyEditionFactPacket };
  assert.deepEqual(missing.facts.powerMovers, []);
});
