import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { useScoreboard } from "./useWeeklySchedule";

void test("home scoreboard settles when the clock starts and week arrays are rebuilt", () => {
  const calls: string[] = [];
  const client = {
    watchQuery: (
      query: FunctionReference<"query">,
      args: { weekIds: string[] },
    ) => ({
      localQueryResult: () =>
        getFunctionName(query) === "schedule:scoreboard"
          ? args.weekIds.map((weekId) => ({
              weekId,
              matchups: [
                { homeRank: 1, awayRank: weekId === "next" ? null : 2 },
              ],
            }))
          : [],
      onUpdate: () => {
        calls.push(getFunctionName(query) + ":" + args.weekIds.join(","));
        return () => undefined;
      },
      journal: () => undefined,
    }),
  } as unknown as ConvexReactClient;
  function Scoreboard({ today, week }: { today: string; week: string }) {
    const result = useScoreboard(
      "season",
      today ? ["previous", week] : [],
      today,
    );
    return createElement(
      "div",
      null,
      String(result.forWeek(week).data.matchups.length),
    );
  }
  const render = (today: string, week = "current") =>
    createElement(ConvexProvider, { client }, [
      createElement(Scoreboard, { key: "home", today, week }),
    ]);
  let root!: ReturnType<typeof create>;
  act(() => {
    root = create(render(""));
  });
  try {
    assert.equal(calls.length, 0);
    act(() => root.update(render("2026-12-19")));
    act(() => root.update(render("2026-12-19")));
    assert.deepEqual(calls.slice().sort(), [
      "schedule:scoreboard:previous,current",
    ]);
    act(() => root.update(render("2026-12-20", "next")));
    assert.ok(calls.includes("frontend:scoreboardPower:next"));
    assert.ok(calls.includes("schedule:scoreboard:previous,next"));
  } finally {
    act(() => root.unmount());
  }
});
