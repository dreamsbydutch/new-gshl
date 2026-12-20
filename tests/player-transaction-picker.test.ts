import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { PlayerTransactionList } from "../src/components/player/PlayerTransactionList";

void test("transaction picker shows moves, draft picks and signings with their icons and teams", async (t) => {
  Object.assign(globalThis, { React });
  const client = new ConvexReactClient("https://fixture.convex.cloud");
  const requests: string[] = [];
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
          teams: [{ id: "a", name: "Draft team", logoUrl: null }],
          events:
            args.playerId === "target"
              ? [
                  {
                    type: "draft",
                    seasonId: "draft",
                    id: "pick",
                    teamId: "a",
                    detail: "Round 1",
                  },
                  {
                    type: "signing",
                    seasonId: "signing",
                    id: "contract",
                    date: "2025-09-02",
                    teamId: null,
                    detail: "Two years",
                  },
                ]
              : [],
        });
      if (getFunctionName(fn) === "playerHistory:indexedTransactions") {
        requests.push(args.seasonId!);
        return Promise.resolve(args.seasonId === "trade" ? null : []);
      }
      const matches = args.playerId === "target" && args.seasonId === "trade";
      return (matches ? delayedTrade : Promise.resolve()).then(() => ({
        moves:
          matches && args.cursor
            ? ["trade", "add", "drop"].map((kind) => ({
                transactionId: kind,
                kind,
                description: kind,
                teams: [{ id: "b", name: "Team B", logoUrl: null }],
              }))
            : [],
        cursor: matches && !args.cursor ? "next" : null,
      }));
    },
  );
  const seasons = ["empty", "trade", "draft", "signing", "nhl"].map((id) => ({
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
    assert.deepEqual(requests, ["empty"]);
    assert.equal(renderer.root.findByType("select").props.value, "empty");
    const select = renderer.root.findByType("select").props as {
      onChange: (event: { target: { value: string } }) => void;
    };
    act(() => select.onChange({ target: { value: "trade" } }));
    assert.equal(renderer.root.findAllByProps({ role: "status" }).length, 1);
    await act(async () => {
      release();
      await delayedTrade;
    });
    await act(async () => {
      select.onChange({ target: { value: "draft" } });
    });
    assert.deepEqual(requests, ["empty", "trade", "draft"]);
    assert.equal(renderer.root.findAllByProps({ role: "status" }).length, 0);
    assert.deepEqual(
      renderer.root.findAllByType("option").map((o) => String(o.props.value)),
      ["empty", "trade", "draft", "signing"],
    );
    assert.equal(renderer.root.findByType("strong").children[0], "draft");
    const markup = () => JSON.stringify(renderer.toJSON());
    assert.match(markup(), /lucide-user-round/);
    assert.match(markup(), /Draft team: logo unavailable/);
    await act(async () => {
      select.onChange({ target: { value: "signing" } });
    });
    assert.match(markup(), /lucide-file-pen-line/);
    assert.doesNotMatch(markup(), /Draft team/);
    act(() => select.onChange({ target: { value: "trade" } }));
    assert.match(markup(), /text-blue-600.*lucide-move-horizontal/);
    assert.match(markup(), /text-green-600.*lucide-plus/);
    assert.match(markup(), /text-red-600.*lucide-minus/);
    assert.match(markup(), /Team B: logo unavailable/);
    await act(async () => {
      renderer.update(view("empty-player"));
    });
    assert.equal(renderer.root.findAllByType("select").length, 1);
    assert.match(JSON.stringify(renderer.toJSON()), /No recorded transactions/);
  } finally {
    act(() => renderer?.unmount());
    await client.close();
  }
});
