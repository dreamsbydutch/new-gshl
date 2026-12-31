import assert from "node:assert/strict";

// Run from the repository root with node --import tsx tools/benchmark-lineups.mjs.
import { performance } from "node:perf_hooks";
import { lineupBuilder } from "../scripts/src/runtime/lineup-builder.ts";
import { generateLineupAssignments } from "../src/lib/utils/features/draft-admin.ts";
import { planLineupBackfill } from "../scripts/src/domains/lineup/backfill-plan.ts";
const positions = [
  ["LW", "C"],
  ["C"],
  ["RW", "LW"],
  ["D"],
  ["G"],
  ["D"],
  ["RW"],
];
const pools = Array.from({ length: 10 }, (_, k) =>
  Array.from({ length: 17 }, (_, i) => ({
    id: String(i),
    playerId: String(i),
    nhlPos: positions[(i + k) % positions.length],
    overallRating: 90 - i,
    Rating: 10 - ((i * 7 + k) % 16),
    dailyPos: "BN",
    GP: 1,
  })),
);
function measure(label, run, n = 200) {
  for (let i = 0; i < Math.min(30, Math.ceil(n / 5)); i++) run(i % 10);
  const times = Array.from({ length: n }, (_, i) => {
    const start = performance.now();
    run(i % 10);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.log(label, {
    samples: n,
    medianMs: times[Math.ceil(n * 0.5) - 1].toFixed(3),
    p95Ms: times[Math.ceil(n * 0.95) - 1].toFixed(3),
  });
}
for (const count of [7, 12, 17]) {
  const days = pools.map((pool, k) =>
    pool.map((p, i) => ({ ...p, GP: Number((i + k) % 17 < count) })),
  );
  measure("daily " + count + " appearances", (i) =>
    lineupBuilder.optimizeLineup(days[i]),
  );
}
const pinned = pools.map((pool) =>
  lineupBuilder
    .optimizeLineup(pool)
    .map((p) => ({ ...p, dailyPos: p.bestPos })),
);
measure("daily pinned starters", (i) =>
  lineupBuilder.optimizeLineup(pinned[i]),
);
const reserved = pools.map((pool) =>
  pool.map((p, i) => ({ ...p, lineupPos: i < 2 ? "IR+" : "BN" })),
);
measure("weighted draft with two reserves", (i) =>
  generateLineupAssignments(reserved[i]),
);
const conflict = pools[0].slice(0, 3).map((p) => ({ ...p, dailyPos: "C" }));
assert.throws(
  () => lineupBuilder.optimizeLineup(conflict),
  /Unable to reserve/,
);
measure("weighted draft", (i) => generateLineupAssignments(pools[i]));
const rows = Array.from({ length: 300 }, (_, i) =>
  pools[i % 10].map((p) => ({
    ...p,
    id: i + "-" + p.id,
    seasonId: "s",
    gshlTeamId: String(i % 10),
    date: new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 10)))
      .toISOString()
      .slice(0, 10),
  })),
).flat();
const slots = lineupBuilder.buildLineupStructureFromRosterSpots();
measure(
  "backfill planning 5100 rows",
  () => planLineupBackfill(rows, rows, slots, []),
  40,
);

const changes = new Map(
  planLineupBackfill(rows, rows, slots, []).patches.map((p) => [p.id, p.patch]),
);
const saved = rows.map((r) => ({ ...r, ...changes.get(r.id) }));
assert.equal(planLineupBackfill(saved, saved, slots, []).patches.length, 0);
measure(
  "unchanged backfill 5100 rows",
  () => planLineupBackfill(saved, saved, slots, []),
  40,
);
