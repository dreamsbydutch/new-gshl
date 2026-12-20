import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import type * as TradeBlockModule from "../src/components/team/TradeBlock";
import type * as DialogModule from "../src/components/team/TradeAssetDialog";
import type { TradeAsset } from "../src/lib/types/trades";

// Node renders this fixture without the Next.js image loader.
const loadComponent = createRequire(import.meta.url);
loadComponent.extensions[".png"] = (asset) => {
  asset.exports = { src: "/test-logo.png", width: 24, height: 24 };
};

const { TradeListingRows } = loadComponent(
  "../src/components/team/TradeBlock.tsx",
) as typeof TradeBlockModule;

const { TradeAssetDialog } = loadComponent(
  "../src/components/team/TradeAssetDialog.tsx",
) as typeof DialogModule;

void test("add picker sorts without losing selected players or changing their badges", () => {
  Object.assign(globalThis, { React });
  const candidates = [
    ["A Zed", "D", 80, 2, "UFA"],
    ["B Bell", "G", 90, 1, "RFA"],
    ["C Cole", "F", 60, 1, "UFA"],
    ["D Adams", "F", 70, null, null],
  ].map(
    ([fullName, posGroup, overallRating, yearsRemaining, expiryStatus]) => ({
      isUnderContract: yearsRemaining != null,
      yearsRemaining,
      expiryStatus,
      fullName,
      playerId: fullName,
      posGroup,
      overallRating,
      nhlTeam: [],
      nhlPos: [],
    }),
  ) as unknown as TradeAsset[];
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(TradeAssetDialog, {
        mode: "add",
        candidates,
        pending: false,
        onClose: () => undefined,
        onSave: async () => undefined,
        ratingLookup: (id) =>
          id === "B Bell"
            ? undefined
            : {
                value: id === "C Cole" ? 95 : id === "A Zed" ? 70 : 60,
                rank: 1,
                group: "F",
              },
      }),
    );
  });
  const names = () =>
    renderer.root
      .findAllByType("span")
      .flatMap((span) =>
        span.children.filter((child) =>
          candidates.some((row) => row.fullName === child),
        ),
      );
  function change(value: string) {
    const select = renderer.root.findByType("select");
    act(() =>
      (select.props.onChange as (e: { target: { value: string } }) => void)({
        target: { value },
      }),
    );
  }
  try {
    assert.deepEqual(names(), ["B Bell", "A Zed", "D Adams", "C Cole"]);
    const card = (name: string) =>
      renderer.root
        .findAllByType("button")
        .find((b) => b.findAll((n) => n.children.includes(name)).length)!;
    const cole = () => card("C Cole");
    assert.match(String(card("A Zed").props.className), /bg-green-50/);
    assert.match(String(card("B Bell").props.className), /bg-orange-50/);
    assert.match(String(cole().props.className), /bg-red-50/);
    assert.doesNotMatch(String(card("D Adams").props.className), /bg-/);
    act(() => (cole().props.onClick as () => void)());
    change("alpha");
    assert.deepEqual(names(), ["D Adams", "B Bell", "C Cole", "A Zed"]);
    change("season");
    assert.deepEqual(names(), ["C Cole", "A Zed", "D Adams", "B Bell"]);
    change("position");
    assert.deepEqual(names(), ["D Adams", "C Cole", "A Zed", "B Bell"]);
    assert.deepEqual(
      renderer.root.findAllByType("h3").map((h) => h.children[0]),
      ["Forwards", "Defense", "Goalies"],
    );
    assert.equal(cole().props["aria-pressed"], true);
    assert.match(String(cole().props.className), /bg-red-50/);
    assert.doesNotMatch(String(cole().props.className), /aria-pressed:bg-/);
    assert.ok(
      cole().findByProps({ title: "Superstar" }).children.includes("95"),
    );
  } finally {
    act(() => renderer.unmount());
  }
});

