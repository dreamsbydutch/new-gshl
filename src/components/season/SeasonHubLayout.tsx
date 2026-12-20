"use client";

import Link from "next/link";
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
  HorizontalToggle,
  PageContextNavigation,
  SecondaryPageToolbar,
  TeamsToggle,
  TertiaryPageToolbar,
  WeeksToggle,
} from "@gshl-nav";
import { ScheduleSkeleton, StandingsSkeleton } from "@gshl-skeletons";
import type { LabeledToggleOption, SeasonHubHrefs } from "@gshl-types";
import {
  buildSeasonHubHrefs,
  cn,
  readContextualNavigationQuery,
  resolveSeasonHubSection,
} from "@gshl-utils";

const NHL_SUB_VIEWS: LabeledToggleOption[] = [
  { key: "schedule", label: "Schedule" },
  { key: "standings", label: "Standings" },
];

const SCHEDULE_SUB_VIEWS: LabeledToggleOption[] = [
  { key: "week", label: "By week" },
  { key: "team", label: "By team" },
];

function ScheduleSectionShell({
  children,
  hrefs,
}: {
  children: React.ReactNode;
  hrefs: SeasonHubHrefs;
}) {
  const navigation = useScheduleContextNavigation();
  const { router } = useAppRouter();
  const scheduleType = navigation.selectedView;
  const isNhl = scheduleType === "nhl";
  const selectedScheduleType =
    SCHEDULE_SUB_VIEWS.find((type) => type.key === scheduleType) ?? null;

  return (
    <>
      <div
        className="gshl-local-controls"
        role="group"
        aria-label={isNhl ? "NHL views" : "Matchup views"}
      >
        <div className="flex items-center lg:mx-auto lg:max-w-6xl lg:px-3">
          <SecondaryPageToolbar className="text-center sm:justify-center">
            {isNhl ? (
              <HorizontalToggle<LabeledToggleOption>
                items={NHL_SUB_VIEWS}
                selectedItem={NHL_SUB_VIEWS[0] ?? null}
                onSelect={(type) => {
                  if (type.key === "standings") {
                    router.push(hrefs.nhlStandings, { scroll: false });
                  }
                }}
                getItemKey={(type) => type.key}
                getItemLabel={(type) => type.label}
                itemClassName="text-sm"
              />
            ) : (
              <HorizontalToggle<LabeledToggleOption>
                items={SCHEDULE_SUB_VIEWS}
                selectedItem={selectedScheduleType}
                onSelect={(type) =>
                  navigation.selectView(type.key === "team" ? "team" : "week")
                }
                getItemKey={(type) => type.key}
                getItemLabel={(type) => type.label}
                itemClassName="text-sm"
              />
            )}
          </SecondaryPageToolbar>
          <DesktopPageSeasonSelect />
        </div>
        <TertiaryPageToolbar>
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
  hrefs,
}: {
  children: React.ReactNode;
  hrefs: SeasonHubHrefs;
}) {
  const navigation = useStandingsContextNavigation();
  const { router } = useAppRouter();
  const selectedType = navigation.selectedView;
  const isNhl = selectedType === "nhl";

  const standingsTypes: LabeledToggleOption[] = [
    { key: "overall", label: "Overall" },
    { key: "conference", label: "Conference" },
    { key: "playoff", label: "Playoff" },
    { key: "power", label: "Power" },
    ...(navigation.midseasonViewsOpen
      ? [{ key: "awards", label: "Awards" }]
      : []),
  ];

  const selectedStandingsType =
    standingsTypes.find((type) => type.key === selectedType) ?? null;

  return (
    <>
      <div
        className="gshl-local-controls"
        role="group"
        aria-label={isNhl ? "NHL views" : "Standings views"}
      >
        <div className="flex items-center lg:mx-auto lg:max-w-6xl lg:px-3">
          <SecondaryPageToolbar className="text-center sm:justify-center">
            {isNhl ? (
              <HorizontalToggle<LabeledToggleOption>
                items={NHL_SUB_VIEWS}
                selectedItem={NHL_SUB_VIEWS[1] ?? null}
                onSelect={(type) => {
                  if (type.key === "schedule") {
                    router.push(hrefs.nhlSchedule, { scroll: false });
                  }
                }}
                getItemKey={(type) => type.key}
                getItemLabel={(type) => type.label}
                itemClassName="text-sm"
              />
            ) : (
              <HorizontalToggle<LabeledToggleOption>
                items={standingsTypes}
                selectedItem={selectedStandingsType}
                onSelect={(type) => {
                  if (
                    type.key === "overall" ||
                    type.key === "conference" ||
                    type.key === "power" ||
                    type.key === "playoff" ||
                    type.key === "awards"
                  ) {
                    navigation.selectView(type.key);
                  }
                }}
                getItemKey={(type) => type.key}
                getItemLabel={(type) => type.label}
                itemClassName="text-sm"
              />
            )}
          </SecondaryPageToolbar>
          <DesktopPageSeasonSelect />
        </div>
      </div>
      <main aria-labelledby="season-page-heading">
        <h1 id="season-page-heading" className="sr-only">
          {isNhl ? "NHL standings" : "Standings"}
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

  const sections = [
    { key: "matchups", label: "Matchups", href: hrefs.matchups },
    { key: "standings", label: "Standings", href: hrefs.standings },
    { key: "nhl", label: "NHL", href: hrefs.nhl },
  ] as const;

  return (
    <div className="font-varela">
      <PageContextNavigation ariaLabel="Season sections">
        <div className="no-scrollbar mx-auto flex max-w-6xl overflow-x-auto">
          {sections.map((section) => {
            const active = activeSection === section.key;
            return (
              <Link
                key={section.key}
                href={section.href}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 min-w-max flex-1 items-center justify-center border-t-2 px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 lg:border-b-2 lg:border-t-0 lg:text-sm",
                  active
                    ? "border-slate-950 bg-slate-100 text-slate-950"
                    : "border-transparent text-slate-600 hover:bg-slate-50",
                )}
              >
                {section.label}
              </Link>
            );
          })}
        </div>
      </PageContextNavigation>
      {isStandingsRoute ? (
        <StandingsSectionShell hrefs={hrefs}>{children}</StandingsSectionShell>
      ) : (
        <ScheduleSectionShell hrefs={hrefs}>{children}</ScheduleSectionShell>
      )}
    </div>
  );
}
