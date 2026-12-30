import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  DefaultFunctionArgs,
  RegisteredMutation,
  RegisteredQuery,
} from "convex/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  builderContext,
  builderSeasonHistory,
  createBuilderCalendar,
  updateBuilderCalendar,
  resizeBuilderCalendar,
  publishBuilderSchedule,
  scoreboard,
  weeklySchedule,
} from "./schedule";
import {
  combineScheduleHistory,
  generateSchedule,
} from "../src/lib/utils/features/schedule-builder";
import {
  previewSeasonCalendar,
  resizeSeasonCalendar,
} from "../src/lib/utils/features/season-calendar";

function handler<A extends DefaultFunctionArgs, R>(
  fn: RegisteredMutation<"public", A, R> | RegisteredQuery<"public", A, R>,
) {
  return (
    fn as unknown as {
      _handler: (ctx: MutationCtx, args: A) => Promise<Awaited<R>>;
    }
  )._handler;
}

function fixture() {
  let inserted = 0;
  const tables = new Map<string, Record<string, unknown>[]>();
  const rows = (name: string) => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  };
  const put = (table: string, id: string, value: Record<string, unknown>) =>
    rows(table).push({ _id: id, ...value });
  const get = (id: string) =>
    [...tables.values()].flat().find((r) => r._id === id) ?? null;
  put("authUsers", "user", { role: "commissioner", status: "active" });
  const start = Date.now() + 86400000 * 100;
  put("seasons", "season", { startDate: start, name: "New" });
  put("seasons", "old", { startDate: 100, name: "Old" });
  const teams = Array.from({ length: 14 }, (_, i) => ({
    id: `team${i}`,
    ownerId: `owner${i}`,
    conferenceId: i < 7 ? "A" : "B",
    name: `Team ${i}`,
  }));
  teams.forEach((t, i) => {
    put("franchises", `f${i}`, { ownerId: t.ownerId, name: t.name });
    put("teams", t.id, {
      seasonId: "season",
      confId: t.conferenceId,
      franchiseId: `f${i}`,
    });
    put("franchises", `oldf${i}`, {
      ownerId: t.ownerId,
      name: "Former franchise",
    });
    put("teams", `oldteam${i}`, {
      seasonId: "old",
      confId: t.conferenceId,
      franchiseId: `oldf${i}`,
    });
  });
  for (let i = 1; i <= 21; i++)
    put("weeks", `week${i}`, {
      seasonId: "season",
      weekNum: i,
      isPlayoffs: false,
      startDate: start + i * 604800000,
    });
  put("weeks", "oldweek", { seasonId: "old", weekNum: 1, isPlayoffs: false });
  put("weeks", "playoff", { seasonId: "old", weekNum: 2, isPlayoffs: true });
  const reads: { table: string; filters: [string, unknown][] }[] = [];
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: "user" }) },
    db: {
      get: async (id: string) => get(id),
      query: (table: string) => {
        const filters: [string, unknown][] = [];
        const range = {
          eq: (key: string, value: unknown) => {
            filters.push([key, value]);
            return range;
          },
        };
        const query = {
          withIndex: (_index: string, filter: (q: typeof range) => unknown) => {
            filter(range);
            return query;
          },
          collect: async () => {
            reads.push({ table, filters: [...filters] });
            return rows(table).filter((r) =>
              filters.every(([key, value]) => r[key] === value),
            );
          },
          first: async () =>
            rows(table).find((r) =>
              filters.every(([key, value]) => r[key] === value),
            ) ?? null,
        };
        return query;
      },
      insert: async (table: string, value: Record<string, unknown>) => {
        const id = `${table}-insert-${inserted++}`;
        put(table, id, value);
        return id;
      },
      patch: async (id: string, value: Record<string, unknown>) => {
        Object.assign(get(id)!, value);
      },
      delete: async (id: string) => {
        for (const table of tables.values()) {
          const index = table.findIndex((row) => row._id === id);
          if (index !== -1) table.splice(index, 1);
        }
      },
    },
  } as unknown as MutationCtx;
  return { ctx, teams, put, get, rows, reads };
}

