#!/usr/bin/env node
// Compare the live production Convex functions with this checkout by name.
// Read-only: it runs `convex function-spec --prod` and reads local files.
//   node compare-live-functions.mjs [--spec saved-spec.json]
// Exit 0: nothing live is missing here. 1: a deploy would delete live
// functions. 2: the comparison could not run.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const fail = (message) => {
  console.error(message);
  process.exit(2);
};
if (!existsSync(path.join(root, "convex/schema.ts")))
  fail("Run from the repository root.");

const args = process.argv.slice(2);
if (args.length && (args[0] !== "--spec" || args.length !== 2))
  fail("Usage: compare-live-functions.mjs [--spec saved-spec.json]");

let spec;
try {
  spec = JSON.parse(
    args[1]
      ? readFileSync(args[1], "utf8")
      : execFileSync(
          process.execPath,
          ["node_modules/convex/bin/main.js", "function-spec", "--prod"],
          {
            cwd: root,
            encoding: "utf8",
            maxBuffer: 64 * 1024 * 1024,
            timeout: 60_000,
          },
        ),
  );
} catch (error) {
  fail(`Could not read the production function spec: ${error.message}`);
}

function sources(directory, extensions) {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        extensions.test(entry.name) &&
        !/\.test\.|\.d\.ts$/.test(entry.name),
    )
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// Every exported call, as module:function -> the function that built it. Some
// Convex functions come from local factories such as list("weeks").
const local = new Map();
const convexRoot = path.join(root, "convex");
let httpSource = "";
for (const file of sources(convexRoot, /\.ts$/)) {
  const relative = path.relative(convexRoot, file).replaceAll("\\", "/");
  if (relative.startsWith("_generated/")) continue;
  const text = readFileSync(file, "utf8");
  if (relative === "http.ts") httpSource = text;
  const module = relative.replace(/\.ts$/, "");
  for (const match of text.matchAll(
    /^export const (\w+)(?:\s*:[^=]+)?\s*=\s*(\w+)\s*\(/gm,
  ))
    local.set(`${module}:${match[1]}`, match[2]);
}

const live = new Set();
const routes = [];
for (const item of spec.functions) {
  if (item.functionType === "HttpAction") routes.push(item);
  else live.add(item.identifier.replace(/\.js:/, ":"));
}
if (!live.size || !local.size)
  fail("One side of the comparison is empty; nothing was compared.");

const webText = sources(path.join(root, "src"), /\.tsx?$/)
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const usedByWeb = (id) =>
  new RegExp(`\\bapi\\.${id.replace(/[/:]/g, "\\.")}\\b`).test(webText);

const missing = [...live].filter((id) => !local.has(id)).sort();
const missingRoutes = routes
  .filter((route) => !httpSource.includes(`"${route.path}"`))
  .map((route) => `${route.method} ${route.path}`);
// A builder counts as Convex when its name says so or a live function uses it.
const builders = new Set(
  [...local].filter(([id]) => live.has(id)).map(([, builder]) => builder),
);
const functions = [...local]
  .filter(
    ([, builder]) =>
      builders.has(builder) ||
      /(?:query|mutation|action)(?:Generic)?$/i.test(builder),
  )
  .map(([id]) => id);
const added = functions.filter((id) => !live.has(id)).sort();

console.log(
  `Live: ${live.size} functions, ${routes.length} HTTP routes. Checkout: ${functions.length} functions.`,
);
console.log(
  `\nLive but missing here (a deploy deletes these): ${missing.length + missingRoutes.length}`,
);
for (const id of [...missing, ...missingRoutes]) console.log(`  ${id}`);
console.log(`\nHere but not live (a deploy adds these): ${added.length}`);
for (const id of added) console.log(`  ${id}${usedByWeb(id) ? "  [web]" : ""}`);
console.log(
  "\nNames only. Arguments, return shapes and bodies were not compared.",
);
process.exit(missing.length || missingRoutes.length ? 1 : 0);
