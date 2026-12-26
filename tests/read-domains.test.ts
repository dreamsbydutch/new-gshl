import {
  useCaptainSelection,
  useSeasonCaptain,
} from "../src/hooks/features/useSeasonCaptain";
import captainSnapshot from "../src/lib/config/season-captains.json";
import { useOwnerSeasons } from "../src/hooks/features/useOwnerSeasons";
import { useRecordBookPlayers } from "../src/hooks/features/useRecordBookPlayers";
import type { GSHLTeam, Season } from "../src/lib/types";
import { useDraftPicks } from "../src/hooks/main/useDraftPick";
import {
  useDraftHubStatus,
  useDraftHubState,
} from "../src/hooks/main/useDraftHub";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Component, createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import {
  useTeams,
  useNHLTeams,
  useFranchises,
  useTeamDayStats,
  useTeamWeekStats,
  useTeamSeasonStats,
} from "../src/hooks/main/useTeam";
import { usePlayers, usePlayersByIds } from "../src/hooks/main/usePlayer";
import {
  usePlayerStats,
  usePlayerSplitsByTeams,
} from "../src/hooks/main/usePlayerStats";
import { useSeasons } from "../src/hooks/main/useSeason";
import { useSeasonDataBundle } from "../src/hooks/features/useSeasonDataBundle";

function mount<T>(t: TestContext, useHook: () => T) {
  const client = new ConvexReactClient("https://read-test.convex.cloud");
  const values = new Map<string, unknown>();
  const updates = new Set<() => void>();
  const subscriptions = new Set<string>();
  const transport = t.mock.method(
    client,
    "watchQuery",
    (reference: FunctionReference<"query">) => {
      const name = getFunctionName(reference);
      return {
        localQueryResult() {
          const value = values.get(name);
          if (value instanceof Error) throw value;
          return value;
        },
        onUpdate(callback: () => void) {
          subscriptions.add(name);
          updates.add(callback);
          return () => {
            updates.delete(callback);
            subscriptions.delete(name);
          };
        },
      };
    },
  );
  let current!: T;
  let caught: Error | undefined;
  class Boundary extends Component<
    { children?: ReactNode },
    { failed: boolean }
  > {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch(error: Error) {
      caught = error;
    }
    render() {
      return this.state.failed ? null : this.props.children;
    }
  }
  function Probe() {
    current = useHook();
    return null;
  }
  const tree = () =>
    createElement(
      ConvexProviderWithAuth,
      {
        client,
        useAuth: () => ({
          isLoading: false,
          isAuthenticated: false,
          fetchAccessToken: () => Promise.resolve(null),
        }),
      },
      createElement(Boundary, {}, createElement(Probe)),
    );
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(tree());
  });
  t.after(async () => {
    act(() => renderer.unmount());
    await client.close();
  });
  return {
    get current() {
      return current;
    },
    get caught() {
      return caught;
    },
    client,
    transport,
    subscriptions,
    rerender() {
      act(() => renderer.update(tree()));
    },
    publish(name: string, value: unknown) {
      act(() => {
        values.set(name, value);
        [...updates].forEach((update) => update());
      });
    },
  };
}

for (const [name, useHook, where] of [
  [
    "teams",
    () => useTeams({ seasonId: "season", conferenceId: "conference" }),
    { seasonId: "season", confId: "conference" },
  ],
  ["nhlTeams", () => useNHLTeams({ isActive: true }), { isActive: true }],
  [
    "franchises",
    () => useFranchises({ ownerId: "owner" }),
    { ownerId: "owner" },
  ],
  [
    "teamDayStats",
    () =>
      useTeamDayStats({
        teamId: "team",
        date: new Date("2026-09-20T00:00:00Z"),
      }),
    { gshlTeamId: "team", date: "2026-09-20" },
  ],
  [
    "teamWeekStats",
    () => useTeamWeekStats({ weekId: "week" }),
    { weekId: "week" },
  ],
  [
    "teamSeasonStats",
    () => useTeamSeasonStats({ seasonId: "season", seasonType: "regular" }),
    { seasonId: "season", seasonType: "regular" },
  ],
] as const) {
  void test(`${name}: stable pending data, filter forwarding and hydrated empty result`, (t) => {
    const h = mount<{ data: unknown[]; isLoading: boolean }>(t, useHook);
    assert.equal(h.current.isLoading, true);
    const pending = h.current.data;
    h.rerender();
    assert.equal(h.current.data, pending);
    assert.deepEqual(h.transport.mock.calls[0]?.arguments[1], { where });
    assert.equal("error" in h.current, false);
    h.publish(`frontend:${name}`, []);
    assert.equal(h.current.isLoading, false);
    assert.deepEqual(h.current.data, []);
  });
}