void test("weekly scores survive UTC midnight and delayed matchup finalization", async (t) => {
  const f = fixture();
  f.put("weeks", "liveweek", {
    seasonId: "season",
    startDate: Date.parse("2026-10-19T00:00:00Z"),
    endDate: Date.parse("2026-10-25T00:00:00Z"),
  });
  Object.assign(f.get("season")!, { categories: ["G", "A", "SOG"] });
  f.put("matchups", "live", {
    seasonId: "season",
    weekId: "liveweek",
    homeTeamId: "team0",
    awayTeamId: "team1",
    gameType: "RS",
    isComplete: false,
    homeScore: 0,
    awayScore: 0,
  });
  f.put("teamWeekStatLines", "homeStats", {
    seasonId: "season",
    weekId: "liveweek",
    gshlTeamId: "team0",
    performanceRating: 88,
    Rating: 10,
    ADD: "2",
    powerTalentDetails: { overallGrades: [99] },
    G: "4",
    A: "2",
    SOG: "20",
  });
  f.put("teamWeekStatLines", "awayStats", {
    seasonId: "season",
    weekId: "liveweek",
    gshlTeamId: "team1",
    G: "1",
    A: "5",
    SOG: "10",
  });
  const args = {
    seasonId: "season" as Id<"seasons">,
    weekId: "liveweek" as Id<"weeks">,
  };
  for (const instant of [
    "2026-10-25T23:59:00Z",
    "2026-10-26T00:01:00Z",
    "2026-10-26T05:00:00Z",
  ]) {
    t.mock.method(Date, "now", () => Date.parse(instant));
    const result = await handler(weeklySchedule)(f.ctx, args);
    const strip = await handler(scoreboard)(f.ctx, {
      seasonId: args.seasonId,
      weekIds: [args.weekId, args.weekId],
    });
    const { teamStats, ...summary } = result;
    assert.deepEqual(strip, [{ weekId: args.weekId, ...summary }]);
    assert.deepEqual(
      teamStats?.find((row) => row.gshlTeamId === "team0"),
      { gshlTeamId: "team0", Rating: 88, ADD: 2 },
    );
    assert.equal(result.matchups[0]?.homeScore, 2, instant);
    assert.equal(result.matchups[0]?.awayScore, 1, instant);
  }
  Object.assign(f.get("live")!, {
    isComplete: true,
    homeWin: false,
    awayWin: true,
    homeScore: 1,
    awayScore: 2,
  });
  const final = await handler(weeklySchedule)(f.ctx, args);
  assert.equal(
    final.teamStats?.find((row) => row.gshlTeamId === "team0")?.Rating,
    88,
  );
  assert.equal(final.matchups[0]?.homeScore, 1);
  assert.equal(final.matchups[0]?.awayScore, 2);
  Object.assign(f.get("live")!, {
    isComplete: false,
    homeWin: false,
    awayWin: false,
    homeScore: undefined,
    awayScore: undefined,
  });
  t.mock.method(Date, "now", () => Date.parse("2026-10-18T23:00:00Z"));
  const future = await handler(weeklySchedule)(f.ctx, args);
  assert.deepEqual(future.teamStats, []);
  assert.equal(future.matchups[0]?.homeScore, null);
  assert.equal(future.matchups[0]?.awayScore, null);
});

void test("saved calendar count corrections preserve surviving IDs and reject calendars in use", async () => {
  const f = fixture();
  f.rows("weeks").splice(0);
  const seasonId = "season" as Id<"seasons">;
  await handler(createBuilderCalendar)(f.ctx, {
    seasonId,
    weeks: previewSeasonCalendar("2090-10-01", 23, 3),
  });
  const context = await handler(builderContext)(f.ctx, { seasonId });
  const weeks = resizeSeasonCalendar(
    previewSeasonCalendar("2090-10-01", 23, 3),
    21,
    4,
  );
  const args = { seasonId, expectedRevision: context.calendarRevision, weeks };
  for (const table of [
    "matchups",
    "playerDayStatLines",
    "playerDayHighlights",
    "playerWeekStatLines",
    "teamDayStatLines",
    "teamWeekStatLines",
    "weeklyEditions",
  ]) {
    f.put(table, `ref-${table}`, { seasonId, weekId: context.calendar[0]!.id });
    await assert.rejects(
      handler(resizeBuilderCalendar)(f.ctx, args),
      /cannot change/,
    );
    assert.equal(f.rows("weeks").length, 26);
    f.rows(table).splice(0);
  }
  assert.deepEqual(await handler(resizeBuilderCalendar)(f.ctx, args), {
    weeks: 25,
  });
  const updated = await handler(builderContext)(f.ctx, { seasonId });
  assert.equal(updated.regularWeeks, 21);
  assert.equal(updated.calendar[21]?.id, context.calendar[23]?.id);
  assert.equal(updated.calendar[21]?.weekNum, 22);
  assert.equal(updated.calendar[21]?.startDate, weeks[21]?.startDate);
  assert.equal(f.get(context.calendar[21]!.id), null);
  await assert.rejects(
    handler(resizeBuilderCalendar)(f.ctx, args),
    /changed since/,
  );
  const grow = {
    seasonId,
    expectedRevision: updated.calendarRevision,
    weeks: resizeSeasonCalendar(weeks, 25, 3),
  };
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(resizeBuilderCalendar)(f.ctx, grow),
    /Forbidden/,
  );
  f.get("user")!.role = "commissioner";
  assert.deepEqual(await handler(resizeBuilderCalendar)(f.ctx, grow), {
    weeks: 28,
  });
  const grown = await handler(builderContext)(f.ctx, { seasonId });
  f.get(grown.calendar[0]!.id)!.startDate = 0;
  const started = await handler(builderContext)(f.ctx, { seasonId });
  await assert.rejects(
    handler(resizeBuilderCalendar)(f.ctx, {
      ...grow,
      expectedRevision: started.calendarRevision,
    }),
    /before any/,
  );
});

