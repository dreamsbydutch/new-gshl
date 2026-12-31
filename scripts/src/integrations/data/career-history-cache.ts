import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { serialize, deserialize } from "node:v8";
import type { DatabaseRecord } from "./records";
import {
  careerCacheTarget,
  careerSourceRevisions,
  fetchSeasonModel,
} from "./convex-store";
import { loadCareerHistory } from "../../domains/aggregation/career-stat-aggregation";

const directory = fileURLToPath(
  new URL("../../../../.local-data/career-history/", import.meta.url),
);
const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

/** Reuse closed-season rows only while both server-side revisions still match.
 * The cache is disposable. Recheck after paged reads before publishing careers. */
export async function cachedCareerHistory(
  seasonIds: string[],
  fetchRows: Parameters<typeof loadCareerHistory>[1] = fetchSeasonModel,
  revisions = careerSourceRevisions,
  root = join(directory, careerCacheTarget()),
) {
  if (!seasonIds.length)
    return new Map<
      string,
      { splits: DatabaseRecord[]; totals: DatabaseRecord[] }
    >();
  const before = await revisions(seasonIds);
  const versions = new Map(before.map((row) => [row.seasonId, row]));
  const pending: { path: string; bytes: Buffer }[] = [];
  const history = await loadCareerHistory(seasonIds, async (model, id) => {
    const key = model === "PlayerSplitStatLine" ? "splits" : "totals";
    const version = versions.get(id)?.[key];
    if (version === undefined) throw Error("Missing career source revision");
    const path = join(root, digest(id) + "-" + key);
    const tag = JSON.stringify([1, id, key, version]);
    try {
      const bytes = await readFile(path);
      const body = bytes.subarray(64);
      if (digest(body) === bytes.subarray(0, 64).toString()) {
        const entry = deserialize(body) as {
          tag: string;
          rows: DatabaseRecord[];
        };
        if (entry.tag === tag && Array.isArray(entry.rows)) return entry.rows;
      }
    } catch {
      /* Missing or unreadable entries are cache misses. */
    }
    const rows = await fetchRows(model, id);
    const body = serialize({ tag, rows });
    pending.push({
      path,
      bytes: Buffer.concat([Buffer.from(digest(body)), body]),
    });
    return rows;
  });
  if (pending.length) {
    if (JSON.stringify(before) !== JSON.stringify(await revisions(seasonIds)))
      throw Error("Career source changed during aggregation");
    try {
      await mkdir(root, { recursive: true });
      for (const { path, bytes } of pending) {
        const temp = path + "." + randomUUID();
        await writeFile(temp, bytes, { flag: "wx" });
        await rename(temp, path);
      }
    } catch {
      console.warn("Career cache unavailable. Using verified season rows.");
    }
  }
  return history;
}
