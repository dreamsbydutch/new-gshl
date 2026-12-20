import assert from "node:assert/strict";
import test from "node:test";
import {
  nextNightlyRetry,
  planYahooSyncCycle,
  type YahooSyncCheckpoint,
} from "./sync-cycle";

const scope = { startDate: "2026-09-29", endDate: "2027-04-10" };
test("late games keep updating from stored lineups through the overnight final pass", () => {
  for (const now of [
    "2026-10-07T03:00:00Z",
    "2026-10-07T04:00:00Z",
    "2026-10-07T07:00:00Z",
  ]) {
    const plan = planYahooSyncCycle({
      ...scope,
      now: new Date(now),
      checkpoint: {},
    });
    assert.equal(plan.refreshNhl, true);
    assert.equal(plan.nhlDate, "2026-10-06");
    assert.equal(plan.scrapeYahoo, false);
    assert.equal(plan.morning, false);
    assert.deepEqual(plan.historyDates, []);
  }
});
test("first run catches September 29 and 30 and refreshes today's NHL stats", () => {
  const plan = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-01T14:00:00Z"),
    checkpoint: {},
  });
  assert.deepEqual(plan.historyDates, ["2026-09-29", "2026-09-30"]);
  assert.equal(plan.today, "2026-10-01");
  assert.equal(plan.refreshNhl, true);
});

test("overnight refresh respects winter time, hourly checkpoints and season boundaries", () => {
  const now = new Date("2027-01-05T08:00:00Z"); // 03:00 Toronto
  const plan = planYahooSyncCycle({ ...scope, now, checkpoint: {} });
  assert.equal(plan.nhlDate, "2027-01-04");
  assert.equal(plan.refreshNhl, true);
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now,
      checkpoint: { lastNhlSyncAt: now.getTime() },
    }).refreshNhl,
    false,
  );
  const finalNight = planYahooSyncCycle({
    ...scope,
    now: new Date("2027-04-11T06:00:00Z"),
    checkpoint: {},
  });
  assert.equal(finalNight.active, false);
  assert.equal(finalNight.nhlDate, scope.endDate);
  assert.equal(finalNight.refreshNhl, true);
  assert.equal(finalNight.scrapeYahoo, false);
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now: new Date("2026-09-29T06:00:00Z"),
      checkpoint: {},
    }).refreshNhl,
    false,
  );
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now: new Date("2027-04-12T06:00:00Z"),
      checkpoint: {},
    }).refreshNhl,
    false,
  );
});
test("frequent rosters do not repeat hourly NHL or completed morning work", () => {
  const now = new Date("2026-10-01T14:15:00Z");
  const checkpoint = {
    lastNhlSyncAt: now.getTime() - 15 * 60 * 1000,
    reconciledThrough: "2026-09-30",
    morningRecheckOn: "2026-10-01",
  };
  const plan = planYahooSyncCycle({ ...scope, now, checkpoint });
  assert.equal(plan.active, true);
  assert.equal(plan.refreshNhl, false);
  assert.deepEqual(plan.historyDates, []);
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now: new Date(now.getTime() + 45 * 60 * 1000),
      checkpoint,
    }).refreshNhl,
    true,
  );
});
test("nightly UTC rollover is not Toronto rollover; yesterday is finalized after 8am", () => {
  const midnightUtc = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-02T01:00:00Z"),
    checkpoint: {},
  });
  assert.equal(midnightUtc.today, "2026-10-01");
  const early = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-02T08:00:00Z"),
    checkpoint: { reconciledThrough: "2026-09-30" },
  });
  assert.deepEqual(early.historyDates, []);
  const morning = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-02T12:00:00Z"),
    checkpoint: { reconciledThrough: "2026-09-30" },
  });
  assert.deepEqual(morning.historyDates, ["2026-09-30", "2026-10-01"]);
});

test("Yahoo runs hourly only in the Eastern daytime window, including winter time", () => {
  for (const now of [
    "2026-10-04T11:59:00Z",
    "2026-10-05T08:00:00Z",
    "2027-01-04T12:59:00Z",
  ]) {
    const plan = planYahooSyncCycle({
      ...scope,
      now: new Date(now),
      checkpoint: {},
    });
    assert.equal(plan.scrapeYahoo, false);
    assert.equal(plan.refreshNhl, false);
    assert.deepEqual(plan.historyDates, []);
  }
  for (const now of [
    "2026-10-04T12:00:00Z",
    "2026-10-05T02:00:00Z",
    "2027-01-04T13:00:00Z",
  ]) {
    assert.equal(
      planYahooSyncCycle({ ...scope, now: new Date(now), checkpoint: {} })
        .scrapeYahoo,
      true,
    );
  }
  const now = new Date("2026-10-04T18:30:00Z");
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now,
      checkpoint: {
        lastYahooSyncAt: new Date("2026-10-04T18:00:00Z").getTime(),
      },
    }).scrapeYahoo,
    false,
  );
});