void test("disabled collections never subscribe or claim loading", (t) => {
  const h = mount(t, () => ({
    teams: useTeams({ enabled: false }),
    players: usePlayers({ enabled: false }),
    seasons: useSeasons({ enabled: false }),
  }));
  assert.equal(h.subscriptions.size, 0);
  for (const result of Object.values(h.current)) {
    assert.equal(result.isLoading, false);
    assert.deepEqual(result.data, []);
    assert.equal("error" in result, false);
    assert.equal("isFetching" in result, false);
  }
});

void test("missing player/stat scope skips reads and loading", (t) => {
  const h = mount(t, () => ({
    players: usePlayersByIds([]),
    stats: usePlayerStats(),
  }));
  assert.equal(h.subscriptions.size, 0);
  assert.equal(h.current.players.isLoading, false);
  assert.deepEqual(h.current.stats.status, { isLoading: false });
  assert.equal(h.current.stats.ready, true);
});

void test("bundle explicitly missing scope stays skipped and season stats use concrete rows", (t) => {
  let scoped = false;
  const h = mount(t, () =>
    useSeasonDataBundle({
      seasonId: scoped ? "season" : null,
      weekId: null,
      includeSeasonStats: true,
      useNavigation: false,
    }),
  );
  assert.equal(h.subscriptions.size, 0);
  assert.equal(h.current.ready, true);
  scoped = true;
  h.rerender();
  assert.equal(h.current.ready, false);
  const rows = [{ id: "stat", gshlTeamId: "team", seasonId: "season" }];
  h.publish("frontend:teamSeasonStats", rows);
  h.publish("frontend:teams", []);
  h.publish("frontend:matchups", []);
  assert.equal(h.current.ready, true);
  assert.equal(h.current.teamStats, rows);
});

void test("read failures reach the existing React error boundary", (t) => {
  t.mock.method(console, "error", () => undefined);
  const h = mount(t, () => useTeams());
  const failure = new Error("read failed");
  h.publish("frontend:teams", failure);
  assert.equal(h.caught, failure);
});

void test("optional split subscriptions retain real returned errors and recover", (t) => {
  const h = mount(t, () => usePlayerSplitsByTeams({ teamIds: ["team"] }));
  const failure = new Error("split unavailable");
  h.publish("frontend:playerSplitStats", failure);
  assert.equal(h.current.error, failure);
  assert.equal(h.caught, undefined);
  h.publish("frontend:playerSplitStats", []);
  assert.equal(h.current.error, null);
  assert.equal(h.current.isLoading, false);
  const rows = h.current.data;
  h.rerender();
  assert.equal(h.current.data, rows);
});

void test("draft query adapters expose loading and data without invented errors", (t) => {
  const picks = mount(t, () => useDraftPicks({ enabled: false }));
  const status = mount(t, () => useDraftHubStatus());
  const state = mount(t, () => useDraftHubState());
  for (const hook of [picks, status, state]) {
    assert.equal(hook.current.isLoading, false);
    assert.equal("error" in hook.current, false);
    assert.equal(hook.subscriptions.size, 0);
  }
});
import { useUfaCatalog } from "../src/hooks/main/useUfa";
import {
  useDraftPicksByTeams,
  selectDraftTemplate,
} from "../src/hooks/main/useDraftPick";
import { useLeagueActivity } from "../src/hooks/main/useLeagueActivity";

