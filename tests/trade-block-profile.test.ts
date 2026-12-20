import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import type * as TradeBlockModule from "../src/components/team/TradeBlock";

// Node renders this fixture without the Next.js image loader.
const loadComponent = createRequire(import.meta.url);
loadComponent.extensions[".png"] = (asset) => {
  asset.exports = { src: "/test-logo.png", width: 24, height: 24 };
};

const { TradeListingRows } = loadComponent(
  "../src/components/team/TradeBlock.tsx",
) as typeof TradeBlockModule;

void test("trade listings link same-name players by player ID beside the listing actions", () => {
  Object.assign(globalThis, { React });
  const listings = ["one", "two"].map((id) => ({
    listingId: "listing-" + id,
    playerId: "player-" + id,
    ownerId: "owner-" + id,
    fullName: "Alex Smith",
    posGroup: "F" as const,
    nhlPos: [],
    nhlTeam: [],
    overallRating: null,
    overallRank: null,
    isUnderContract: false,
    capHit: null,
    contractLength: null,
    expiryDate: null,
    team: { name: id, abbr: id, logoUrl: null },
    note: null,
    listedAt: null,
    updatedAt: null,
  }));
  let renderer!: ReactTestRenderer;
  try {
    act(() => {
      renderer = create(
        React.createElement(TradeListingRows, {
          listings,
          nhlTeams: [],
          onEdit: () => assert.fail("Unexpected edit"),
          onRemove: () => assert.fail("Unexpected removal"),
        }),
      );
    });
    for (const [i, article] of renderer.root
      .findAllByType("article")
      .entries()) {
      const trigger = article
        .findByType("h4")
        .findByProps({ playerId: listings[i]!.playerId });
      const button = trigger.findByType("button");
      assert.equal(button.props["aria-haspopup"], "dialog");
      assert.equal(button.props.children, "Alex Smith");
      assert.equal(article.findAllByType("button").length, 3);
    }
    assert.equal(renderer.root.findAllByType("article").length, 2);
  } finally {
    act(() => renderer?.unmount());
  }
});