void test("a player and pick selected across tabs submit together with independent notes", async () => {
  Object.assign(globalThis, { React });
  const candidates = [
    {
      playerId: "skater",
      fullName: "A Player",
      overallRating: 60,
      nhlPos: ["C"],
      nhlTeam: ["TOR"],
      listingId: null,
    },
    {
      playerId: "star",
      fullName: "B Player",
      overallRating: 90,
      nhlPos: ["C"],
      nhlTeam: ["TOR"],
      listingId: null,
    },
    {
      pickId: "pick",
      fullName: "Round 1",
      seasonId: "next",
      draft: "Next draft",
      listingId: null,
    },
  ] as unknown as TradeAsset[];
  const writes: unknown[] = [];
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(TradeAssetDialog, {
        mode: "add",
        candidates,
        ratingLookup: (id) => ({
          value: id === "star" ? 51.25 : 84.25,
          rank: id === "star" ? 400 : 1,
          group: "F",
        }),
        pending: false,
        onClose: () => undefined,
        onSave: async (items) => {
          writes.push(items);
        },
      }),
    );
  });
  function click(label: string) {
    const button = renderer.root
      .findAllByType("button")
      .find(
        (b) =>
          b.findAll((n) => n.children.includes(label)).length ||
          b.children.includes(label),
      );
    assert.ok(button, label);
    act(() => {
      (button.props.onClick as () => void)();
    });
  }
  try {
    const players = renderer.root
      .findAllByType("button")
      .filter(
        (b) =>
          b.findAll(
            (node) =>
              node.children.includes("A Player") ||
              node.children.includes("B Player"),
          ).length,
      );
    assert.equal(players.length, 2);
    assert.ok(
      players[0]!.findAll((n) => n.children.includes("B Player")).length,
    );
    assert.ok(
      players[0]!.findByProps({ title: "Waivers" }).children.includes("51.25"),
    );
    assert.ok(
      players[1]!
        .findByProps({ title: "Superstar" })
        .children.includes("84.25"),
    );
    click("A Player");
    click("B Player");
    click("Draft picks");
    click("Round 1");
    click("Add notes");
    const inputs = renderer.root.findAllByType("textarea");
    assert.equal(inputs.length, 4);
    function setNote(index: number, value: string) {
      const change = inputs[index]!.props.onChange as (event: {
        target: { value: string };
      }) => void;
      act(() => change({ target: { value } }));
    }
    setNote(0, "Looking for picks");
    assert.equal(inputs[1]!.props.value, "Looking for picks");
    assert.equal(inputs[2]!.props.value, "Looking for picks");
    assert.equal(inputs[3]!.props.value, "");
    setNote(1, "Need D");
    setNote(0, "Need forwards");
    setNote(3, "Future picks");
    assert.equal(writes.length, 0);
    const submit = renderer.root
      .findAllByType("button")
      .find((b) => b.children.includes("Add to block (3)"));
    assert.ok(submit);
    await act(async () => {
      (submit.props.onClick as () => void)();
    });
    assert.deepEqual(writes, [
      [
        { playerId: "skater", note: "Need D" },
        { playerId: "star", note: "Need forwards" },
        { pickId: "pick", note: "Future picks" },
      ],
    ]);
  } finally {
    act(() => renderer.unmount());
  }
});

