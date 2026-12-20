import assert from "node:assert/strict";
import test from "node:test";
import { dailyPlayers } from "./maintenanceScope";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";

void test("daily identities require operator access and retain roster metadata and duplicate IDs", async (t) => {
  const prior = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = "fixture";
  t.after(() => {
    if (prior === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = prior;
  });
  const f = mutationFixture();
  f.put("players", "roster", {
    fullName: "Roster",
    nhlTeam: ["TOR"],
    nhlPos: ["C"],
    isActive: true,
    salary: 500,
  });
  for (const id of ["one", "two", "other"])
    f.put("players", id, { nhlApiId: id === "other" ? "2" : "1" });
  const args = {
    serverSecret: "fixture",
    playerIds: ["roster"],
    nhlIds: ["1"],
  };
  await assert.rejects(
    invokeMutation(dailyPlayers, f.ctx, { ...args, serverSecret: "wrong" }),
    /Unauthorized/,
  );
  await assert.rejects(
    invokeMutation(dailyPlayers, f.ctx, {
      ...args,
      nhlIds: Array<string>(101).fill("1"),
    }),
    /scope/,
  );
  const rows = (await invokeMutation(dailyPlayers, f.ctx, args)) as Record<
    string,
    unknown
  >[];
  assert.deepEqual(
    rows.map((row) => row.id),
    ["roster", "one", "two"],
  );
  assert.deepEqual(rows[0]?.nhlTeam, ["TOR"]);
  assert.deepEqual(rows[0]?.nhlPos, ["C"]);
  assert.equal(rows[0]?.salary, undefined);
});
