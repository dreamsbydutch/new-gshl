import assert from "node:assert/strict";
import test from "node:test";
import { assessRoles } from "./forward-roles";
import { planForwardUpdates } from "./forward-updates";

const player = {
  id: "p",
  nhlApiId: "7",
  isActive: true,
  posGroup: "F",
  nhlPos: ["C", "LW"],
};
const role = {
  nhlApiId: "7",
  ...assessRoles(
    Array.from({ length: 40 }, (_, id) => ({
      id,
      date: "2026-12-30",
      role: "LW" as const,
      draws: 0,
    })),
  ),
};
test("nightly publication only patches displayed positions and converges", () => {
  const plan = planForwardUpdates([player], [role]);
  assert.deepEqual(plan.updates, [
    { id: "p", before: ["C", "LW"], data: { nhlPos: ["LW"] } },
  ]);
  assert.deepEqual(
    planForwardUpdates([{ ...player, ...plan.updates[0].data }], [role])
      .updates,
    [],
  );
});
test("unmatched, duplicate, inactive, non-forward and thin samples do not publish", () => {
  assert.equal(planForwardUpdates([], [role]).unmatched, 1);
  const duplicate = planForwardUpdates(
    [player, { ...player, id: "q" }],
    [role],
  );
  assert.equal(duplicate.ambiguous, 1);
  assert.deepEqual(duplicate.updates, []);
  for (const changes of [
    { isActive: false },
    { posGroup: "D" },
    { nhlPos: ["G"] },
  ]) {
    assert.deepEqual(
      planForwardUpdates([{ ...player, ...changes }], [role]).updates,
      [],
    );
  }
  assert.deepEqual(
    planForwardUpdates([player], [{ nhlApiId: "7", ...assessRoles([]) }])
      .updates,
    [],
  );
  assert.throws(() => planForwardUpdates([player], [role, role]), /identity/);
});
