import assert from "node:assert/strict";
import test from "node:test";
import { isStoredId } from "./ids";

void test("only id-shaped values are looked up", () => {
  assert.equal(isStoredId("m9774darbpss4t79nxdbe871318and9f"), true);
  for (const value of ["garbage", "", null, undefined, "M9774DARBPSS4T79"])
    assert.equal(isStoredId(value), false);
});
