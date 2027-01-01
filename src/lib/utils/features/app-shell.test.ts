import assert from "node:assert/strict";
import test from "node:test";
import {
  calculatePageScrollProgress,
  getAppShellRouteContext,
  hasInlineBackControl,
} from "./app-shell";

void test("Records remains reachable through the league section", () => {
  assert.deepEqual(getAppShellRouteContext("/records"), {
    title: "Records",
    activeNavId: "league",
  });
});

void test("calculates bounded page scroll progress", () => {
  assert.equal(calculatePageScrollProgress(0, 2000, 1000), 0);
  assert.equal(calculatePageScrollProgress(500, 2000, 1000), 50);
  assert.equal(calculatePageScrollProgress(1000, 2000, 1000), 100);
  assert.equal(calculatePageScrollProgress(1500, 2000, 1000), 100);
  assert.equal(calculatePageScrollProgress(-100, 2000, 1000), 0);
  assert.equal(calculatePageScrollProgress(0, 800, 1000), 0);
});

void test("maps primary routes to the correct persistent navigation item", () => {
  assert.equal(getAppShellRouteContext("/").activeNavId, "home");
  assert.equal(getAppShellRouteContext("/stats").activeNavId, "league");
  assert.equal(getAppShellRouteContext("/teams").activeNavId, "lockerroom");
  assert.equal(getAppShellRouteContext("/schedule").activeNavId, "season");
  assert.equal(getAppShellRouteContext("/standings").activeNavId, "season");
  assert.equal(
    getAppShellRouteContext("/lockerroom").activeNavId,
    "lockerroom",
  );
  assert.equal(getAppShellRouteContext("/leagueoffice").activeNavId, "league");
  assert.deepEqual(getAppShellRouteContext("/admin"), {
    title: "Admin",
    activeNavId: "league",
  });
});

void test("groups Stats and Rulebook under League", () => {
  for (const path of ["/stats", "/players"]) {
    assert.deepEqual(getAppShellRouteContext(path), {
      title: "Stats",
      activeNavId: "league",
    });
  }
  for (const path of ["/rulebook", "/rules", "/rulebook/contracts"]) {
    assert.deepEqual(getAppShellRouteContext(path), {
      title: "Rulebook",
      activeNavId: "league",
    });
  }
});

void test("keeps detail routes connected to their parent destination", () => {
  assert.deepEqual(getAppShellRouteContext("/matchup/weekly-123"), {
    title: "Matchup",
    activeNavId: "season",
    backHref: "/schedule",
    backLabel: "Back to Matchups",
  });
  assert.deepEqual(getAppShellRouteContext("/headlines/edition-123"), {
    title: "League news",
    activeNavId: "league",
    backHref: "/headlines",
    backLabel: "Back to League news",
  });
});

void test("restores source-aware Matchup context in the shell back link", () => {
  assert.deepEqual(
    getAppShellRouteContext(
      "/matchup/weekly-123",
      "from=schedule&view=team&season=12&owner=owner-4&side=home",
    ),
    {
      title: "Matchup",
      activeNavId: "season",
      backHref: "/schedule?view=team&season=12&owner=owner-4",
      backLabel: "Back to Matchups",
    },
  );
  assert.equal(
    getAppShellRouteContext(
      "/matchup/weekly-123",
      "from=lockerroom&view=history&owner=owner-4&side=home",
    ).backHref,
    "/lockerroom?view=history&owner=owner-4",
  );
});

void test("gives draft child routes a deterministic way back to the board", () => {
  assert.deepEqual(getAppShellRouteContext("/draft/my-team"), {
    title: "Draft: My Team",
    activeNavId: "league",
    backHref: "/draft",
    backLabel: "Back to Draft Board",
  });
  assert.deepEqual(getAppShellRouteContext("/draft/teams"), {
    title: "Draft: Teams",
    activeNavId: "league",
    backHref: "/draft",
    backLabel: "Back to Draft Board",
  });
});

void test("uses segment boundaries and leaves fallback pages unselected", () => {
  assert.equal(getAppShellRouteContext("/draftboard").title, "Draft hub");
  assert.deepEqual(getAppShellRouteContext("/draftboardish"), {
    title: "GSHL",
    activeNavId: null,
  });
  assert.deepEqual(getAppShellRouteContext("/signin"), {
    title: "Sign in",
    activeNavId: null,
  });
});

void test("NHL Explorer keeps League active", () => {
  assert.deepEqual(getAppShellRouteContext("/nhl", "view=players"), {
    title: "NHL Explorer",
    activeNavId: "league",
  });
});

void test("identifies routes that already render an inline back control", () => {
  assert.equal(hasInlineBackControl("/matchup/weekly-123"), true);
  assert.equal(hasInlineBackControl("/nhl/matchup/2025020100"), true);
  assert.equal(hasInlineBackControl("/headlines/edition-123"), false);
  assert.equal(hasInlineBackControl("/draft/my-team"), false);
  assert.equal(hasInlineBackControl("/leagueoffice/mock-draft"), false);
});