void test("calendar date updates preserve matchups, reject stale edits and enforce future-only changes", async () => {
  const f = fixture();
  f.rows("weeks").splice(0);
  const seasonId = "season" as Id<"seasons">;
  await handler(createBuilderCalendar)(f.ctx, {
    seasonId,
    weeks: previewSeasonCalendar("2090-10-01", 21, 3),
  });
  const context = await handler(builderContext)(f.ctx, { seasonId });
  f.put("matchups", "assigned", {
    seasonId,
    weekId: context.calendar[0]!.id,
    gameType: "CC",
  });
  const before = structuredClone(f.get("assigned"));
  const rows = context.calendar.map((week) => ({
    id: week.id,
    startDate: week.startDate!,
    endDate: week.endDate!,
    gameDays: week.gameDays,
  }));
  rows[0]!.startDate = "2090-09-25";
  rows[0]!.gameDays = 13;
  const args = {
    seasonId,
    expectedRevision: context.calendarRevision,
    weeks: rows,
  };
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(updateBuilderCalendar)(f.ctx, args),
    /Forbidden/,
  );
  f.get("user")!.role = "commissioner";
  await assert.rejects(
    handler(updateBuilderCalendar)(f.ctx, { ...args, weeks: rows.slice(1) }),
    /exactly/,
  );
  assert.deepEqual(await handler(updateBuilderCalendar)(f.ctx, args), {
    weeks: 1,
  });
  assert.deepEqual(f.get("assigned"), before);
  assert.equal(f.rows("weeks").length, 24);
  await assert.rejects(
    handler(updateBuilderCalendar)(f.ctx, args),
    /changed since/,
  );
  f.get(rows[0]!.id)!.startDate = Date.parse("2000-01-01");
  f.get(rows[0]!.id)!.endDate = Date.parse("2000-01-13");
  const current = await handler(builderContext)(f.ctx, { seasonId });
  const currentRows = current.calendar.map((week) => ({
    id: week.id,
    startDate: week.startDate!,
    endDate: week.endDate!,
    gameDays: week.gameDays,
  }));
  currentRows[0]!.startDate = "2000-01-02";
  currentRows[0]!.gameDays = 12;
  await assert.rejects(
    handler(updateBuilderCalendar)(f.ctx, {
      ...args,
      expectedRevision: current.calendarRevision,
      weeks: currentRows,
    }),
    /Started weeks/,
  );
  currentRows[0]!.startDate = "2000-01-01";
  currentRows[0]!.gameDays = 13;
  currentRows[1]!.startDate = "2090-10-09";
  currentRows[1]!.gameDays = 6;
  assert.deepEqual(
    await handler(updateBuilderCalendar)(f.ctx, {
      ...args,
      expectedRevision: current.calendarRevision,
      weeks: currentRows,
    }),
    { weeks: 1 },
  );
});