void test("week-only bundle never requests every historical team", (t) => {
  const h = mount(t, () =>
    useSeasonDataBundle({
      seasonId: null,
      weekId: "week",
      useNavigation: false,
    }),
  );
  assert.equal(h.subscriptions.has("frontend:teams"), false);
  assert.equal(h.subscriptions.has("frontend:matchups"), true);
});

void test("ineligible owner panel does not subscribe to UFA catalogs or offers", (t) => {
  const h = mount(t, () => useUfaCatalog("home", false));
  assert.equal(h.subscriptions.size, 0);
  assert.equal(h.current.isLoading, false);
});

void test("team draft picks never fall back to an unscoped read", (t) => {
  let ids: string[] = [];
  const h = mount(t, () => useDraftPicksByTeams(ids));
  assert.equal(h.subscriptions.size, 0);
  ids = ["team", "team"];
  h.rerender();
  assert.equal(h.caught, undefined);
  const args: unknown = h.transport.mock.calls.at(-1)?.arguments[1];
  assert.deepEqual(args, { where: { teamId: "team" } });
  h.publish("frontend:draftPicks", [{ id: "pick" }]);
  assert.equal(h.current.data.length, 1);
  const picks = h.current.data;
  h.rerender();
  assert.equal(h.current.data, picks);
});

void test("activity preview requests six per type and expands only on demand", (t) => {
  let take = 6;
  const h = mount(t, () => useLeagueActivity("season", take));
  assert.deepEqual(h.transport.mock.calls.at(-1)?.arguments[1], {
    seasonId: "season",
    take: 6,
    grouped: true,
  });
  take = 12;
  h.rerender();
  assert.deepEqual(h.transport.mock.calls.at(-1)?.arguments[1], {
    seasonId: "season",
    take: 12,
    grouped: true,
  });
});

void test("Home requests complete team days without changing the activity page contract", (t) => {
  const h = mount(t, () => useLeagueActivity("season", 30, true));
  assert.deepEqual(h.transport.mock.calls.at(-1)?.arguments[1], {
    seasonId: "season",
    take: 30,
    grouped: true,
    completeTeamDays: true,
  });
});

void test("activity expansion keeps its preview mounted and never carries it into another season", (t) => {
  let take = 6;
  let seasonId = "first";
  const h = mount(t, () => useLeagueActivity(seasonId, take));
  const preview = [{ id: "event", type: "add" }];
  h.publish("frontend:activity", preview);
  take = 12;
  h.rerender();
  h.publish("frontend:activity", undefined);
  assert.equal(h.current.data, preview);
  assert.equal(
    h.current.isLoading,
    false,
    "keep controls mounted during expansion",
  );
  seasonId = "second";
  h.rerender();
  assert.deepEqual(h.current.data, []);
  assert.equal(h.current.isLoading, true);
});

void test("a season without picks falls back to the most recent populated template", () => {
  const history = ["current", "prior", "older"];
  const prior = [{ id: "prior-pick" }];
  assert.deepEqual(
    selectDraftTemplate(history, {
      current: [],
      prior,
      older: [{ id: "older-pick" }],
    }),
    { data: prior, isLoading: false },
  );
  assert.equal(selectDraftTemplate(history, { prior }).isLoading, true);
});

const recordTeams = [
  { id: "a", seasonId: "first", ownerId: "owner" },
  { id: "b", seasonId: "second", ownerId: "owner" },
  { id: "c", seasonId: "second", ownerId: "rival" },
  { id: "d", seasonId: "future", ownerId: "owner" },
] as GSHLTeam[];
const recordSeasons = ["first", "second", "future"].map((id) => ({
  id,
  startDate: id === "future" ? "2999-01-01" : "2015-01-01",
})) as Season[];