void test("trade listings link same-name players by player ID beside the listing actions", () => {
  Object.assign(globalThis, { React });
  const listings = ["one", "two"].map((id) => ({
    listingId: "listing-" + id,
    playerId: "player-" + id,
    nhlApiId: null,
    ownerId: "owner-" + id,
    fullName: "Alex Smith",
    posGroup: "F" as const,
    nhlPos: [],
    nhlTeam: [],
    overallRating: id === "one" ? 90 : 50,
    overallRank: null,
    isUnderContract: id === "one",
    contractSalary: id === "one" ? 4250000 : null,
    yearsRemaining: id === "one" ? 2 : null,
    expiryStatus: "RFA",
    capHit: null,
    contractLength: null,
    expiryDate: null,
    team: { name: id, abbr: id, logoUrl: null },
    note:
      id === "one"
        ? null
        : "Looking for a defenseman or a pick in the next draft.",
    listedAt: null,
    updatedAt: null,
  }));
  const seasonRatings = (id: string) =>
    id === "unknown"
      ? undefined
      : {
          value: id === "player-two" ? 85 : 45,
          rank: id === "player-two" ? 1 : 200,
          group: "F" as const,
        };
  let renderer!: ReactTestRenderer;
  try {
    act(() => {
      renderer = create(
        React.createElement(TradeListingRows, {
          listings: [...listings].reverse(),
          seasonRatings,
          nhlTeams: [],
          viewer: "owner-one",
          onTrade: () => assert.fail("Unexpected trade"),
          onEdit: () => assert.fail("Unexpected edit"),
          onRemove: () => assert.fail("Unexpected removal"),
        }),
      );
    });
    const body = renderer.root.findByType("tbody");
    for (const [i, article] of body.findAllByType("tr").entries()) {
      const trigger = article.findByProps({ playerId: listings[i]!.playerId });
      const button = trigger.findByType("button");
      assert.equal(button.props["aria-haspopup"], "dialog");
      assert.equal(
        button.props["aria-label"],
        "View Alex Smith's player profile",
      );
      assert.equal(article.findAllByType("dl").length, 1);
      assert.equal(article.findAllByType("dd").length, 7);
      const notes = article.findAllByType("td").at(-1)!;
      if (i === 0) {
        assert.equal(notes.findByType("span").children[0], "Open to offers");
      } else {
        const note = notes.findByType("button");
        assert.equal(note.props["aria-expanded"], false);
        act(() => (note.props.onClick as () => void)());
        assert.equal(note.props["aria-expanded"], true);
        assert.equal(note.findByType("span").children[0], listings[i]!.note);
        act(() => (note.props.onClick as () => void)());
        assert.equal(note.props["aria-expanded"], false);
      }
      assert.ok(
        article.findByProps({
          "aria-label":
            (i === 0 ? "Remove " : "Start trade for ") + "Alex Smith",
        }),
      );
    }
    assert.equal(body.findAllByType("tr").length, 2);
    assert.equal(
      body.findAll((n) => n.children.includes("$4,250,000")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("One more year")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("Salary unavailable")).length,
      0,
    );
    const badges = body.findAllByProps({ title: "Season rating" });
    assert.deepEqual(
      badges.map((badge) => badge.children[0]),
      ["45", "85"],
    );
    assert.match(String(badges[1]!.props.className), /bg-emerald-400/);
    act(() => {
      renderer.update(
        React.createElement(TradeListingRows, {
          listings: ["RFA", "UFA", "RFA"].map((expiryStatus, i) => ({
            ...listings[0]!,
            listingId: "contract-" + i,
            playerId: "contract-" + i,
            expiryStatus,
            yearsRemaining: i === 2 ? 3 : 1,
          })),
          nhlTeams: [],
        }),
      );
    });
    const termClass = (label: string) =>
      String(body.find((n) => n.children.includes(label)).props.className);
    assert.match(termClass("Pending RFA"), /text-orange-/);
    assert.match(termClass("Pending UFA"), /text-red-/);
    assert.match(termClass("Two more years"), /text-emerald-/);
    const pick = {
      listingId: "pick",
      pickId: "pick",
      fullName: "Round 1",
      round: 1,
      seasonId: "next",
      draft: "Next draft",
      ownerId: "owner-one",
      team: listings[0]!.team,
      note: null,
      listedAt: null,
      updatedAt: null,
    };
    const unrated = {
      ...listings[0]!,
      listingId: "unknown",
      playerId: "unknown",
      overallRating: 99,
    };
    act(() => {
      renderer.update(
        React.createElement(TradeListingRows, {
          listings: [pick, unrated, ...listings],
          nhlTeams: [],
          seasonRatings,
          seasonSort: true,
        }),
      );
    });
    const sorted = body.findAllByType("tr");
    assert.ok(sorted[0]!.findByProps({ playerId: "player-two" }));
    assert.ok(sorted[1]!.findByProps({ playerId: "player-one" }));
    assert.ok(sorted[2]!.findByProps({ playerId: "unknown" }));
    assert.equal(sorted[3]!.findAllByType("dl").length, 0);
    assert.deepEqual(
      body
        .findAllByProps({ title: "Season rating" })
        .map((badge) => badge.children[0]),
      ["85", "45", "--"],
    );
  } finally {
    act(() => renderer?.unmount());
  }
});