void test("calendar creation saves regular and playoff weeks and enables regular-season publishing", async () => {
  const f = fixture();
  f.rows("weeks").splice(0);
  const weeks = previewSeasonCalendar("2090-10-01", 23, 3);
  const args = { seasonId: "season" as Id<"seasons">, weeks };
  assert.deepEqual(await handler(createBuilderCalendar)(f.ctx, args), {
    weeks: 26,
  });
  const saved = f.rows("weeks");
  assert.equal(saved.filter((week) => week.weekType === "RS").length, 23);
  assert.equal(
    saved.filter((week) => week.weekType === "PO" && week.isPlayoffs).length,
    3,
  );
  assert.equal(saved[0]?.startDate, Date.parse("2090-10-01T00:00:00Z"));
  assert.equal(saved[25]?.weekNum, 26);
  assert.equal(saved[0]?.gameDays, 7);
  const games = generateSchedule(f.teams, 23, [], 1).map((game) => ({
    ...game,
    home: game.home as Id<"teams">,
    away: game.away as Id<"teams">,
  }));
  assert.deepEqual(
    await handler(publishBuilderSchedule)(f.ctx, {
      seasonId: args.seasonId,
      weeks: 23,
      games,
    }),
    { games: 161 },
  );
  const playoffIds = new Set(
    saved.filter((week) => week.isPlayoffs).map((week) => week._id),
  );
  assert.ok(f.rows("matchups").every((game) => !playoffIds.has(game.weekId)));
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, args),
    /already has/,
  );
  assert.equal(saved.length, 26);
});

void test("calendar creation rejects unauthorized, invalid and occupied seasons without inserting", async () => {
  const f = fixture();
  const args = {
    seasonId: "season" as Id<"seasons">,
    weeks: previewSeasonCalendar("2090-10-01", 21, 3),
  };
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, args),
    /Forbidden/,
  );
  f.get("user")!.role = "commissioner";
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, args),
    /already has/,
  );
  f.rows("weeks").splice(0);
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, {
      ...args,
      seasonId: "missing" as Id<"seasons">,
    }),
    /not found/,
  );
  const invalid = args.weeks.map((week) => ({ ...week }));
  invalid[23]!.startDate = invalid[22]!.startDate;
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, { ...args, weeks: invalid }),
    /overlap/,
  );
  assert.equal(f.rows("weeks").length, 0);
  f.put("matchups", "orphan", { seasonId: "season" });
  await assert.rejects(
    handler(createBuilderCalendar)(f.ctx, args),
    /already has/,
  );
  assert.equal(f.rows("weeks").length, 0);
});

void test("history follows owners across franchises and excludes playoffs and target season", async () => {
  const f = fixture();
  f.put("matchups", "regular", {
    seasonId: "old",
    weekId: "oldweek",
    gameType: "CC",
    homeTeamId: "oldteam0",
    awayTeamId: "oldteam1",
  });
  f.put("matchups", "unplayed", {
    seasonId: "old",
    weekId: "oldweek",
    gameType: "CC",
    homeTeamId: "oldteam0",
    awayTeamId: "oldteam1",
    isComplete: false,
  });
  f.put("matchups", "final", {
    seasonId: "old",
    weekId: "playoff",
    gameType: "F",
    homeTeamId: "oldteam0",
    awayTeamId: "oldteam1",
  });
  f.put("matchups", "mislabel", {
    seasonId: "old",
    weekId: "playoff",
    gameType: "CC",
    homeTeamId: "oldteam0",
    awayTeamId: "oldteam1",
  });
  f.put("matchups", "new", {
    seasonId: "season",
    weekId: "week1",
    gameType: "CC",
    homeTeamId: "team0",
    awayTeamId: "team1",
  });
  const result = await handler(builderContext)(f.ctx, {
    seasonId: "season" as Id<"seasons">,
  });
  assert.deepEqual(result.historySeasonIds, ["old"]);
  assert.equal(f.reads.length, 4);
  assert.ok(
    f.reads.every(
      (r) =>
        r.table === "seasons" ||
        r.filters.some(
          ([key, value]) => key === "seasonId" && value === "season",
        ),
    ),
  );
  f.reads.length = 0;
  const history = await handler(builderSeasonHistory)(f.ctx, {
    seasonId: "season" as Id<"seasons">,
    historySeasonId: "old" as Id<"seasons">,
  });
  assert.ok(
    f.reads.every((r) =>
      r.filters.some(([key, value]) => key === "seasonId" && value === "old"),
    ),
  );
  assert.equal(f.reads.length, 3);
  assert.deepEqual(history.history, [
    { a: "owner0", b: "owner1", games: 1, aHome: 1 },
  ]);
  assert.equal(result.teams[0]?.ownerId, "owner0");
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(builderContext)(f.ctx, { seasonId: "season" as Id<"seasons"> }),
    /Forbidden/,
  );
});

