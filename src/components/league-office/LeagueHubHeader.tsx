"use client";

import {
  Award,
  BookOpenText,
  ClipboardList,
  LayoutDashboard,
  ListOrdered,
  Newspaper,
} from "lucide-react";
import { useAppPathname, useAppSearchParams } from "@gshl-hooks";
import { HubNavigation } from "@gshl-nav";
import type { LeagueHubHeaderProps } from "@gshl-lib/types/league-office-props";
import {
  getLeagueHubTabs,
  LEAGUE_HUB_SECTIONS,
  resolveLeagueHubLocation,
} from "@gshl-utils/features/league-hub";

const SECTION_ICONS = {
  overview: LayoutDashboard,
  news: Newspaper,
  freeAgency: ClipboardList,
  draft: ListOrdered,
  history: Award,
  rulebook: BookOpenText,
} as const;

const SECTIONS = LEAGUE_HUB_SECTIONS.map((section) => ({
  ...section,
  icon: SECTION_ICONS[section.key],
}));

export function LeagueHubHeader({
  showMockDraft = false,
}: LeagueHubHeaderProps) {
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const { section, tab } = resolveLeagueHubLocation(pathname, search);

  return (
    <HubNavigation
      ariaLabel="League"
      sections={SECTIONS}
      activeSection={section}
      subTabs={getLeagueHubTabs(section, showMockDraft)}
      activeSubTab={tab}
    />
  );
}
