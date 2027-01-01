import assert from "node:assert/strict";
import { RATING_NAMES } from "../src/lib/utils/domain/rating-names";
import { test } from "node:test";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Player } from "@gshl-types";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import type * as TradeBlockModule from "../src/components/team/TradeBlock";
import type * as TradeBadgeModule from "../src/components/player/PlayerTradeBlockBadge";
import type * as RosterCardModule from "../src/components/team/roster/RosterPlayerCard";
import type * as WaiverModule from "../src/components/team/WaiverWire";
import { indexRosterRatings } from "../src/lib/utils/features/roster-categories";
import { sortWaiverPlayers } from "../src/lib/utils/features/waivers";
import type { WaiverPlayer } from "../src/lib/types/waivers";
import type * as DialogModule from "../src/components/team/TradeAssetDialog";
import type { TradeAsset } from "../src/lib/types/trades";

Object.assign(globalThis, { React });

// Node renders this fixture without the Next.js image loader.
const loadComponent = createRequire(import.meta.url);
loadComponent.extensions[".png"] = (asset) => {
  asset.exports = { src: "/test-logo.png", width: 24, height: 24 };
};
const { TradeListingRows } = loadComponent(
  "../src/components/team/TradeBlock.tsx",
) as typeof TradeBlockModule;

void test("roster trade icons follow the listed player ID independently of contracts", () => {
  const { TradeBlockPlayerIds } = loadComponent(
    "../src/components/player/PlayerTradeBlockBadge.tsx",
  ) as typeof TradeBadgeModule;
  const { RosterPlayerCard } = loadComponent(
    "../src/components/team/roster/RosterPlayerCard.tsx",
  ) as typeof RosterCardModule;
  const render = (id: string, signed: boolean, listed: string[]) =>
    renderToStaticMarkup(
      React.createElement(
        TradeBlockPlayerIds.Provider,
        { value: new Set(listed) },
        React.createElement(RosterPlayerCard, {
          player: { id, fullName: "Alex Smith", nhlTeam: "" } as Player,
          isUnderContract: signed,
          showSalaries: false,
          nhlTeamByAbbr: new Map(),
        }),
      ),
    );
  const both = render("one", true, ["one"]);
  assert.match(both, /title="Under contract"/);
  assert.match(both, /title="On the trade block"/);
  assert.match(render("one", false, ["one"]), /On the trade block/);
  assert.doesNotMatch(render("two", true, ["one"]), /On the trade block/);
  assert.doesNotMatch(render("one", true, []), /On the trade block/);
});

void test("waiver stat headers expose the active sort and select individual stats", () => {
  const { WaiverWireTable } = loadComponent(
    "../src/components/team/WaiverWire.tsx",
  ) as typeof WaiverModule;
  const selected: string[] = [];
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WaiverWireTable, {
        players: [],
        nhlTeams: [],
        columns: ["HIT", "BLK"],
        sort: { key: "HIT", direction: "descending" },
        onSort: (key) => selected.push(key),
      }),
    );
  });
  try {
    const headers = renderer.root.findAllByType("th");
    assert.equal(headers[3]?.props["aria-sort"], "descending");
    assert.equal(headers[4]?.props["aria-sort"], undefined);
    for (const header of headers.slice(3, 5)) {
      const button = header.findByType("button");
      act(() => {
        (button.props.onClick as () => void)();
      });
    }
    assert.deepEqual(selected, ["HIT", "BLK"]);
  } finally {
    act(() => renderer.unmount());
  }
});

