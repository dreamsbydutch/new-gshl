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
  if (view === "nhl" || view === "nhlLeaders") return "nhl";
  if (view === "leaders" || view === "teamLeaders") return "leaders";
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

function resolveGshlStandingsView(
  persistedView: string | null | undefined,
): Exclude<
  StandingsNavigationView,
  "nhl" | "nhlLeaders" | "leaders" | "teamLeaders" | "wildcard"
> {
  if (persistedView === "wildcard") return "playoff";
  if (
    isStandingsNavigationView(persistedView) &&
    persistedView !== "nhl" &&
    persistedView !== "nhlLeaders" &&
    persistedView !== "leaders" &&
    persistedView !== "teamLeaders" &&
    persistedView !== "wildcard"
  ) {
    return persistedView;
  }
  return "overall";
}

function resolveGshlLeadersView(
  persistedView: string | null | undefined,
): "leaders" | "teamLeaders" {
  return persistedView === "teamLeaders" ? "teamLeaders" : "leaders";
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
    view: resolveGshlStandingsView(persistedStandingsView),
    season,
  });
  const leaders = buildStandingsNavigationHref("", {
    view: resolveGshlLeadersView(persistedStandingsView),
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
  const nhlLeaders = buildStandingsNavigationHref("", {
    view: "nhlLeaders",
    season,
  });

  const nhl =
    currentSection === "leaders"
      ? nhlLeaders
      : currentSection === "standings"
        ? nhlStandings
        : nhlSchedule;

  return {
    matchups,
    standings,
    leaders,
    nhl,
    nhlSchedule,
    nhlStandings,
    nhlLeaders,
  };
}
