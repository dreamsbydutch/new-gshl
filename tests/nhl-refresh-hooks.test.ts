import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useNHLSchedule, useNHLStandings } from "../src/hooks/main/useNHL";
import { useNHLHomeSchedule } from "../src/hooks/features/useNHLHomeSchedule";
import { useLeagueToday } from "../src/hooks/features/useLeagueToday";
import { leagueDay } from "../src/lib/utils/core/league-day";
import { rosterCalendar } from "../src/lib/utils/features/nhl";

void test("roster highlights Sunday until Monday at 3 a.m. Toronto time", async (t) => {
  const { events, restore } = browser(t);
  const start = "2026-12-14";
  const end = "2026-12-27";
  let highlighted: string | undefined;
  function Probe() {
    const today = useLeagueToday(leagueDay);
    highlighted = rosterCalendar(today, start, end).header.find(
      (day) => day.today,
    )?.date;
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  t.mock.timers.setTime(Date.parse("2026-12-21T04:59:30Z"));
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  await act(async () => {
    t.mock.timers.tick(30_000);
  });
  assert.equal(highlighted, "2026-12-20");
  t.mock.timers.setTime(Date.parse("2026-12-21T07:59:30Z"));
  await act(async () => {
    events.dispatchEvent(new Event("focus"));
  });
  assert.equal(highlighted, "2026-12-20");
  await act(async () => {
    t.mock.timers.tick(30_000);
  });
  assert.equal(highlighted, "2026-12-21");
});

void test("home schedule switches days and rolls forward when the app regains focus", async (t) => {
  const { events, restore } = browser(t);
  const requestedDates: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const params = new URL(url, "https://gshl.test").searchParams;
    const date = params.get("start")!;
    assert.equal(params.get("end"), date);
    requestedDates.push(date);
    return Response.json({
      updatedAt: Date.now(),
      seasonId: Number(params.get("season")),
      published: true,
      gameWeek: [{ date, games: [] }],
    });
  });
  let latest: ReturnType<typeof useNHLHomeSchedule> | undefined;
  function Probe() {
    latest = useNHLHomeSchedule();
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  assert.equal(latest?.selectedDay?.date, "2026-09-26");
  assert.equal(requestedDates.at(-1), "2026-09-26");
  assert.equal(latest?.isLoading, false);
  await act(async () => latest?.setSelectedIndex(0));
  assert.equal(latest?.selectedDay?.label, "Yesterday");
  assert.equal(requestedDates.at(-1), "2026-09-25");
  await act(async () => latest?.setSelectedIndex(2));
  assert.equal(latest?.selectedDay?.label, "Tomorrow");
  assert.equal(requestedDates.at(-1), "2026-09-27");
  t.mock.timers.setTime(new Date("2026-09-27T12:00:00Z").getTime());
  await act(async () => {
    events.dispatchEvent(new Event("focus"));
  });
  assert.equal(latest?.selectedDay?.date, "2026-09-28");
  assert.equal(requestedDates.at(-1), "2026-09-28");
});

void test("matchup schedule keeps yesterday after midnight and refreshes at 3 a.m. Eastern", async (t) => {
  const { events, restore } = browser(t);
  t.mock.timers.setTime(new Date("2026-10-02T04:00:00Z").getTime());
  const requestedDates: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const params = new URL(url, "https://gshl.test").searchParams;
    const date = params.get("start")!;
    requestedDates.push(date);
    return Response.json({
      updatedAt: Date.now(),
      seasonId: Number(params.get("season")),
      published: true,
      gameWeek: [{ date, games: [] }],
    });
  });
  let latest: ReturnType<typeof useNHLHomeSchedule> | undefined;
  function Probe() {
    latest = useNHLHomeSchedule(3);
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  assert.equal(latest?.selectedDay?.date, "2026-10-01");
  assert.equal(requestedDates.at(-1), "2026-10-01");
  t.mock.timers.setTime(new Date("2026-10-02T06:59:00Z").getTime());
  await act(async () => {
    events.dispatchEvent(new Event("focus"));
  });
  assert.equal(latest?.selectedDay?.date, "2026-10-01");
  await act(async () => {
    t.mock.timers.tick(60_000);
  });
  assert.equal(latest?.selectedDay?.date, "2026-10-02");
  assert.equal(requestedDates.at(-1), "2026-10-02");
});

