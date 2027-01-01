"use client";

import { CalendarDays, Medal, Shield, Trophy } from "lucide-react";
import { DesktopPageSeasonSelect } from "@gshl-components/nav/SeasonNavigation";
import {
  useAppPathname,
  useAppRouter,
  useAppSearchParams,
  useNav,
  useScheduleContextNavigation,
  useStandingsContextNavigation,
} from "@gshl-hooks";
import {
  HubNavigation,
  TeamsToggle,
  TertiaryPageToolbar,
  WeeksToggle,
} from "@gshl-nav";
import { ScheduleSkeleton, StandingsSkeleton } from "@gshl-skeletons";
import type { LabeledToggleOption } from "@gshl-types";
import {
  buildSeasonHubHrefs,
  readContextualNavigationQuery,
  resolveSeasonHubSection,
} from "@gshl-utils";
import type {
  SeasonPrimaryHeaderProps,
  ScheduleSectionShellProps,
  StandingsSectionShellProps,
  SeasonHubLayoutProps,
} from "@gshl-lib/types/season-props";

const SCHEDULE_SUB_VIEWS: LabeledToggleOption[] = [
  { key: "week", label: "By week" },
  { key: "team", label: "By team" },
];

const LEADERS_SUB_VIEWS: LabeledToggleOption[] = [
  { key: "leaders", label: "Players" },
  { key: "teamLeaders", label: "Teams" },
];

const NHL_SUB_VIEWS: LabeledToggleOption[] = [
  { key: "schedule", label: "Schedule" },
  { key: "standings", label: "Standings" },
  { key: "leaders", label: "Leaders" },
];

const PRIMARY_SECTIONS = [
  { key: "matchups", label: "Matchups", icon: CalendarDays },
  { key: "standings", label: "Standings", icon: Trophy },
  { key: "leaders", label: "Leaders", icon: Medal },
  { key: "nhl", label: "NHL", icon: Shield },
] as const;

function SeasonPrimaryHeader({
  activeSection,
  hrefs,
  subTabs,
  activeSubTabKey,
  subTabsLabel,
  onSelectSubTab,
}: SeasonPrimaryHeaderProps) {
  return (
    <HubNavigation
      ariaLabel="Season"
      sections={PRIMARY_SECTIONS.map((section) => ({
        ...section,
        href: hrefs[section.key],
      }))}
      activeSection={activeSection}
      subTabs={subTabs}
      activeSubTab={activeSubTabKey}
      subTabsLabel={subTabsLabel}
      onSelectSubTab={onSelectSubTab}
      control={<DesktopPageSeasonSelect />}
    />
  );
}

function ScheduleSectionShell({
  children,
  activeSection,
  hrefs,
}: ScheduleSectionShellProps) {
  const navigation = useScheduleContextNavigation();
  const { router } = useAppRouter();
  const scheduleType = navigation.selectedView;
  const isNhl = scheduleType === "nhl";

  return (
    <>
      <SeasonPrimaryHeader
        activeSection={activeSection}
        hrefs={hrefs}
        subTabs={isNhl ? NHL_SUB_VIEWS : SCHEDULE_SUB_VIEWS}
        activeSubTabKey={isNhl ? "schedule" : scheduleType}
        subTabsLabel={isNhl ? "NHL views" : "Matchup views"}
        onSelectSubTab={(key) => {
          if (isNhl) {
            if (key === "standings") {
              router.push(hrefs.nhlStandings, { scroll: false });
            } else if (key === "leaders") {
              router.push(hrefs.nhlLeaders, { scroll: false });
            }
            return;
          }
          navigation.selectView(key === "team" ? "team" : "week");
        }}
      />
      <div className="border-b border-slate-200/80 bg-slate-50/70">
        <TertiaryPageToolbar className="min-h-9 border-t-0">
          {scheduleType === "team" ? (
            <TeamsToggle
              seasonId={navigation.selectedSeasonId}
              selectedOwnerId={navigation.selectedOwnerId}
              onSelectOwner={navigation.selectOwner}
            />
          ) : (
            <WeeksToggle
              seasonId={navigation.selectedSeasonId}
              selectedWeekId={navigation.selectedWeekId}
              onSelectWeek={navigation.selectWeek}
            />
          )}
        </TertiaryPageToolbar>
      </div>
      <main aria-labelledby="season-page-heading">
        <h1 id="season-page-heading" className="sr-only">
          {isNhl ? "NHL schedule" : "Matchups"}
        </h1>
        {navigation.isReady ? children : <ScheduleSkeleton />}
      </main>
    </>
  );
}

