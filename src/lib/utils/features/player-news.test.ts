import assert from "node:assert/strict";
import test from "node:test";
import { projectPlayerNews } from "./player-news";
void test("news is restricted to the requested player tag and links to NHL.com", () => {
  const data = projectPlayerNews(
    {
      items: [
        {
          _entityId: "right",
          slug: "player-update",
          title: "Player update",
          contentDate: "2026-12-01",
          tags: [{ slug: "playerid-8478402" }],
        },
        {
          _entityId: "wrong",
          slug: "other-player",
          title: "Other",
          contentDate: "2026-12-02",
          tags: [{ slug: "playerid-1" }],
        },
      ],
    },
    "8478402",
  );
  assert.deepEqual(
    data.items.map((item) => [item.id, item.url]),
    [["right", "https://www.nhl.com/news/player-update"]],
  );
});
