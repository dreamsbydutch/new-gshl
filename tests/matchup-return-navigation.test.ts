import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useMatchupDetails } from "../src/hooks/main/useMatchupDetails";

import { useMatchups } from "../src/hooks/main/useMatchups";

for (const [label, useResult] of [
  [
    "matchup details",
    function useDetails() {
      return useMatchupDetails("matchup-a");
    },
  ],
  [
    "playoff matchup list",
    function usePlayoffList() {
      return useMatchups({ seasonId: "season-a" });
    },
  ],
] as const) {
  void test(
    label + " keeps its subscription until the return window expires",
    async (t) => {
      const client = new ConvexReactClient("https://matchup-test.convex.cloud");
      let active = 0;
      let starts = 0;
      t.mock.timers.enable({ apis: ["setTimeout"] });
      t.mock.method(client, "watchQuery", () => ({
        localQueryResult: () => (active ? null : undefined),
        onUpdate: () => {
          if (active === 0) starts++;
          active++;
          return () => {
            active--;
          };
        },
      }));
      let loading = true;
      function Probe() {
        loading = useResult().isLoading;
        return null;
      }
      const mount = () => {
        let renderer!: ReactTestRenderer;
        act(() => {
          renderer = create(
            createElement(ConvexProvider, { client }, createElement(Probe)),
          );
        });
        return renderer;
      };
      try {
        let renderer = mount();
        act(() => renderer.unmount());
        assert.equal(active, 1);
        t.mock.timers.tick(60_000);
        renderer = mount();
        assert.equal(loading, false);
        assert.equal(starts, 1);
        act(() => renderer.unmount());
        t.mock.timers.tick(89_999);
        assert.equal(active, 1);
        t.mock.timers.tick(1);
        assert.equal(active, 0);
      } finally {
        await client.close();
      }
    },
  );
}
