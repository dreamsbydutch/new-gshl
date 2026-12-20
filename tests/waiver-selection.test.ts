import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { useWaiverSelection } from "../src/hooks/features/useWaiverSelection";

function setup(
  saved = true,
  reserveCount = 8,
  main = ["g1", "g2"],
  bids: object[] = [],
) {
  const calls: unknown[][] = [];
  const submit = (...args: unknown[]) => {
    calls.push(args);
    return Promise.resolve(saved);
  };
  const actions = {
    data: {
      canEdit: true,
      main,
      bids,
      adds: 0,
      reserved: 0,
      moves: 4,
    },
    pending: false,
    clearError: () => undefined,
    claim: submit,
    drop: submit,
  } as unknown as Parameters<typeof useWaiverSelection>[0];
  const players = [
    ...main,
    ...Array.from({ length: reserveCount }, (_, i) =>
      i ? "r" + i : "reserve",
    ),
  ].map((id) => ({
    id,
    fullName: id,
    nhlPos: [id.startsWith("d") ? "D" : "G"],
  })) as unknown as Parameters<typeof useWaiverSelection>[1];
  let selection!: ReturnType<typeof useWaiverSelection>;
  function Harness() {
    selection = useWaiverSelection(actions, players, new Set(["g1"]));
    return null;
  }
  act(() => {
    create(createElement(Harness));
  });
  const player = {
    id: "incoming",
    name: "Incoming",
    positions: ["G"],
    windowId: null,
  } as unknown as NonNullable<typeof selection.incoming>;
  return {
    get current() {
      return selection;
    },
    player,
    calls,
  };
}

void test("waiver and roster cards toggle without submitting, then confirm a single replacement", async () => {
  const ui = setup();
  act(() => ui.current.choose(ui.player));
  assert.equal(ui.current.ready, false);
  act(() => ui.current.toggleDrop("g1"));
  assert.equal(ui.current.buyout, true);
  act(() => ui.current.toggleDrop("g1"));
  assert.equal(ui.current.buyout, false);
  assert.equal(ui.current.ready, false);
  act(() => ui.current.toggleDrop("reserve"));
  act(() => ui.current.choose(ui.player));
  assert.equal(ui.current.target, null);
  assert.equal(ui.current.drop, undefined);
  act(() => ui.current.choose(ui.player));
  act(() => ui.current.toggleDrop("g1"));
  assert.deepEqual(ui.calls, []);
  await act(async () => ui.current.confirm());
  assert.deepEqual(ui.calls, [["incoming", null, "main", "g1"]]);
  assert.equal(ui.current.target, null);
});

void test("a failed replacement bid retains the selected reserve and cannot bypass a full tier", async () => {
  const ui = setup(false);
  act(() =>
    ui.current.choose({
      ...ui.player,
      windowId: "window" as NonNullable<typeof ui.player.windowId>,
    }),
  );
  act(() => ui.current.toggleDrop("reserve"));
  await act(async () => ui.current.confirm());
  assert.equal(ui.current.drop?.id, "reserve");
  assert.equal(ui.current.openMain, false);
  assert.equal(ui.current.openReserve, false);
  await act(async () => ui.current.addTo("reserve"));
  assert.deepEqual(ui.calls, [["incoming", "window", "reserve", "reserve"]]);
});

void test("open destinations submit immediately without choosing a drop", async () => {
  for (const tier of ["main", "reserve"] as const) {
    const ui = setup(true, 7, ["g1"]);
    act(() => ui.current.choose(ui.player));
    assert.equal(ui.current.openMain, true);
    assert.equal(ui.current.openReserve, true);
    act(() => ui.current.toggleDrop("g1"));
    assert.equal(ui.current.drop, undefined);
    await act(async () => ui.current.addTo(tier));
    assert.deepEqual(ui.calls, [["incoming", null, tier, ""]]);
    assert.equal(ui.current.target, null);
  }
});

void test("only eligible openings can be claimed, including slots reserved by bids", async () => {
  const ui = setup(true, 7);
  act(() => ui.current.choose(ui.player));
  assert.equal(ui.current.openMain, false);
  assert.equal(ui.current.openReserve, true);
  await act(async () => ui.current.addTo("main"));
  assert.deepEqual(ui.calls, []);
  const pending = setup(
    true,
    7,
    ["g1"],
    [{ playerId: "bid", tier: "reserve", positions: ["D"] }],
  );
  act(() => pending.current.choose(pending.player));
  assert.equal(pending.current.openReserve, false);
  assert.equal(pending.current.openMain, true);
  const full = setup(
    true,
    8,
    ["g1"],
    [{ playerId: "bid", tier: "main", positions: ["G"] }],
  );
  act(() => full.current.choose(full.player));
  assert.equal(full.current.needsDrop, true);
});

void test("an incompatible starter is flagged and never submitted", async () => {
  const ui = setup(true, 8, ["g1", "g2", "d1"]);
  act(() => ui.current.choose(ui.player));
  act(() => ui.current.toggleDrop("d1"));
  assert.match(ui.current.problem, /can’t replace/);
  assert.equal(ui.current.ready, false);
  await act(async () => ui.current.confirm());
  assert.deepEqual(ui.calls, []);
  act(() => ui.current.toggleDrop("reserve"));
  await act(async () => ui.current.confirm());
  assert.deepEqual(ui.calls, [["incoming", null, "reserve", "reserve"]]);
});

void test("standalone drops warn only for contracted selections", async () => {
  const ui = setup();
  act(() => ui.current.choose("drop"));
  act(() => ui.current.toggleDrop("g2"));
  assert.equal(ui.current.buyout, false);
  act(() => ui.current.toggleDrop("g1"));
  assert.equal(ui.current.buyout, true);
  await act(async () => ui.current.confirm());
  assert.deepEqual(ui.calls, [["g1"]]);
});
