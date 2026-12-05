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
          thumbnail: {
            templateUrl:
              "https://media.d3.nhle.com/image/private/{formatInstructions}/v1/photo",
          },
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
  assert.equal(
    data.items[0]?.imageUrl,
    "https://media.d3.nhle.com/image/private/t_ratio16_9-size20/v1/photo",
  );
});

void test("news keeps stories with missing or untrusted photos", () => {
  const items = [
    undefined,
    { templateUrl: "https://example.com/image" },
    { templateUrl: "not a url" },
  ].map((thumbnail, index) => ({
    _entityId: String(index),
    slug: "player-update",
    title: "Update",
    contentDate: "2026-12-01",
    tags: [{ slug: "playerid-8478402" }],
    thumbnail,
  }));
  const result = projectPlayerNews({ items }, "8478402");
  assert.equal(result.items.length, 3);
  assert.ok(result.items.every((item) => item.imageUrl === undefined));
});
