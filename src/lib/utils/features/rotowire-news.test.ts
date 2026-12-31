import assert from "node:assert/strict";
import test from "node:test";
import { parseRotowireNews } from "./rotowire-news";

const item = (title: string, link: string, date: string) =>
  `<item><guid>nhl1</guid><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;
const feed = (...items: string[]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>RotoWire: NHL</title>${items.join("")}</channel></rss>`;
const link = "https://www.rotowire.com//hockey/player/tim-stutzle-1";
const date = "Wed, 30 Dec 2026 11:19:00 PM PST";

void test("parses RotoWire items into matchable news", () => {
  assert.deepEqual(
    parseRotowireNews(
      feed(item("Tim Stützle: Scores in Wednesday&#39;s win", link, date)),
    ),
    [
      {
        sourceId: "nhl1",
        nameKey: "timstutzle",
        headline: "Scores in Wednesday's win",
        url: "https://www.rotowire.com/hockey/player/tim-stutzle-1",
        publishedAt: Date.UTC(2026, 11, 31, 7, 19),
      },
    ],
  );
});

void test("skips unusable items and rejects non-RSS responses", () => {
  assert.deepEqual(
    parseRotowireNews(
      feed(
        item("No player prefix", link, date),
        item("A B: Bad date", link, "soon"),
        item("A B: Bad link", "javascript:alert(1)", date),
        item("A B: Wrong host", "https://example.com/x", date),
      ),
    ),
    [],
  );
  assert.throws(() => parseRotowireNews("<html>Blocked</html>"));
});