void test("owner season summaries subscribe only to started seasons for the selected owner", (t) => {
  const h = mount(t, () =>
    useOwnerSeasons(
      {
        currentTeam: recordTeams[0]!,
        allTeams: recordTeams,
        seasons: recordSeasons,
      },
      false,
    ),
  );
  assert.deepEqual([...h.subscriptions], ["frontend:teamSeasonStats"]);
  const requests = new Set(
    h.transport.mock.calls.map((call) => JSON.stringify(call.arguments[1])),
  );
  assert.deepEqual(
    requests,
    new Set(
      recordTeams.slice(0, 2).map((team) =>
        JSON.stringify({
          where: {
            seasonId: team.seasonId,
            gshlTeamId: team.id,
            seasonType: "RS",
          },
        }),
      ),
    ),
  );
  assert.equal(h.current.isLoading, true);
  h.publish("frontend:teamSeasonStats", []);
  assert.equal(h.current.isLoading, false);
  assert.equal(h.current.rows.length, 2);
});

void test("one year of player records skips career splits and limits profiles and award totals to rostered players", (t) => {
  const h = mount(t, () =>
    useRecordBookPlayers(
      {
        currentTeam: recordTeams[0]!,
        allTeams: recordTeams,
        seasons: recordSeasons,
      },
      "second",
      "season",
    ),
  );
  assert.equal(h.subscriptions.has("frontend:careerSplitsByTeams"), false);
  assert.deepEqual(
    h.current.data.allTeams.map((team) => team.id),
    ["b"],
  );
  h.publish("frontend:playerAwards", [
    { playerId: "elsewhere", award: "hart", seasonId: "second" },
  ]);
  h.publish("frontend:playerSplitStats", [
    { playerId: "onTeam", gshlTeamId: "b" },
  ]);
  assert.equal(h.subscriptions.has("frontend:playerTotalsByPlayers"), false);
  assert.equal(h.subscriptions.has("frontend:playersByIds"), true);
  assert.equal(h.subscriptions.has("frontend:players"), false);
});

for (const view of ["season", "career"] as const) {
  void test(
    "all years in " + view + " view use only owner season splits",
    (t) => {
      const h = mount(t, () =>
        useRecordBookPlayers(
          {
            currentTeam: recordTeams[0]!,
            allTeams: recordTeams.slice(0, 3),
            seasons: recordSeasons,
          },
          undefined,
          view,
        ),
      );
      assert.equal(h.subscriptions.has("frontend:careerSplitsByTeams"), false);
      h.publish("frontend:playerSplitStats", [
        { playerId: "player", gshlTeamId: "a" },
      ]);
      assert.ok(h.current.data.seasonSplits.length);
      assert.deepEqual(
        h.current.data.careerSplits,
        view === "career" ? h.current.data.seasonSplits : [],
      );
      assert.deepEqual(
        h.current.data.allTeams.map((team) => team.id),
        ["a", "b"],
      );
    },
  );
}

void test("archived captain profiles require no roster or transaction reads", (t) => {
  const [teamId, expected] = Object.entries(captainSnapshot).find(
    ([, row]) => !("through" in row),
  )!;
  const h = mount(t, () => useSeasonCaptain(teamId, recordSeasons[0]!));
  assert.deepEqual(h.current.captain, expected);
  assert.equal(h.subscriptions.size, 0);
});

void test("live captain selection skips a dropped opener and retains the replacement", async (t) => {
  const candidates = ["dropped", "eligible"].map((id) => ({
    id,
    fullName: id,
    last: "2026-12-01",
    adds: 0,
    starter: true,
    incumbent: false,
    score: 80,
  }));
  let ready = false;
  const h = mount(t, () =>
    useCaptainSelection("team", "season", ready ? [...candidates] : []),
  );
  const query = t.mock.method(
    h.client,
    "query",
    async (_ref: unknown, args: { playerId: string }) =>
      args.playerId === "dropped"
        ? [{ kind: "drop", teams: [{ id: "team" }] }]
        : [],
  );
  ready = true;
  await act(async () => h.rerender());
  h.rerender();
  assert.equal(h.current.captain?.id, "eligible");
  assert.equal(query.mock.callCount(), 2);
});