test("captures the final locked lineup once, then updates NHL without scraping Yahoo", () => {
  const input = {
    ...scope,
    now: new Date("2026-10-05T02:00:00Z"),
    checkpoint: {},
  };
  const live = { gameState: "LIVE", gameScheduleState: "OK" };
  const upcoming = { gameState: "PRE", gameScheduleState: "OK" };
  assert.equal(
    planYahooSyncCycle({ ...input, games: [live, upcoming] }).allGamesStarted,
    false,
  );
  const final = planYahooSyncCycle({
    ...input,
    games: [live, { ...live, gameState: "OFF" }],
  });
  assert.equal(final.allGamesStarted, true);
  assert.equal(final.scrapeYahoo, true);
  const locked = planYahooSyncCycle({
    ...input,
    checkpoint: { lockedRosterDates: ["2026-10-04"] },
  });
  assert.equal(locked.scrapeYahoo, false);
  assert.equal(locked.refreshNhl, true);
  assert.equal(
    planYahooSyncCycle({ ...input, games: [] }).allGamesStarted,
    false,
  );
  assert.equal(
    planYahooSyncCycle({
      ...input,
      games: [{ ...upcoming, gameScheduleState: "PPD" }],
    }).allGamesStarted,
    false,
  );
  assert.equal(
    planYahooSyncCycle({
      ...input,
      games: [live, { ...upcoming, gameScheduleState: "PPD" }],
    }).allGamesStarted,
    true,
  );
});
test("offline gaps recover oldest missing days in bounded batches", () => {
  const plan = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-08T14:00:00Z"),
    checkpoint: { reconciledThrough: "2026-09-30" },
  });
  assert.deepEqual(plan.historyDates, ["2026-10-01", "2026-10-02"]);
});
test("season opening and final-night catch-up do not change current ownership outside season", () => {
  const opening = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-09-29T14:00:00Z"),
    checkpoint: {},
  });
  assert.deepEqual(opening.historyDates, []);
  const final = planYahooSyncCycle({
    ...scope,
    now: new Date("2027-04-11T14:00:00Z"),
    checkpoint: { reconciledThrough: "2027-04-09" },
  });
  assert.equal(final.active, false);
  assert.deepEqual(final.historyDates, ["2027-04-09", "2027-04-10"]);
});

test("live NHL games refresh on five-minute buckets while Yahoo stays hourly", () => {
  const now = new Date("2026-10-20T23:16:00Z");
  const checkpoint = {
    lastNhlSyncAt: new Date("2026-10-20T23:10:00Z").getTime(),
    lastYahooSyncAt: new Date("2026-10-20T23:00:00Z").getTime(),
  };
  for (const gameState of ["LIVE", "CRIT"]) {
    const plan = planYahooSyncCycle({
      ...scope,
      now,
      checkpoint,
      games: [{ gameState, gameScheduleState: "OK" }],
    });
    assert.equal(plan.refreshNhl, true);
    assert.equal(plan.refreshIntervalMinutes, 5);
    assert.equal(plan.scrapeYahoo, false);
    assert.deepEqual(plan.refreshDates, ["2026-10-20"]);
    assert.deepEqual(plan.historyDates, []);
    assert.equal(
      planYahooSyncCycle({
        ...scope,
        now,
        checkpoint: { ...checkpoint, lastNhlSyncAt: now.getTime() - 60000 },
        games: [{ gameState, gameScheduleState: "OK" }],
      }).refreshNhl,
      false,
    );
  }
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now,
      checkpoint,
      games: [{ gameState: "FUT", gameScheduleState: "OK" }],
    }).refreshNhl,
    false,
  );
});

test("late live games continue after 04:00 and track yesterday's scoring date", () => {
  const plan = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-21T09:05:00Z"),
    checkpoint: {},
    games: [],
    previousGames: [{ gameState: "LIVE", gameScheduleState: "OK" }],
  });
  assert.equal(plan.windowOpen, true);
  assert.equal(plan.refreshNhl, true);
  assert.deepEqual(plan.refreshDates, ["2026-10-20"]);
  assert.equal(plan.scrapeYahoo, false);
  assert.equal(plan.nightlyDate, null);
});

test("nightly work requires a known completed previous slate and runs once", () => {
  const input = {
    ...scope,
    now: new Date("2026-10-21T05:00:00Z"),
    checkpoint: {},
  };
  assert.equal(planYahooSyncCycle(input).nightlyDate, null);
  assert.equal(
    planYahooSyncCycle({
      ...input,
      previousGames: [{ gameState: "PRE", gameScheduleState: "OK" }],
    }).nightlyDate,
    null,
  );
  assert.equal(
    planYahooSyncCycle({
      ...input,
      previousGames: [{ gameState: "CRIT", gameScheduleState: "OK" }],
    }).nightlyDate,
    null,
  );
  const previousGames = [
    { gameState: "OFF", gameScheduleState: "OK" },
    { gameState: "FUT", gameScheduleState: "PPD" },
  ];
  assert.equal(
    planYahooSyncCycle({ ...input, previousGames }).nightlyDate,
    "2026-10-20",
  );
  assert.equal(
    planYahooSyncCycle({ ...input, previousGames: [] }).nightlyDate,
    "2026-10-20",
  );
  assert.equal(
    planYahooSyncCycle({
      ...input,
      previousGames,
      checkpoint: { nightlyCompletedThrough: "2026-10-20" },
    }).nightlyDate,
    null,
  );
  assert.equal(
    planYahooSyncCycle({
      ...input,
      now: new Date("2026-10-21T12:00:00Z"),
      previousGames,
    }).nightlyDate,
    null,
  );
});

