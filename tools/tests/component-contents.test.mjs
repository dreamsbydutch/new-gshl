import assert from "node:assert/strict";
import test from "node:test";
import { checkComponentContents } from "../../scripts/check-component-contents.mjs";

const check = (source) =>
  checkComponentContents("src/components/A.tsx", source);

test("flags helper functions in component files", () => {
  assert.equal(check("function formatDay(day: string) {\n}").length, 1);
  assert.equal(check("const label = (stat: string) =>\n  stat;").length, 1);
  assert.equal(
    check("const label = (stat: string): string => stat;").length,
    1,
  );
});

test("allows components, constants and local callbacks", () => {
  assert.deepEqual(
    check(
      'const control = "h-4";\nexport function Card({ id }: CardProps) {\n  const pick = (x: string) => x;\n}',
    ),
    [],
  );
});

test("flags inline props except those derived from a hook", () => {
  assert.equal(
    check("function Card({\n  id,\n}: {\n  id: string;\n}) {\n}").length,
    1,
  );
  assert.deepEqual(
    check(
      "function Card({\n  view,\n}: {\n  view: ReturnType<typeof useView>;\n}) {\n}",
    ),
    [],
  );
});
