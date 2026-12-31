import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const stories = "https://forge-dapi.d3.nhle.com/v2/content/en-us/stories";
type Story = {
  slug: string;
  tags: { slug: string }[];
  parts?: { type: string; content?: string }[];
};

async function get<T>(url: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await delay(200 * 2 ** attempt);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error("NHL preview HTTP " + response.status);
      return (await response.json()) as T;
    } catch (error) {
      if (attempt >= 3) throw error;
    }
  }
}

function gameId(item: Story) {
  return Number(
    item.tags.find((t) => /^gameid-\d{10}$/.test(t.slug))?.slug.slice(7),
  );
}

export async function loadPreviews(directory: string, ids: number[]) {
  await mkdir(directory, { recursive: true });
  const previews = new Map<number, string>();
  const file = (id: number) => join(directory, id + ".txt");
  const missing = new Set<number>();
  for (const id of ids) {
    try {
      previews.set(id, await readFile(file(id), "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      missing.add(id);
    }
  }
  const year = Math.floor(Math.min(...ids) / 1e6);
  for (let skip = 0; missing.size && skip < 10000; skip += 100) {
    const { items } = await get<{ items: Story[] }>(
      stories + "?tags.slug=game-preview&$limit=100&$skip=" + skip,
    );
    const candidates = items.filter(
      (i) =>
        missing.has(gameId(i)) &&
        i.tags.some((t) => t.slug === "nhl-created") &&
        /^[a-z0-9-]+$/.test(i.slug),
    );
    for (const item of candidates) {
      const id = gameId(item);
      if (!missing.has(id)) continue;
      const full = await get<Story>(stories + "/" + item.slug);
      if (gameId(full) !== id) continue;
      const content = full.parts
        ?.filter((p) => p.type === "markdown")
        .map((p) => p.content)
        .join("\n");
      if (!content || !/projected lineup/i.test(content)) continue;
      await writeFile(file(id), content);
      previews.set(id, content);
      missing.delete(id);
    }
    const games = items.map(gameId).filter(Number.isFinite);
    if (items.length < 100 || (games.length && Math.max(...games) < year * 1e6))
      break;
  }
  return previews;
}
