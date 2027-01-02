import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv } from "./nhl-rating-diagnostics";

void test("CSV diagnostic inputs retain quoted commas, escaped quotes and multiline cells", () => {
  assert.deepEqual(
    parseCsv('id,name\r\n1,"A, B"\r\n2,"C ""D"""\r\n3,"E\nF"\r\n'),
    [
      { id: "1", name: "A, B" },
      { id: "2", name: 'C "D"' },
      { id: "3", name: "E\nF" },
    ],
  );
  assert.throws(() => parseCsv('id,name\n1,"bad'));
  assert.throws(() => parseCsv("id,name\n1"));
});