void test("publishing validates authorization, schedule and existing data before inserting", async () => {
  const f = fixture();
  const games = generateSchedule(f.teams, 21, [], 1).map((g) => ({
    ...g,
    home: g.home as Id<"teams">,
    away: g.away as Id<"teams">,
  }));
  const args = { seasonId: "season" as Id<"seasons">, weeks: 21, games };
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(publishBuilderSchedule)(f.ctx, args),
    /Forbidden/,
  );
  f.get("user")!.role = "commissioner";
  await assert.rejects(
    handler(publishBuilderSchedule)(f.ctx, { ...args, games: games.slice(1) }),
    /seven games/,
  );
  assert.equal(f.rows("matchups").length, 0);
  f.put("weeks", "futurePlayoff", {
    seasonId: "season",
    weekNum: 22,
    isPlayoffs: true,
  });
  f.put("matchups", "preserved", {
    seasonId: "season",
    weekId: "futurePlayoff",
    gameType: "F",
  });
  assert.deepEqual(await handler(publishBuilderSchedule)(f.ctx, args), {
    games: 147,
  });
  assert.equal(f.rows("matchups").length, 148);
  assert.ok(f.get("preserved"));
  await assert.rejects(
    handler(publishBuilderSchedule)(f.ctx, args),
    /already has/,
  );
});

void test("publishing refuses missing weeks and started seasons", async () => {
  const f = fixture();
  const args = { seasonId: "season" as Id<"seasons">, weeks: 19, games: [] };
  await assert.rejects(handler(publishBuilderSchedule)(f.ctx, args), /exactly/);
  f.get("week1")!.startDate = 1;
  await assert.rejects(
    handler(publishBuilderSchedule)(f.ctx, { ...args, weeks: 21 }),
    /future/,
  );
  assert.equal(f.rows("matchups").length, 0);
});

void test("history query rejects target/future seasons and enforces commissioner access", async () => {
  const f = fixture();
  f.put("seasons", "future", { startDate: Date.now() + 86400000 * 500 });
  for (const id of ["season", "future", "missing"]) {
    await assert.rejects(
      handler(builderSeasonHistory)(f.ctx, {
        seasonId: "season" as Id<"seasons">,
        historySeasonId: id as Id<"seasons">,
      }),
      /before the selected/,
    );
  }
  assert.equal(f.reads.length, 0);
  f.get("user")!.role = "owner";
  await assert.rejects(
    handler(builderSeasonHistory)(f.ctx, {
      seasonId: "season" as Id<"seasons">,
      historySeasonId: "old" as Id<"seasons">,
    }),
    /Forbidden/,
  );
});

void test("season batches combine owner history across changed franchises and retain exclusions", async () => {
  const f = fixture();
  f.put("seasons", "older", { startDate: 50 });
  f.put("franchises", "olderf0", { ownerId: "owner0" });
  f.put("franchises", "olderf1", { ownerId: "owner1" });
  for (const id of [0, 1])
    f.put("teams", "olderteam" + id, {
      seasonId: "older",
      franchiseId: "olderf" + id,
    });
  f.put("weeks", "olderweek", { seasonId: "older", isPlayoffs: false });
  for (const prefix of ["old", "older"])
    f.put("matchups", prefix + "game", {
      seasonId: prefix,
      weekId: prefix + "week",
      gameType: "RS",
      homeTeamId: prefix + "team" + (prefix === "old" ? "0" : "1"),
      awayTeamId: prefix + "team" + (prefix === "old" ? "1" : "0"),
    });
  f.put("matchups", "unknownOwners", {
    seasonId: "old",
    weekId: "oldweek",
    gameType: "RS",
    homeTeamId: "missing",
    awayTeamId: "oldteam0",
  });
  const batches = await Promise.all(
    ["old", "older"].map((id) =>
      handler(builderSeasonHistory)(f.ctx, {
        seasonId: "season" as Id<"seasons">,
        historySeasonId: id as Id<"seasons">,
      }),
    ),
  );
  const snapshot = structuredClone(batches);
  assert.deepEqual(combineScheduleHistory(batches), {
    history: [{ a: "owner0", b: "owner1", games: 2, aHome: 1 }],
    excluded: 1,
  });
  assert.deepEqual(batches, snapshot);
  const games = generateSchedule(
    f.teams,
    21,
    combineScheduleHistory(batches).history,
    1,
  ).map((g) => ({
    ...g,
    home: g.home as Id<"teams">,
    away: g.away as Id<"teams">,
  }));
  assert.deepEqual(
    await handler(publishBuilderSchedule)(f.ctx, {
      seasonId: "season" as Id<"seasons">,
      weeks: 21,
      games,
    }),
    { games: 147 },
  );
});
