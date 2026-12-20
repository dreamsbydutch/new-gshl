import type {
  ScheduleNavigationView,
  SeasonHubHrefOptions,
  SeasonHubHrefs,
  SeasonHubSection,
  StandingsNavigationView,
} from "@gshl-types";
import {
  buildScheduleNavigationHref,
  buildStandingsNavigationHref,
  isStandingsNavigationView,
} from "./contextual-navigation";

export function resolveSeasonHubSection(
  pathname: string,
  view: string | null | undefined,
): SeasonHubSection {
  if (view === "nhl") return "nhl";
  if (pathname === "/standings" || pathname.startsWith("/standings/")) {
    return "standings";
  }
  return "matchups";
}

function resolveNonNhlScheduleView(
  persistedView: string | null | undefined,
): Exclude<ScheduleNavigationView, "nhl"> {
  return persistedView === "team" ? "team" : "week";
}

function resolveNonNhlStandingsView(
  persistedView: string | null | undefined,
): Exclude<StandingsNavigationView, "nhl" | "wildcard"> {
  if (persistedView === "wildcard") return "playoff";
  if (
    isStandingsNavigationView(persistedView) &&
    persistedView !== "nhl" &&
    persistedView !== "wildcard"
  ) {
    return persistedView;
  }
  return "overall";
}

export function buildSeasonHubHrefs({
  currentSection,
  seasonId,
  persistedScheduleView,
  persistedStandingsView,
}: SeasonHubHrefOptions): SeasonHubHrefs {
  const season = seasonId ?? null;
  const matchups = buildScheduleNavigationHref("", {
    view: resolveNonNhlScheduleView(persistedScheduleView),
    season,
  });
  const standings = buildStandingsNavigationHref("", {
    view: resolveNonNhlStandingsView(persistedStandingsView),
    season,
  });
  const nhlSchedule = buildScheduleNavigationHref("", {
    view: "nhl",
    season,
  });
  const nhlStandings = buildStandingsNavigationHref("", {
    view: "nhl",
    season,
  });

  return {
    matchups,
    standings,
    nhl: currentSection === "standings" ? nhlStandings : nhlSchedule,
    nhlSchedule,
    nhlStandings,
  };
}
