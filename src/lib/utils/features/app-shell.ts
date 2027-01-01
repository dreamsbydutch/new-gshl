import {
  readContextualNavigationQuery,
  resolveMatchupBackHref,
} from "./contextual-navigation";

export type AppShellNavId = "home" | "season" | "league" | "lockerroom";

export interface AppShellRouteContext {
  title: string;
  activeNavId: AppShellNavId | null;
  backHref?: string;
  backLabel?: string;
}

function isRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

/**
 * Routes that already render their own inline back control beside page content
 * so the shell navbar/mobile bar should not render a duplicate back link.
 */
export function hasInlineBackControl(pathname: string): boolean {
  return (
    pathname.startsWith("/matchup/") || pathname.startsWith("/nhl/matchup/")
  );
}

export function calculatePageScrollProgress(
  scrollTop: number,
  scrollHeight: number,
  viewportHeight: number,
): number {
  const scrollableHeight = Math.max(0, scrollHeight - viewportHeight);
  if (scrollableHeight === 0) return 0;

  const progress = (scrollTop / scrollableHeight) * 100;
  return Math.round(Math.min(100, Math.max(0, progress)));
}

/**
 * Resolves global shell state without coupling navigation components to the
 * App Router. More-specific child routes must be checked before their parent.
 */
export function getAppShellRouteContext(
  pathname: string,
  search = "",
): AppShellRouteContext {
  if (pathname.startsWith("/matchup/")) {
    const query = readContextualNavigationQuery(search);
    const backHref = search ? resolveMatchupBackHref(search) : "/schedule";
    const backLabel =
      query.from === "lockerroom"
        ? "Back to My Team"
        : query.from === "headlines"
          ? "Back to League news"
          : "Back to Matchups";
    return {
      title: "Matchup",
      activeNavId: query.from === "lockerroom" ? "lockerroom" : "season",
      backHref,
      backLabel,
    };
  }

  if (pathname.startsWith("/headlines/")) {
    return {
      title: "League news",
      activeNavId: "league",
      backHref: "/headlines",
      backLabel: "Back to League news",
    };
  }

  if (pathname === "/leagueoffice/mock-draft") {
    return {
      title: "Mock draft",
      activeNavId: "league",
      backHref: "/stats",
      backLabel: "Back to Stats",
    };
  }

  if (pathname === "/draft/my-team") {
    return {
      title: "Draft: My Team",
      activeNavId: "league",
      backHref: "/draft",
      backLabel: "Back to Draft Board",
    };
  }

  if (pathname === "/draft/teams" || pathname.startsWith("/draft/teams/")) {
    return {
      title: "Draft: Teams",
      activeNavId: "league",
      backHref: "/draft",
      backLabel: "Back to Draft Board",
    };
  }

  if (pathname === "/teams")
    return { title: "Teams", activeNavId: "lockerroom" };
  if (pathname === "/activity")
    return { title: "League activity", activeNavId: "home" };
  if (pathname === "/") return { title: "Home", activeNavId: "home" };
  if (isRoute(pathname, "/schedule")) {
    return { title: "Matchups", activeNavId: "season" };
  }
  if (isRoute(pathname, "/standings")) {
    const view = readContextualNavigationQuery(search).view;
    return {
      title:
        view === "leaders" || view === "teamLeaders"
          ? "Leaders"
          : view === "nhlLeaders"
            ? "NHL Leaders"
            : view === "nhl"
              ? "NHL Standings"
              : "Standings",
      activeNavId: "season",
    };
  }
  if (isRoute(pathname, "/records")) {
    return { title: "Records", activeNavId: "league" };
  }
  if (isRoute(pathname, "/lockerroom")) {
    return { title: "My Team", activeNavId: "lockerroom" };
  }
  if (isRoute(pathname, "/headlines")) {
    return { title: "League news", activeNavId: "league" };
  }
  if (isRoute(pathname, "/rulebook") || isRoute(pathname, "/rules")) {
    return { title: "Rulebook", activeNavId: "league" };
  }
  if (isRoute(pathname, "/league"))
    return { title: "League", activeNavId: "league" };
  if (isRoute(pathname, "/stats") || isRoute(pathname, "/players"))
    return { title: "Stats", activeNavId: "league" };
  if (isRoute(pathname, "/leagueoffice")) {
    const view = readContextualNavigationQuery(search).view;
    return {
      title:
        view === "freeAgents"
          ? "Free agency"
          : view === "performances"
            ? "Historical stats"
            : view === "ownerRankings"
              ? "Owner history"
              : view === "confBattle"
                ? "Conference challenge"
                : "Draft classes",
      activeNavId: "league",
    };
  }
  if (pathname.startsWith("/nhl/matchup/"))
    return {
      title: "NHL matchup",
      activeNavId: "season",
      backHref: "/schedule?view=nhl",
      backLabel: "Back to NHL schedule",
    };
  if (isRoute(pathname, "/notifications"))
    return { title: "Notifications", activeNavId: "league" };
  if (isRoute(pathname, "/admin")) {
    return { title: "Admin", activeNavId: "league" };
  }
  if (pathname === "/international") {
    return { title: "International hockey", activeNavId: null };
  }
  if (pathname === "/nhl") {
    return { title: "NHL Explorer", activeNavId: "league" };
  }
  if (isRoute(pathname, "/draft") || isRoute(pathname, "/draftboard")) {
    return { title: "Draft hub", activeNavId: "league" };
  }
  if (isRoute(pathname, "/signin")) {
    return { title: "Sign in", activeNavId: null };
  }

  return { title: "GSHL", activeNavId: null };
}
