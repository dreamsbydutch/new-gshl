import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  auditReferenceMargins,
  draftDiscrepancyRecord,
  referenceSha256,
  replayMargin,
  type DiscrepancyRecord,
  type MarketReference,
} from "./fantasy-market-reference-audit";
import type { Side } from "../../runtime/nhl-fantasy-impact";

const runtime = (name: string) =>
  JSON.parse(
    readFileSync(new URL("../../runtime/" + name, import.meta.url), "utf8"),
  ) as unknown;

const keys = [
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "TOI",
  "SA",
  "SV",
  "qualified",
];
const line = (over: Partial<Side> = {}): Side => ({
  G: 10,
  A: 20,
  P: 30,
  PPP: 8,
  SOG: 100,
  HIT: 40,
  BLK: 30,
  W: 2,
  GA: 6,
  TOI: 180,
  SA: 90,
  SV: 84,
  qualified: true,
  ...over,
});
const row = (year: number, margin: number, home: Side, away: Side) => [
  year,
  margin,
  ...keys.map((k) => Number(home[k as keyof Side])),
  ...keys.map((k) => Number(away[k as keyof Side])),
];
function bound(
  reference: MarketReference,
  discrepancies: DiscrepancyRecord["discrepancies"] = [],
): DiscrepancyRecord {
  return { referenceSha256: referenceSha256(reference), discrepancies };
}

void test("shipped reference reproduces except its reviewed discrepancies", () => {
  const reference = runtime("fantasy-market-reference.json") as MarketReference;
  const record = runtime(
    "fantasy-market-reference-discrepancies.json",
  ) as DiscrepancyRecord;
  const result = auditReferenceMargins(reference, record);
  assert.deepEqual(result.failures, []);
  assert.equal(result.games, 941);
  assert.equal(result.mismatches.length, 10);
  // The 2026 profile trains on the 794 earlier games, which hold all ten.
  assert.equal(reference.games.filter(([year]) => year < 2026).length, 794);
  assert.ok(result.mismatches.every((d) => d.year < 2026));
  assert.deepEqual(
    result.mismatches.find((d) => d.index === 659),
    { index: 659, year: 2023, stored: -6, replay: 2, cause: record.discrepancies.find((d) => d.index === 659)!.cause },
  );
});

void test("replay scores ten categories with the two-appearance forfeit", () => {
  assert.equal(replayMargin(line(), line()), 0);
  assert.equal(replayMargin(line({ G: 11, P: 31 }), line()), 2);
  // Equal ratios from different workloads tie; lower GAA and higher SVP win.
  assert.equal(replayMargin(line({ GA: 3, TOI: 90, SA: 45, SV: 42 }), line()), 0);
  assert.equal(replayMargin(line({ GA: 5 }), line({ SV: 85 })), 0);
  assert.equal(replayMargin(line({ W: 3, GA: 5, SV: 85 }), line()), 3);
  // A side below the minimum forfeits W, GAA and SVP even with better ratios.
  assert.equal(replayMargin(line(), line({ qualified: false, GA: 0, W: 5 })), 3);
  assert.equal(
    replayMargin(line({ qualified: false }), line({ qualified: false, W: 0 })),
    0,
  );
  // Two-decimal TOI rounding noise is not a category decision.
  assert.equal(
    replayMargin(line({ GA: 3, TOI: 0.1 + 0.2 }), line({ GA: 30, TOI: 3 })),
    0,
  );
});

void test("audit rejects unreviewed, stale, unbound and malformed differences", () => {
  const reference: MarketReference = {
    keys,
    games: [
      row(2024, 0, line(), line()),
      row(2024, -6, line({ G: 11, P: 31 }), line()),
    ],
  };
  const known = { index: 1, year: 2024, stored: -6, replay: 2, cause: "Reviewed official correction" };
  assert.deepEqual(auditReferenceMargins(reference, bound(reference, [known])).failures, []);

  assert.deepEqual(auditReferenceMargins(reference, bound(reference)).failures, [
    "Game 1 (2024) stores -6 but replays 2",
  ]);
  assert.match(
    auditReferenceMargins(reference, bound(reference, [{ ...known, replay: 1 }])).failures.join(),
    /no longer matches/,
  );
  assert.match(
    auditReferenceMargins(reference, bound(reference, [known, { ...known, index: 0, stored: 0, replay: 1 }])).failures.join(),
    /Discrepancy 0 now reproduces/,
  );
  assert.match(
    auditReferenceMargins(reference, { referenceSha256: "old", discrepancies: [known] }).failures.join(),
    /bound to old/,
  );
  assert.match(
    auditReferenceMargins(reference, bound(reference, [{ ...known, cause: "UNREVIEWED" }])).failures.join(),
    /needs a reviewed cause/,
  );
  assert.match(
    auditReferenceMargins(reference, bound(reference, [known, { ...known, index: 9 }])).failures.join(),
    /9 is outside/,
  );
  const malformed = { keys, games: [row(2024, 0, line({ P: 29 }), line())] };
  assert.match(
    auditReferenceMargins(malformed, bound(malformed)).failures.join(),
    /home totals are inconsistent/,
  );
});

void test("draft record lists candidate differences for review and fails until reviewed", () => {
  const reference: MarketReference = {
    keys,
    games: [row(2027, 4, line({ SOG: 101 }), line())],
  };
  const draft = draftDiscrepancyRecord(reference);
  assert.deepEqual(draft, {
    referenceSha256: referenceSha256(reference),
    discrepancies: [{ index: 0, year: 2027, stored: 4, replay: 1, cause: "UNREVIEWED" }],
  });
  assert.match(auditReferenceMargins(reference, draft).failures.join(), /needs a reviewed cause/);
});