function browser(t: TestContext) {
  const windowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const documentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "document",
  );
  const events = new EventTarget();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: events,
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { visibilityState: "visible" },
  });
  const restore = () => {
    if (windowDescriptor)
      Object.defineProperty(globalThis, "window", windowDescriptor);
    else Reflect.deleteProperty(globalThis, "window");
    if (documentDescriptor)
      Object.defineProperty(globalThis, "document", documentDescriptor);
    else Reflect.deleteProperty(globalThis, "document");
  };
  t.mock.timers.enable({
    apis: ["Date", "setInterval"],
    now: new Date("2026-09-26T12:00:00Z"),
  });
  Object.assign(events, { setInterval, clearInterval });
  return { events, restore };
}

void test("selecting 2026-27 never renders the unscoped API's 2025-26 standings", async (t) => {
  const { restore } = browser(t);
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      updatedAt: Date.now(),
      seasonId: 20262027,
      isPreseason: true,
      standings: url.includes("season=20262027")
        ? []
        : [
            {
              teamName: { default: "Toronto Maple Leafs" },
              teamAbbrev: { default: "TOR" },
              conferenceName: "Eastern",
              divisionName: "Atlantic",
              divisionSequence: 1,
              gamesPlayed: 82,
              wins: 50,
              losses: 25,
              otLosses: 7,
              points: 107,
              goalDifferential: 20,
              date: "2026-04-17",
              seasonId: 20252026,
            },
          ],
    }),
  );
  let latest: ReturnType<typeof useNHLStandings> | undefined;
  function Probe() {
    latest = useNHLStandings(20262027);
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  assert.equal(
    latest?.data?.standings.length,
    0,
    "The selected upcoming season must not show previous-season results",
  );
});

void test("standings reuse cached results on focus and remount, refreshing after one day", async (t) => {
  const { events, restore } = browser(t);
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      standings: [],
      updatedAt: Date.now(),
      seasonId: 20252026,
      isPreseason: false,
    }),
  );
  let latest: ReturnType<typeof useNHLStandings> | undefined;
  function Probe() {
    latest = useNHLStandings(20252026);
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  const originalTimestamp = latest?.data?.updatedAt;
  await act(async () => {
    events.dispatchEvent(new Event("focus"));
  });
  act(() => renderer?.unmount());
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  await act(async () => {
    t.mock.timers.tick(15 * 60 * 1000);
  });
  assert.equal(request.mock.callCount(), 1);
  assert.equal(latest?.data?.updatedAt, originalTimestamp);
  await act(async () => {
    t.mock.timers.tick((24 * 60 - 15) * 60 * 1000);
  });
  assert.equal(request.mock.callCount(), 2);
  assert.notEqual(latest?.data?.updatedAt, originalTimestamp);
});

void test("schedule waits 15 minutes between refreshes and keeps the last timestamp on failure", async (t) => {
  const { events, restore } = browser(t);
  let fail = false;
  const request = t.mock.method(globalThis, "fetch", async () =>
    fail
      ? new Response(null, { status: 502 })
      : Response.json({
          gameWeek: [],
          updatedAt: Date.now(),
          seasonId: 20252026,
          published: true,
        }),
  );
  let latest: ReturnType<typeof useNHLSchedule> | undefined;
  function Probe() {
    latest = useNHLSchedule("2026-01-05", "2026-01-11", 20252026);
    return null;
  }
  let renderer: ReactTestRenderer | undefined;
  t.after(() => {
    act(() => renderer?.unmount());
    restore();
  });
  await act(async () => {
    renderer = create(createElement(Probe));
  });
  const originalTimestamp = latest?.data?.updatedAt;
  await act(async () => {
    t.mock.timers.tick(14 * 60 * 1000);
    events.dispatchEvent(new Event("focus"));
  });
  assert.equal(request.mock.callCount(), 1);
  await act(async () => {
    t.mock.timers.tick(60 * 1000);
  });
  assert.equal(request.mock.callCount(), 2);
  assert.notEqual(latest?.data?.updatedAt, originalTimestamp);
  const lastSuccess = latest?.data?.updatedAt;
  fail = true;
  await act(async () => {
    t.mock.timers.tick(15 * 60 * 1000);
  });
  assert.equal(request.mock.callCount(), 3);
  assert.equal(latest?.data?.updatedAt, lastSuccess);
  assert.ok(latest?.error);
  await act(async () => {
    events.dispatchEvent(new Event("focus"));
  });
  assert.equal(request.mock.callCount(), 3);
});
