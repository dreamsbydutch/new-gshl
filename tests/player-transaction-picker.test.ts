import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { PlayerTransactionList } from "../src/components/player/PlayerTransactionList";

void test("transaction picker offers only seasons with this player's Yahoo moves or draft picks", async (t) => {
  Object.assign(globalThis, { React });
  const client = new ConvexReactClient("https://fixture.convex.cloud");
  let release!: () => void;
  const delayedTrade = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(
    client,
    "query",
    (
      fn: FunctionReference<"query">,
      args: { playerId: string; seasonId?: string; cursor?: string | null },
    ) => {
      if (getFunctionName(fn) === "playerHistory:summary")
        return Promise.resolve({
          teams: [],
          events:
            args.playerId === "target"
              ? [
                  {
                    type: "draft",
                    seasonId: "draft",
                    id: "pick",
                    detail: "Round 1",
                  },
                ]
              : [],
        });
      const matches = args.playerId === "target" && args.seasonId === "trade";
      return (matches ? delayedTrade : Promise.resolve()).then(() => ({
        moves:
          matches && args.cursor
            ? [{ transactionId: "move", kind: "trade", description: "Traded" }]
            : [],
        cursor: matches && !args.cursor ? "next" : null,
      }));
    },
  );
  const seasons = ["empty", "trade", "draft", "nhl"].map((id) => ({
    id,
    name: id,
    isActive: id === "empty",
    nhlOnly: id === "nhl",
  }));
  const view = (playerId: string) =>
    React.createElement(
      ConvexProvider,
      { client },
      React.createElement(PlayerTransactionList, {
        key: playerId,
        playerId,
        seasons,
        initialSeasonId: "empty",
      }),
    );
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => {
      renderer = create(view("target"));
    });
    assert.equal(renderer.root.findAllByProps({ role: "status" }).length, 1);
    assert.equal(renderer.root.findByType("select").props.value, "draft");
    const select = renderer.root.findByType("select").props as {
      onChange: (event: { target: { value: string } }) => void;
    };
    act(() => select.onChange({ target: { value: "draft" } }));
    await act(async () => {
      release();
      await delayedTrade;
    });
    assert.equal(renderer.root.findAllByProps({ role: "status" }).length, 0);
    assert.deepEqual(
      renderer.root.findAllByType("option").map((o) => String(o.props.value)),
      ["trade", "draft"],
    );
    assert.equal(renderer.root.findByType("strong").children[0], "draft");
    await act(async () => {
      renderer.update(view("empty-player"));
    });
    assert.equal(renderer.root.findAllByType("select").length, 0);
    assert.match(JSON.stringify(renderer.toJSON()), /No recorded transactions/);
  } finally {
    act(() => renderer?.unmount());
    await client.close();
  }
});