function StandingsSectionShell({
  children,
  activeSection,
  hrefs,
}: StandingsSectionShellProps) {
  const navigation = useStandingsContextNavigation();
  const { router } = useAppRouter();
  const selectedType = navigation.selectedView;
  const isNhl = selectedType === "nhl" || selectedType === "nhlLeaders";
  const isLeaders =
    selectedType === "leaders" || selectedType === "teamLeaders";

  const standingsTypes: LabeledToggleOption[] = [
    { key: "overall", label: "Overall" },
    { key: "conference", label: "Conference" },
    { key: "playoff", label: "Playoff" },
    { key: "power", label: "Power" },
    ...(navigation.midseasonViewsOpen
      ? [{ key: "awards", label: "Awards" }]
      : []),
  ];

  const subTabs = isNhl
    ? NHL_SUB_VIEWS
    : isLeaders
      ? LEADERS_SUB_VIEWS
      : standingsTypes;

  const activeSubTabKey = isNhl
    ? selectedType === "nhlLeaders"
      ? "leaders"
      : "standings"
    : selectedType;

  const headingText = isNhl
    ? selectedType === "nhlLeaders"
      ? "NHL leaders"
      : "NHL standings"
    : isLeaders
      ? "GSHL leaders"
      : "Standings";

  return (
    <>
      <SeasonPrimaryHeader
        activeSection={activeSection}
        hrefs={hrefs}
        subTabs={subTabs}
        activeSubTabKey={activeSubTabKey}
        subTabsLabel={
          isNhl ? "NHL views" : isLeaders ? "Leaders views" : "Standings views"
        }
        onSelectSubTab={(key) => {
          if (isNhl) {
            if (key === "schedule") {
              router.push(hrefs.nhlSchedule, { scroll: false });
            } else if (key === "standings") {
              navigation.selectView("nhl");
            } else if (key === "leaders") {
              navigation.selectView("nhlLeaders");
            }
            return;
          }
          if (
            key === "overall" ||
            key === "conference" ||
            key === "power" ||
            key === "playoff" ||
            key === "awards" ||
            key === "leaders" ||
            key === "teamLeaders"
          ) {
            navigation.selectView(key);
          }
        }}
      />
      <main aria-labelledby="season-page-heading">
        <h1 id="season-page-heading" className="sr-only">
          {headingText}
        </h1>
        {navigation.isReady ? children : <StandingsSkeleton />}
      </main>
    </>
  );
}

export function SeasonHubLayout({ children }: SeasonHubLayoutProps) {
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const { selectedSeasonId, selectedScheduleType, selectedStandingsType } =
    useNav();
  const query = readContextualNavigationQuery(search);
  const isStandingsRoute =
    pathname === "/standings" || pathname.startsWith("/standings/");
  const activeSection = resolveSeasonHubSection(
    pathname,
    query.view ??
      (isStandingsRoute ? selectedStandingsType : selectedScheduleType),
  );
  const seasonId = query.season ?? (selectedSeasonId || null);
  const hrefs = buildSeasonHubHrefs({
    currentSection: activeSection,
    seasonId,
    persistedScheduleView: selectedScheduleType,
    persistedStandingsView: selectedStandingsType,
  });

  return (
    <div className="font-varela">
      {isStandingsRoute ? (
        <StandingsSectionShell activeSection={activeSection} hrefs={hrefs}>
          {children}
        </StandingsSectionShell>
      ) : (
        <ScheduleSectionShell activeSection={activeSection} hrefs={hrefs}>
          {children}
        </ScheduleSectionShell>
      )}
    </div>
  );
}
