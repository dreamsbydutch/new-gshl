import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { require as loadComponent } from "tsx/cjs/api";
import type * as ScheduleItemModule from "../src/components/team/schedule/TeamScheduleItem";

const { TeamScheduleItem } = loadComponent(
  "../src/components/team/schedule/TeamScheduleItem.tsx",
  import.meta.url,
) as typeof ScheduleItemModule;

void test("the opponent logo carries the matchup rank only for a top-eight opponent", () => {
  Object.assign(globalThis, { React });
  const teams = ["Home", "Away"].map((name) => ({
    id: name,
    name,
    logoUrl: "/" + name + ".png",
    confAbbr: null,
  }));
  const matchup = {
    id: "m",
    weekId: "w",
    seasonId: "s",
    gameType: "RS",
    homeTeamId: "Home",
    awayTeamId: "Away",
    homeRank: 9,
    awayRank: 8,
  };
  const row = (selectedTeamId: string) =>
    renderToStaticMarkup(
      React.createElement(TeamScheduleItem, {
        teams,
        matchup,
        selectedTeamId,
        week: null,
      }),
    );
  assert.match(row("Home"), /<img[^>]+Away\.png/);
  assert.match(row("Home"), /Power rank <\/span>#8/);
  assert.match(row("Away"), /<img[^>]+Home\.png/);
  assert.match(row("Away"), /@ Home/);
  assert.doesNotMatch(row("Away"), /Power rank/);
});