void test("Waivers ignores a stored rating when a defenseman has no games this season", () => {
  const { WaiverWireTable } = loadComponent(
    "../src/components/team/WaiverWire.tsx",
  ) as typeof WaiverModule;
  const inactive: WaiverPlayer = {
    playerId: "inactive",
    fullName: "John Klingberg",
    nhlApiId: null,
    nhlTeam: [],
    nhlPos: ["D"],
    posGroup: "D",
    currentRating: 50.87,
    overallRating: 50.87,
    currentRank: 499,
    overallRank: 499,
    seasonRating: 53.46,
    seasonRank: 180,
  };
  const active = { ...inactive, playerId: "active", fullName: "Justin Faulk" };
  const ratings = indexRosterRatings(
    "season",
    [
      { playerId: "inactive", GP: "0", seasonRating: "53.46", posGroup: "D" },
      { playerId: "active", GP: "25", seasonRating: "53.24", posGroup: "D" },
    ],
    [],
  );
  const players = sortWaiverPlayers([inactive, active], "season", { ratings });
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WaiverWireTable, {
        players,
        nhlTeams: [],
        columns: ["HIT"],
        seasonRatings: ratings,
        sort: { key: "season", direction: "descending" },
        onSort: () => undefined,
      }),
    );
  });
  try {
    const rows = renderer.root.findByType("tbody").findAllByType("tr");
    assert.deepEqual(
      rows.map((row, i) => [
        players[i]!.fullName,
        row.findAllByType("td")[2]!.findAllByType("span").at(-1)?.children[0],
      ]),
      [
        ["Justin Faulk", "53.24"],
        ["John Klingberg", "--"],
      ],
    );
    assert.equal(renderer.root.findAllByProps({ className: "sr-only" }).some((node) => node.children.includes("Add")), false);
    const badge = rows[1]!.findByProps({ title: "Season grade" });
    assert.match(String(badge.props.className), /border-slate-300/);
    assert.ok(
      rows[1]!.findAllByType("span").some((n) => n.children.includes("50.87")),
    );
  } finally {
    act(() => renderer.unmount());
  }
});

const { TradeAssetDialog } = loadComponent(
  "../src/components/team/TradeAssetDialog.tsx",
) as typeof DialogModule;

void test("add picker sorts without losing selected players or changing their badges", () => {
  const candidates = [
    ["A Zed", "D", 80, 2, "UFA"],
    ["B Bell", "G", 90, 1, "RFA"],
    ["C Cole", "F", 60, 1, "UFA"],
    ["D Adams", "F", 70, null, null],
  ].map(
    ([fullName, posGroup, currentRating, yearsRemaining, expiryStatus]) => ({
      isUnderContract: yearsRemaining != null,
      yearsRemaining,
      expiryStatus,
      fullName,
      playerId: fullName,
      posGroup,
      currentRating,
      nhlTeam: [],
      nhlPos: [],
    }),
  ) as unknown as TradeAsset[];
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(TradeAssetDialog, {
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
  const candidates = [
    {
      playerId: "skater",
      fullName: "A Player",
      currentRating: 60,
      overallRating: 60,
      nhlPos: ["C"],
      nhlTeam: ["TOR"],
      listingId: null,
    },
    {
      playerId: "star",
      fullName: "B Player",
      currentRating: 90,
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
        { playerId: "skater", note: "" },
        { playerId: "star", note: "" },
        { pickId: "pick", note: "" },
      ],
    ]);
  } finally {
    act(() => renderer.unmount());
  }
});

void test("trade listings link same-name players by player ID beside the listing actions", () => {
  const listings = ["one", "two"].map((id) => ({
    listingId: "listing-" + id,
    playerId: "player-" + id,
    nhlApiId: null,
    ownerId: "owner-" + id,
    fullName: "Alex Smith",
    posGroup: "F" as const,
    nhlPos: [],
    nhlTeam: [],
    currentRating: id === "one" ? 90 : 50,
    overallRating: id === "one" ? 90 : 50,
    currentRank: id === "one" ? 12 : 120,
    overallRank: id === "one" ? 12 : 120,
    seasonRating: null,
    seasonRank: null,
    baseSalary: id === "one" ? null : 2_500_000,
    isSignable: id !== "one",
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
      const notes = article.findAllByType("td")[4]!;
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
            (i === 0 ? "Remove " : "Preview trade for ") + "Alex Smith",
        }),
      );
    }
    assert.equal(body.findAllByType("tr").length, 2);
    assert.equal(
      body.findAll((n) => n.children.includes("$4.250 M")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("$2.500 M")).length,
      0,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("Est. signing")).length,
      0,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("Unsigned")).length,
      0,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("—")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("One more year")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("90")).length,
      1,
    );
    assert.equal(
      body.findAll((n) => n.children.includes("Salary unavailable")).length,
      0,
    );
    const badges = body.findAllByProps({ title: RATING_NAMES.seasonGrade.description });
    assert.deepEqual(
      badges.map((badge) => badge.findAllByType("span").at(-1)?.children[0]),
      ["45", "85"],
    );
    assert.match(String(badges[1]!.props.className), /bg-emerald-400\/25/);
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
      seasonRating: 99,
      currentRating: 99,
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
        .findAllByProps({ title: RATING_NAMES.seasonGrade.description })
        .map((badge) => badge.findAllByType("span").at(-1)?.children[0]),
      ["85", "45", "--"],
    );
  } finally {
    act(() => renderer?.unmount());
  }
});
