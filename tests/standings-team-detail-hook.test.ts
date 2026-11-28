import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { useStandingsTeamDetail } from "../src/hooks/main/useStandings";

void test("team detail sends a day only when a dated server snapshot needs refreshing", async (t) => {
  const client = new ConvexReactClient("https://standings-test.convex.cloud");
  const ids = { seasonId: "season", teamId: "team" };
  const today = "2026-11-27";
  const legacy = {
    previousGames: [],
    upcomingGames: [],
    categoryRanks: [
      { label: "G", rank: 14 },
      { label: "A", rank: 13 },
    ],
  };
  let snapshot: typeof legacy & {
    asOfDay?: string;
    scheduleWindowSize?: number;
  } = legacy;
  const requests: unknown[] = [];
  const weeks = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.UTC(2026, 10, 24 + i)).toISOString().slice(0, 10);
    return { id: "w" + i, weekNum: i + 1, startDate: day, endDate: day };
  });
  const collections: Record<string, unknown[]> = {
    "frontend:weeks": weeks,
    "frontend:matchups": weeks.map((week, i) => ({
      id: "m" + i,
      weekId: week.id,
      homeTeamId: "team",
      awayTeamId: "opponent",
      isComplete: i < 3,
      homeScore: 4,
      awayScore: 2,
    })),
    "frontend:teams": [
      { id: "opponent", name: "Opponent", logoUrl: "opponent.png" },
      ...Array.from({ length: 13 }, (_, i) => ({ id: "team-" + i })),
    ],
    "frontend:teamSeasonStats": [{ gshlTeamId: "opponent", powerRk: 4 }],
  };
  let lastPlaces: string[] = [];
  let visibleIds: string[] = [];
  t.mock.method(
    client,
    "watchQuery",
    (ref: FunctionReference<"query">, args: object) => {
      if (getFunctionName(ref) !== "standings:teamDetail") {
        assert.equal(snapshot.asOfDay, undefined);
        assert.ok(getFunctionName(ref) in collections);
        return {
          localQueryResult: () => collections[getFunctionName(ref)],
          onUpdate: () => () => undefined,
        };
      }
      requests.push(args);
      if (!snapshot.asOfDay) assert.deepEqual(args, ids);
      return {
        localQueryResult: () => snapshot,
        onUpdate: () => () => undefined,
      };
    },
  );
  function Probe() {
    const { data } = useStandingsTeamDetail({ ...ids, today });
    lastPlaces =
      data?.categoryRanks
        .filter((category) => category.isLast)
        .map((category) => category.label) ?? [];
    visibleIds = data
      ? [
          ...data.previousGames,
          ...(data.currentGame ? [data.currentGame] : []),
          ...data.upcomingGames,
        ].map((game) => game.id)
      : [];
    return null;
  }
  try {
    for (const day of [undefined, today, "2026-11-26"]) {
      snapshot = day
        ? { ...legacy, asOfDay: day, scheduleWindowSize: 3 }
        : legacy;
      requests.length = 0;
      let renderer: ReactTestRenderer | undefined;
      act(() => {
        renderer = create(
          createElement(ConvexProvider, { client }, createElement(Probe)),
        );
      });
      try {
        assert.ok(requests.length > 0);
        if (!day) assert.deepEqual(lastPlaces, ["G"]);
        if (!day)
          assert.deepEqual(
            visibleIds,
            weeks.map((_, i) => "m" + i),
          );
        assert.equal(
          requests.some((args) => Object.hasOwn(args as object, "today")),
          day === "2026-11-26",
        );
      } finally {
        act(() => renderer?.unmount());
      }
    }
  } finally {
    await client.close();
  }
});
