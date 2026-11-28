import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { LockerRoomHeader } from "../src/components/team/LockerRoomHeader";
import type { GSHLTeam } from "../src/lib/types";

void test("an owner can open the arena editor even when the team response omits arenaName", async () => {
  Object.assign(globalThis, { React });
  const client = new ConvexReactClient("https://arena-test.convex.cloud");
  const team = { name: "Dutch Rudders", franchiseId: "franchise" } as GSHLTeam;
  const render = (canEditArena: boolean) =>
    renderToStaticMarkup(
      React.createElement(
        ConvexProvider,
        { client },
        React.createElement(LockerRoomHeader, {
          currentTeam: team,
          canEditArena,
        }),
      ),
    );
  try {
    assert.match(render(true), /aria-label="Edit arena name"/);
    assert.match(render(false), /Dutch Rudders Arena/);
    assert.doesNotMatch(render(false), /Edit arena name/);
  } finally {
    await client.close();
  }
});
