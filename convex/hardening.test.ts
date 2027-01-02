import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { upsertGoogleUser } from "./authUsers";
import { complete, fail, heartbeat } from "./externalWorker";
import { owners, players, playersByIds, teams } from "./frontend";
import { MAX_PLAYER_IDS, boundedIds, boundedPage } from "./lib/requestLimits";

type Fixture = ReturnType<typeof mutationFixture>;
type Viewer = "commissioner" | "owner" | "viewer" | null;

const call = (fn: unknown, f: Fixture, args: object) =>
  invokeMutation(fn as never, f.ctx, args as never);

/** The fixture's signed-in account, acting with the given role. */
function signIn(f: Fixture, role: Viewer) {
  f.put("authUsers", "commissioner", {
    role: role ?? "viewer",
    status: role ? "active" : "disabled",
  });
}

function league() {
  const f = mutationFixture();
  f.put("owners", "o1", {
    firstName: "A",
    email: "a@example.invalid",
    owing: 40,
    isActive: true,
  });
  f.put("franchises", "f1", { ownerId: "o1", confId: "c1", isActive: true });
  f.put("teams", "t1", { seasonId: "s", franchiseId: "f1" });
  return f;
}

void test("owner emails and balances reach only the people who need them", async () => {
  const expected: [Viewer, string | null, boolean][] = [
    [null, null, false],
    ["viewer", null, false],
    ["owner", null, true],
    ["commissioner", "a@example.invalid", true],
  ];
  for (const [role, email, owing] of expected) {
    const f = league();
    signIn(f, role);
    const [owner] = (await call(owners, f, {})) as Record<string, unknown>[];
    const [team] = (await call(teams, f, {})) as Record<string, unknown>[];
    assert.equal(owner?.email, email, String(role));
    assert.equal(owner?.owing, owing ? 40 : 0, String(role));
    assert.equal(team?.ownerEmail, email, String(role));
    assert.equal(team?.ownerOwing, owing ? 40 : null, String(role));
  }
});

void test("private fields cannot be probed by filtering or sorting", async () => {
  const f = league();
  for (const args of [
    { where: { email: "a@example.invalid" } },
    { orderBy: { owing: "asc" } },
    { where: { id: "o1", email: "a@example.invalid" } },
  ])
    await assert.rejects(call(owners, f, args), /cannot be used/);
});

void test("a new Google identity cannot take over an existing email", async () => {
  const before = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = "server";
  try {
    const f = mutationFixture();
    f.put("authUsers", "u1", {
      googleSubject: "first",
      email: "a@example.invalid",
      role: "commissioner",
      status: "active",
      createdAt: 1,
    });
    const login = (googleSubject: string) =>
      call(upsertGoogleUser, f, {
        serverSecret: "server",
        googleSubject,
        email: "A@example.invalid",
      });
    await assert.rejects(login("second"), /different Google account/);
    assert.equal(f.get("u1")?.googleSubject, "first");
    await login("first");
    assert.equal(f.get("u1")?.role, "commissioner");
  } finally {
    if (before === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = before;
  }
});

void test("a worker may not report on a task after losing its lease", async () => {
  const before = process.env.BROWSER_WORKER_SECRET;
  process.env.BROWSER_WORKER_SECRET = "worker";
  try {
    const args = { workerSecret: "worker", taskId: "task", workerId: "w" };
    for (const lost of [
      { status: "leased", leaseOwner: "w", leaseExpiresAt: 1 },
      { status: "leased", leaseOwner: "x", leaseExpiresAt: Date.now() + 1e6 },
      {
        status: "completed",
        leaseOwner: "w",
        leaseExpiresAt: Date.now() + 1e6,
      },
    ]) {
      const f = mutationFixture();
      f.put("externalTasks", "task", lost);
      await assert.rejects(call(heartbeat, f, args), /not owned/);
      await assert.rejects(
        call(complete, f, { ...args, chunks: [] }),
        /not owned/,
      );
      await assert.rejects(call(fail, f, { ...args, error: "x" }), /not owned/);
      assert.equal(f.get("task")?.status, lost.status);
    }
  } finally {
    if (before === undefined) delete process.env.BROWSER_WORKER_SECRET;
    else process.env.BROWSER_WORKER_SECRET = before;
  }
});

void test("browser requests have a ceiling", async () => {
  const f = league();
  const ids = Array.from({ length: MAX_PLAYER_IDS + 1 }, (_, i) => `p${i}`);
  await assert.rejects(call(playersByIds, f, { ids }), /at most/);
  assert.deepEqual(boundedIds(["a", "a", "b"], 2, "players"), ["a", "b"]);
  const size = (numItems: number) =>
    boundedPage({ cursor: null, numItems }, 50).numItems;
  assert.deepEqual([20, 9999, 0, -5, NaN].map(size), [20, 50, 1, 1, 1]);
});

void test("player lists leave out details no screen shows", async () => {
  const f = league();
  f.put("players", "p1", {
    fullName: "P",
    birthday: 0,
    nhlSigningAgent: "Agent",
    currentRating: 80,
  });
  for (const rows of [
    await call(players, f, {}),
    await call(playersByIds, f, { ids: ["p1"] }),
  ]) {
    const [player] = rows as Record<string, unknown>[];
    assert.equal(player?.currentRating, 80);
    assert.equal("birthday" in player, false);
    assert.equal("nhlSigningAgent" in player, false);
  }
});
