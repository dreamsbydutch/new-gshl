import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonToConvex, type JSONValue } from "convex/values";

type ConditionalRows = { digest?: string; payload?: string; oversized?: true };
const checksum = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const directory = fileURLToPath(
  new URL("../../../../.local-data/historical-season-cache/", import.meta.url),
);

/** Local bytes are usable only when a live conditional read confirms their digest. */
export async function readHistoricalSeason<T>(
  scope: readonly string[],
  read: (knownDigest?: string) => Promise<ConditionalRows>,
  cacheDirectory = directory,
): Promise<T[] | null> {
  const file = join(cacheDirectory, checksum(JSON.stringify(scope)) + ".json");
  let cached: ConditionalRows | undefined;
  try {
    const candidate = JSON.parse(
      await readFile(file, "utf8"),
    ) as ConditionalRows;
    if (
      typeof candidate.payload === "string" &&
      checksum(candidate.payload) === candidate.digest
    )
      cached = candidate;
  } catch {
    // Missing, unreadable or invalid local entries use the live source.
  }
  const result = await read(cached?.digest);
  if (result.oversized) return null;
  const payload =
    result.payload ??
    (result.digest === cached?.digest ? cached?.payload : undefined);
  if (typeof payload !== "string" || checksum(payload) !== result.digest)
    throw Error("Historical season cache digest mismatch");
  const rows = jsonToConvex(JSON.parse(payload) as JSONValue) as T[];
  if (!Array.isArray(rows)) throw Error("Invalid historical season rows");
  if (result.digest !== cached?.digest) {
    const pending = file + "." + randomUUID();
    try {
      await mkdir(cacheDirectory, { recursive: true });
      await writeFile(
        pending,
        JSON.stringify({ digest: result.digest, payload }),
        { flag: "wx", mode: 0o600 },
      );
      await rename(pending, file);
    } catch {
      await rm(pending, { force: true }).catch(() => {});
    }
  }
  return rows;
}
