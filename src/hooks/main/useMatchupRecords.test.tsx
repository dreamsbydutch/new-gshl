import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { useMatchupRecords } from "./useMatchupRecords";

void test("matchup comparisons require intent and can recover without reloading scores", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    value: new EventTarget(),
    configurable: true,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++calls === 1
      ? new Response(null, { status: 503 })
      : Response.json({ badges: [], scope: "league" }),
  );
  let state!: ReturnType<typeof useMatchupRecords>;
  function Consumer({ id }: { id: string }) {
    state = useMatchupRecords(id, "2020-01-01", "2020-01-07");
    return null;
  }
  let root!: ReturnType<typeof create>;
  act(() => {
    root = create(createElement(Consumer, { id: "one" }));
  });
  try {
    assert.equal(calls, 0);
    await act(async () => state.toggle());
    assert.equal(state.error, true);
    await act(async () => state.toggle());
    assert.equal(state.records?.scope, "league");
    act(() => root.update(createElement(Consumer, { id: "two" })));
    assert.equal(state.enabled, false);
    assert.equal(state.records, null);
    assert.equal(calls, 2);
  } finally {
    act(() => root.unmount());
  }
});