test("all live scoring dates refresh and season boundaries still apply", () => {
  const games = [{ gameState: "LIVE", gameScheduleState: "OK" }];
  const plan = planYahooSyncCycle({
    ...scope,
    now: new Date("2026-10-21T04:05:00Z"),
    checkpoint: {},
    games,
    previousGames: games,
  });
  assert.deepEqual(plan.refreshDates, ["2026-10-20", "2026-10-21"]);
  const final = planYahooSyncCycle({
    ...scope,
    now: new Date("2027-04-11T09:05:00Z"),
    checkpoint: {},
    games,
    previousGames: games,
  });
  assert.deepEqual(final.refreshDates, ["2027-04-10"]);
});

test("missed final-night refresh recovers after 08:00 and on the second grace day", () => {
  const finished = [{ gameState: "OFF", gameScheduleState: "OK" }];
  const first = planYahooSyncCycle({
    ...scope,
    now: new Date("2027-04-11T16:00:00Z"),
    checkpoint: {},
    previousGames: finished,
  });
  assert.equal(first.nightlyDate, "2027-04-10");
  const second = planYahooSyncCycle({
    ...scope,
    now: new Date("2027-04-12T16:00:00Z"),
    checkpoint: {},
    previousGames: [],
    nightlyGames: finished,
  });
  assert.equal(second.nightlyDate, "2027-04-10");
  assert.equal(
    planYahooSyncCycle({
      ...scope,
      now: new Date("2027-04-12T16:00:00Z"),
      checkpoint: { nightlyCompletedThrough: "2027-04-10" },
      nightlyGames: finished,
    }).nightlyDate,
    null,
  );
});

test("NHL overnight totals continue after the fantasy scoring season ends", () => {
  const plan = planYahooSyncCycle({
    ...scope,
    nhlEndDate: "2027-04-19",
    now: new Date("2027-04-16T05:00:00Z"),
    checkpoint: { nightlyCompletedThrough: "2027-04-14" },
    previousGames: [{ gameState: "OFF", gameScheduleState: "OK" }],
  });
  assert.equal(plan.active, false);
  assert.equal(plan.scrapeYahoo, false);
  assert.equal(plan.refreshNhl, false);
  assert.equal(plan.nightlyDate, "2027-04-15");
  assert.equal(plan.windowOpen, true);
});

test("rollover starts at 3am Toronto and final reconciliation waits until noon across DST", () => {
  for (const [before, overnight, morning, noon] of [
    [
      "2026-10-05T06:59:00Z",
      "2026-10-05T07:00:00Z",
      "2026-10-05T12:00:00Z",
      "2026-10-05T16:00:00Z",
    ],
    [
      "2027-01-04T07:59:00Z",
      "2027-01-04T08:00:00Z",
      "2027-01-04T13:00:00Z",
      "2027-01-04T17:00:00Z",
    ],
  ]) {
    const plan = (at: string) =>
      planYahooSyncCycle({ ...scope, now: new Date(at), checkpoint: {} });
    assert.equal(plan(before!).weeklyWindow, false);
    assert.equal(plan(overnight!).weeklyWindow, true);
    assert.equal(plan(morning!).morning, false);
    assert.equal(plan(noon!).morning, true);
  }
});

test("season retries back off independently of five-minute live updates", () => {
  const checkpoint: YahooSyncCheckpoint = {};
  const date = "2026-10-06";
  const now = new Date("2026-10-07T05:05:00Z");
  for (const minutes of [5, 15, 30, 60, 60]) {
    checkpoint.nightlyRetry = nextNightlyRetry(checkpoint, date, now.getTime());
    assert.equal(
      checkpoint.nightlyRetry.retryAt - now.getTime(),
      minutes * 60000,
    );
  }
  const input = {
    ...scope,
    now,
    checkpoint,
    previousGames: [],
    games: [{ gameState: "LIVE", gameScheduleState: "OK" }],
  };
  const plan = planYahooSyncCycle(input);
  assert.equal(plan.refreshIntervalMinutes, 5);
  assert.equal(plan.refreshNhl, true);
  assert.equal(plan.nightlyDate, null);
  assert.equal(
    planYahooSyncCycle({
      ...input,
      now: new Date(checkpoint.nightlyRetry!.retryAt),
    }).nightlyDate,
    date,
  );
  assert.equal(
    nextNightlyRetry(checkpoint, "2026-10-07", now.getTime()).failures,
    1,
  );
});
