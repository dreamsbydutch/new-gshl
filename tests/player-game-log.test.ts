import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { act, create } from "react-test-renderer";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { getFunctionName } from "convex/server";
import {
  GameLogBoundary,
  PlayerGameLog,
} from "../src/components/player/PlayerGameLog";
import { PlayerTeamLogo } from "../src/components/player/PlayerTeamLogo";

for (const failed of ["none", "playerDayStats", "playerDayHighlights"]) {
  void test("game rows survive ratings query failure: " + failed, async (t) => {
    const client = {
      watchQuery: (query: Parameters<typeof getFunctionName>[0]) => ({
        localQueryResult: () => {
          if (getFunctionName(query).endsWith(":" + failed))
            throw new Error("ratings unavailable");
          return [{ date: "2026-10-12", Rating: 81, GP: 1 }];
        },
        onUpdate: () => () => undefined,
        journal: () => undefined,
      }),
    } as unknown as ConvexReactClient;
    Object.assign(globalThis, { React, window: new EventTarget() });
    // The Node renderer doesn't run Next's image loader.
    const renderElement = React.createElement;
    t.mock.method(
      React,
      "createElement",
      (
        type: React.ElementType,
        props: object,
        ...children: React.ReactNode[]
      ) =>
        renderElement(
          type === PlayerTeamLogo ? "span" : type,
          props,
          ...children,
        ),
    );
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({
        seasonId: 20262027,
        gameLog: [
          {
            gameId: 1,
            gameDate: "2026-10-12",
            teamAbbrev: "MIN",
            opponentAbbrev: "COL",
            homeRoadFlag: "H",
            goals: 1,
          },
        ],
      }),
    );
    let root: ReturnType<typeof create>;
    await act(async () => {
      root = create(
        createElement(
          ConvexProvider,
          { client },
          createElement(PlayerGameLog, {
            playerId: "player",
            nhlApiId: "8478864",
            goalie: false,
            seasons: [{ id: "season", year: 2027, categories: ["G"] }],
          }),
        ),
      );
    });
    t.after(() => {
      act(() => root.unmount());
      Reflect.deleteProperty(globalThis, "window");
      Reflect.deleteProperty(globalThis, "React");
    });
    assert.equal(root!.root.findByType("time").props.dateTime, "2026-10-12");
    assert.ok(
      root!.root
        .findAllByType("td")
        .some((cell) => cell.children.includes("81.0")),
    );
  });
}

void test("an unexpected game log error leaves navigation mounted and allows retry", (t) => {
  Object.assign(globalThis, { React });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "React");
  });
  t.mock.method(console, "error", () => undefined);
  let failed = true;
  function Log() {
    if (failed) throw new Error("log render failed");
    return createElement("table");
  }
  let root: ReturnType<typeof create>;
  act(() => {
    root = create(
      createElement(
        "section",
        null,
        createElement("nav"),
        createElement(GameLogBoundary, null, createElement(Log)),
      ),
    );
  });
  const nav = root!.root.findByType("nav");
  assert.ok(root!.root.findByProps({ role: "alert" }));
  failed = false;
  act(() => {
    const retry = root.root.findByType("button").props.onClick as () => void;
    retry();
  });
  assert.equal(root!.root.findByType("nav"), nav);
  assert.ok(root!.root.findByType("table"));
  act(() => root.unmount());
});
