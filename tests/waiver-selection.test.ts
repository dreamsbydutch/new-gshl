import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { useWaiverSelection } from "../src/hooks/features/useWaiverSelection";

function setup(saved = true) {
  const calls: unknown[][] = [];
  const submit = (...args: unknown[]) => {
    calls.push(args);
    return Promise.resolve(saved);
  };
  const actions = {
    data: {
      canEdit: true,
      main: ["g1", "g2"],
      bids: [],
      adds: 0,
      reserved: 0,
      moves: 4,
    },
    pending: false,
    clearError: () => undefined,
    claim: submit,
    drop: submit,
  } as unknown as Parameters<typeof useWaiverSelection>[0];
  const players = ["g1", "g2", "reserve"].map((id) => ({
    id,
    nhlPos: ["G"],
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

void test("a failed bid keeps the selected reserve and can be changed to an open spot", async () => {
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
  assert.equal(ui.current.openReserve, true);
  act(() => ui.current.toggleOpening("reserve"));
  await act(async () => ui.current.confirm());
  assert.deepEqual(ui.calls, [
    ["incoming", "window", "reserve", "reserve"],
    ["incoming", "window", "reserve", ""],
  ]);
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
