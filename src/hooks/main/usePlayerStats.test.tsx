import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { usePlayerTotalsByPlayers } from "./usePlayerStats";

void test("record book skips inactive queries and loads each career once in bounded groups", () => {
  const subscriptions: string[][] = [];
  const client = {
    watchQuery: (_query: unknown, { playerIds }: { playerIds: string[] }) => {
      const data = playerIds.map((playerId) => ({ playerId }));
      return {
        localQueryResult: () => data,
        onUpdate: () => {
          subscriptions.push(playerIds);
          return () => undefined;
        },
        journal: () => undefined,
      };
    },
  } as unknown as ConvexReactClient;
  const ids = Array.from({ length: 41 }, (_, index) => String(index));
  function Consumer({ enabled }: { enabled: boolean }) {
    const result = usePlayerTotalsByPlayers([...ids, "1"], enabled);
    return createElement("div", null, String(result.data.length));
  }
  const render = (enabled: boolean) =>
    createElement(ConvexProvider, { client }, [
      createElement(Consumer, { enabled, key: "totals" }),
    ]);
  let root: ReturnType<typeof create>;
  act(() => {
    root = create(render(false));
  });
  assert.equal(subscriptions.length, 0);
  act(() => root!.update(render(true)));
  assert.deepEqual(
    subscriptions.map((page) => page.length),
    [20, 20, 1],
  );
  assert.deepEqual(subscriptions.flat(), [...ids].sort());
  assert.deepEqual(root!.root.findByType("div").children, ["41"]);
  act(() => root!.unmount());
});
