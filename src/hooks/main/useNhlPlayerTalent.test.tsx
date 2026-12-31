import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { useNhlPlayerTalent } from "./useNhlPlayerTalent";
import { useNhlContractTalent } from "./useNhlContractTalent";
import { nhlSeasonStartYear } from "../../lib/utils/core/league-day";

void test("nightly WAR skips population reads and historical queries stay scoped", () => {
  assert.equal(nhlSeasonStartYear("2026-06-30"), 2025);
  assert.equal(nhlSeasonStartYear("2026-07-01"), 2026);
  const seasons = [2024, 2025, 2026].map((seasonStartYear) => ({
    seasonStartYear,
    id: String(seasonStartYear),
  }));
  const calls: string[] = [];
  const client = {
    watchQuery: (
      query: FunctionReference<"query">,
      args: { seasonId?: string },
    ) => ({
      localQueryResult: () =>
        getFunctionName(query).endsWith(":rosterSeasons") ? seasons : undefined,
      onUpdate: () => {
        if (args.seasonId) calls.push(args.seasonId);
        return () => undefined;
      },
      journal: () => undefined,
    }),
  } as unknown as ConvexReactClient;
  function Board({ year }: { year: number | null }) {
    useNhlPlayerTalent(year, 2026);
    return null;
  }
  function Contracts() {
    useNhlContractTalent(
      [
        {
          id: "a",
          nhlPlayerId: 1,
          playerName: "A",
          position: "F",
          signingDate: 0,
          startSeasonStartYear: 2024,
          expirySeasonStartYear: 2024,
          length: 1,
          seasons: [],
        },
      ],
      2026,
    );
    return null;
  }
  const render = (year: number | null) =>
    createElement(ConvexProvider, { client }, createElement(Board, { year }));
  let root!: ReturnType<typeof create>;
  act(() => {
    root = create(render(null));
  });
  try {
    assert.deepEqual(calls, []);
    act(() => root.update(render(2025)));
    assert.deepEqual(calls, ["2025"]);
    act(() =>
      root.update(
        createElement(ConvexProvider, { client }, createElement(Contracts)),
      ),
    );
    assert.deepEqual(calls, ["2025", "2024"]);
  } finally {
    act(() => root.unmount());
  }
});
