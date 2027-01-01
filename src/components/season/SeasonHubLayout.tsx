"use client";

import Link from "next/link";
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
  PageContextNavigation,
  PageContextSubRow,
  TeamsToggle,
  TertiaryPageToolbar,
  WeeksToggle,
} from "@gshl-nav";
import { ScheduleSkeleton, StandingsSkeleton } from "@gshl-skeletons";
import type {
  LabeledToggleOption,
  SeasonHubHrefs,
  SeasonHubSection,
} from "@gshl-types";
import {
  buildSeasonHubHrefs,
  cn,
  readContextualNavigationQuery,
  resolveSeasonHubSection,
} from "@gshl-utils";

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
}: {
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
  subTabs: readonly LabeledToggleOption[];
  activeSubTabKey: string | null;
  subTabsLabel: string;
  onSelectSubTab: (key: string) => void;
}) {
  return (
    <PageContextNavigation
      ariaLabel="Season navigation"
      mobileRows={2}
      className="border-b border-slate-200/90 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 py-1 sm:px-3">
        <div className="grid min-w-0 flex-1 grid-cols-4 gap-0.5 rounded-lg bg-slate-100/90 p-0.5 lg:max-w-lg">
          {PRIMARY_SECTIONS.map(({ key, label, icon: Icon }) => {
            const active = activeSection === key;
            const href = hrefs[key];
            return (
              <Link
                key={key}
                href={href}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-8 items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                  active
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-950",
                )}
              >
                <Icon
                  className={cn(
                    "hidden h-3.5 w-3.5 shrink-0 sm:block",
                    active ? "text-white" : "text-slate-500",
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
        <div className="hidden shrink-0 lg:block">
          <DesktopPageSeasonSelect />
        </div>
      </div>
      <PageContextSubRow
        ariaLabel={subTabsLabel}
        resetKey={activeSection}
        className="bg-slate-50/60"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 sm:px-3">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-start gap-0.5 overflow-x-auto sm:gap-1.5 lg:justify-center">
            {subTabs.map((tab) => {
              const active = activeSubTabKey === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectSubTab(tab.key)}
                  className={cn(
                    "relative flex min-h-8 shrink-0 items-center justify-center border-b-2 px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 sm:px-3.5 motion-reduce:transition-none",
                    active
                      ? "border-slate-900 font-semibold text-slate-950"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="shrink-0 border-l border-slate-200/80 py-0.5 pl-2 lg:hidden">
            <DesktopPageSeasonSelect />
          </div>
        </div>
      </PageContextSubRow>
    </PageContextNavigation>
  );
}

function ScheduleSectionShell({
  children,
  activeSection,
  hrefs,
}: {
  children: React.ReactNode;
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
}) {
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
}: {
  children: React.ReactNode;
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
}) {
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
          isNhl
            ? "NHL views"
            : isLeaders
              ? "Leaders views"
              : "Standings views"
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

export function SeasonHubLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const {
    selectedSeasonId,
    selectedScheduleType,
    selectedStandingsType,
  } = useNav();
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
