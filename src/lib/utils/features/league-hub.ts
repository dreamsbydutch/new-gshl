import type { LeagueHubSection, LeagueHubTab } from "@gshl-types";
import { isRoute } from "./app-shell";

export const LEAGUE_HUB_SECTIONS: readonly (LeagueHubTab & {
  key: LeagueHubSection;
})[] = [
  { key: "overview", label: "Overview", href: "/league" },
  { key: "news", label: "News", href: "/headlines" },
  {
    key: "freeAgency",
    label: "Free agency",
    href: "/leagueoffice?view=freeAgents",
  },
  { key: "draft", label: "Draft", href: "/leagueoffice?view=draft" },
  {
    key: "history",
    label: "History",
    href: "/leagueoffice?view=ownerRankings",
  },
  { key: "rulebook", label: "Rulebook", href: "/rulebook" },
];

const OVERVIEW_TABS: readonly LeagueHubTab[] = [
  { key: "thisWeek", label: "This week", href: "/league" },
  { key: "activity", label: "Activity", href: "/activity" },
  { key: "stats", label: "Player stats", href: "/stats" },
];

const DRAFT_TABS: readonly LeagueHubTab[] = [
  {
    key: "draftClasses",
    label: "Draft classes",
    href: "/leagueoffice?view=draft",
  },
  { key: "liveDraft", label: "Live draft", href: "/draft" },
];

const MOCK_DRAFT_TAB: LeagueHubTab = {
  key: "mockDraft",
  label: "Mock draft",
  href: "/leagueoffice/mock-draft",
};

const HISTORY_TABS: readonly LeagueHubTab[] = [
  {
    key: "ownerRankings",
    label: "Owner ladder",
    href: "/leagueoffice?view=ownerRankings",
  },
  {
    key: "confBattle",
    label: "Conference battle",
    href: "/leagueoffice?view=confBattle",
  },
  { key: "records", label: "Records", href: "/records" },
  {
    key: "performances",
    label: "Performances",
    href: "/leagueoffice?view=performances",
  },
];

/** Names the section and sub-tab a League address belongs to. */
export function resolveLeagueHubLocation(
  pathname: string,
  search = "",
): { section: LeagueHubSection; tab: string | null } {
  if (isRoute(pathname, "/rulebook") || isRoute(pathname, "/rules"))
    return { section: "rulebook", tab: null };
  if (isRoute(pathname, "/headlines")) return { section: "news", tab: null };
  if (isRoute(pathname, "/records"))
    return { section: "history", tab: "records" };
  if (pathname === MOCK_DRAFT_TAB.href)
    return { section: "draft", tab: "mockDraft" };
  if (isRoute(pathname, "/draft") || isRoute(pathname, "/draftboard"))
    return { section: "draft", tab: "liveDraft" };
  if (isRoute(pathname, "/leagueoffice")) {
    const view = new URLSearchParams(search).get("view");
    if (view === "freeAgents") return { section: "freeAgency", tab: null };
    if (
      view === "ownerRankings" ||
      view === "confBattle" ||
      view === "performances"
    )
      return { section: "history", tab: view };
    return { section: "draft", tab: "draftClasses" };
  }
  if (isRoute(pathname, "/activity"))
    return { section: "overview", tab: "activity" };
  if (isRoute(pathname, "/stats") || isRoute(pathname, "/players"))
    return { section: "overview", tab: "stats" };
  return { section: "overview", tab: "thisWeek" };
}

export function getLeagueHubTabs(
  section: LeagueHubSection,
  showMockDraft = false,
): readonly LeagueHubTab[] | null {
  if (section === "overview") return OVERVIEW_TABS;
  if (section === "history") return HISTORY_TABS;
  if (section === "draft")
    return showMockDraft ? [...DRAFT_TABS, MOCK_DRAFT_TAB] : DRAFT_TABS;
  return null;
}
