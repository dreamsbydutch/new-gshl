"use client";

import {
  seasonalMarketView,
  isMarketView,
  lockerRoomMarketOwner,
  resolveMarketAccess,
} from "@gshl-utils/features/contextual-navigation";
import { useLeagueToday } from "./useLeagueToday";
import { areMidseasonStandingsViewsOpen } from "@gshl-utils/features/season-awards";
import { buildDraftTeamOptions } from "@gshl-utils/features/draft-hub";

import { useCallback, useEffect, useMemo, useRef } from "react";

import { useLockerRoomTeamOptions } from "./useLockerRoomTeamOptions";
import { useNavStore } from "@gshl-cache";
import type {
  AdminNavigationView,
  GSHLTeam,
  LeagueOfficeNavigationView,
  LockerRoomNavigationView,
  ScheduleNavigationView,
  StandingsNavigationView,
  Week,
} from "@gshl-types";
import {
  ADMIN_NAVIGATION_VIEWS,
  buildAdminNavigationHref,
  buildContextualNavigationHref,
  buildDraftTeamsNavigationHref,
  buildGlobalSeasonNavigationHref,
  buildLeagueOfficeNavigationHref,
  buildLockerRoomNavigationHref,
  buildScheduleNavigationHref,
  buildStandingsNavigationHref,
  getCurrentNavigationHref,
  findMockDraftSeason,
  getLeagueOfficeNavigationViews,
  isGlobalSeasonUrlPath,
  isLockerRoomNavigationView,
  isScheduleNavigationView,
  isStandingsNavigationView,
  LOCKER_ROOM_NAVIGATION_VIEWS,
  readContextualNavigationQuery,
  resolveAdminView,
  resolveContextualSelection,
  resolveLockerRoomOwnerId,
  SCHEDULE_NAVIGATION_VIEWS,
  STANDINGS_NAVIGATION_VIEWS,
  toPersistedNavigationId,
  selectWeekForReferenceDate,
} from "@gshl-utils";
import {
  useAppPathname,
  useAppRouter,
  useAppSearchParams,
  useAuthSession,
  useNavigationHydration,
  useSeasonState,
  useTeams,
  useWeeks,
} from "../main";

function resolveId(
  explicitValue: string | null,
  persistedValue: string | null | undefined,
  validValues: readonly string[],
  fallbackValue: string | null,
): string | null {
  if (!fallbackValue) return null;
  return resolveContextualSelection({
    explicitValue,
    persistedValue,
    validValues,
    fallbackValue,
  }).value;
}

function uniqueOwnerIds(teams: readonly GSHLTeam[]): string[] {
  return [
    ...new Set(
      teams
        .map((team) => team.ownerId)
        .filter((ownerId): ownerId is string => Boolean(ownerId))
        .map(String),
    ),
  ];
}

function defaultWeekId(weeks: readonly Week[]): string | null {
  return (
    selectWeekForReferenceDate({
      weeks,
      referenceDate: new Date(),
      fallback: "first",
    })?.id ?? null
  );
}

function useContextualRouter() {
  const { pathname } = useAppPathname();
  const { router } = useAppRouter();
  const { search } = useAppSearchParams();
  const currentHref = getCurrentNavigationHref(pathname, search);
  const pendingHref = useRef<string | null>(null);

  useEffect(() => {
    if (pendingHref.current === currentHref) pendingHref.current = null;
  }, [currentHref]);

  const push = useCallback(
    (href: string, updateStore: () => void) => {
      pendingHref.current = href;
      updateStore();
      router.push(href, { scroll: false });
    },
    [router],
  );

  const replace = useCallback(
    (href: string) => {
      router.replace(href, { scroll: false });
    },
    [router],
  );

  const shouldSyncCurrentUrl =
    pendingHref.current === null || pendingHref.current === currentHref;

  return useMemo(
    () => ({
      currentHref,
      pathname,
      push,
      replace,
      search,
      shouldSyncCurrentUrl,
    }),
    [currentHref, pathname, push, replace, search, shouldSyncCurrentUrl],
  );
}

function useResolvedSeasonId(explicitSeasonId: string | null) {
  const { pathname } = useAppPathname();
  const usesSharedSeason = isGlobalSeasonUrlPath(pathname);
  const seasonState = useSeasonState({ autoSelect: false });
  const persistedSeasonId = useNavStore((state) => state.selectedSeasonId);
  const validSeasonIds = useMemo(
    () => seasonState.seasonOptions.map((season) => String(season.id)),
    [seasonState.seasonOptions],
  );
  const fallbackSeasonId = useMemo(() => {
    const candidates = [
      seasonState.currentSeason?.id,
      seasonState.defaultSeason?.id,
      validSeasonIds[0],
    ]
      .filter((value): value is string => value !== undefined)
      .map(String);
    return (
      candidates.find((candidate) => validSeasonIds.includes(candidate)) ?? null
    );
  }, [
    seasonState.currentSeason?.id,
    seasonState.defaultSeason?.id,
    validSeasonIds,
  ]);

  const effectiveSeasonId = usesSharedSeason
    ? resolveId(
        explicitSeasonId,
        persistedSeasonId,
        validSeasonIds,
        fallbackSeasonId,
      )
    : (seasonState.selectedSeason?.id ?? fallbackSeasonId);
  return {
    effectiveSeasonId,
    seasons: seasonState.seasons,
    isSeasonDataReady: !seasonState.isLoading,
    persistedSeasonId,
  };
}

export function useGlobalSeasonContextNavigation() {
  const navigation = useContextualRouter();
  const { hasHydrated } = useNavigationHydration();
  const seasonState = useSeasonState();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const routeSeasonSummary = useMemo(() => {
    if (!isGlobalSeasonUrlPath(navigation.pathname) || !query.season) {
      return null;
    }
    return (
      seasonState.seasonOptions.find(
        (season) => String(season.id) === String(query.season),
      ) ?? null
    );
  }, [navigation.pathname, query.season, seasonState.seasonOptions]);
  const selectedSeasonSummary =
    routeSeasonSummary ??
    seasonState.selectedSeasonSummary ??
    seasonState.currentSeasonSummary ??
    seasonState.defaultSeasonSummary;
  const currentSeasonSummary =
    seasonState.currentSeasonSummary ??
    seasonState.selectableDefaultSeasonSummary ??
    seasonState.defaultSeasonSummary;
  const setSelectedSeasonId = seasonState.setSelectedSeasonId;

  useEffect(() => {
    if (
      !hasHydrated ||
      !navigation.shouldSyncCurrentUrl ||
      !routeSeasonSummary ||
      String(seasonState.selectedSeasonId) === String(routeSeasonSummary.id)
    ) {
      return;
    }
    setSelectedSeasonId(routeSeasonSummary.id);
  }, [
    hasHydrated,
    navigation.shouldSyncCurrentUrl,
    routeSeasonSummary,
    seasonState.selectedSeasonId,
    setSelectedSeasonId,
  ]);

  const selectSeason = useCallback(
    (seasonId: string) => {
      const href = buildGlobalSeasonNavigationHref(
        navigation.pathname,
        navigation.search,
        seasonId,
      );
      if (href && href !== navigation.currentHref) {
        navigation.push(href, () => setSelectedSeasonId(seasonId));
        return;
      }
      setSelectedSeasonId(seasonId);
    },
    [navigation, setSelectedSeasonId],
  );

  return {
    showSeasonControl: isGlobalSeasonUrlPath(navigation.pathname),
    currentSeasonSummary,
    isHistoricalSeason: Boolean(
      selectedSeasonSummary &&
        currentSeasonSummary &&
        String(selectedSeasonSummary.id) !== String(currentSeasonSummary.id),
    ),
    isReady: hasHydrated && !seasonState.isLoading,
    seasonOptions: seasonState.seasonOptions,
    selectedSeasonSummary,
    selectSeason,
  };
}

export function useScheduleContextNavigation() {
  const navigation = useContextualRouter();
  const { hasHydrated } = useNavigationHydration();
  const { session, status: authStatus } = useAuthSession();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const persistedView = useNavStore((state) => state.selectedScheduleType);
  const persistedWeekId = useNavStore((state) => state.selectedWeekId);
  const persistedOwnerId = useNavStore((state) => state.selectedOwnerId);
  const setView = useNavStore((state) => state.setScheduleType);
  const setSeasonId = useNavStore((state) => state.setSeasonId);
  const setWeekId = useNavStore((state) => state.setWeekId);
  const setOwnerId = useNavStore((state) => state.setOwnerId);

  const view = resolveContextualSelection({
    explicitValue: query.view,
    persistedValue: persistedView,
    validValues: SCHEDULE_NAVIGATION_VIEWS,
    fallbackValue: "week",
  }).value;
  const { effectiveSeasonId, isSeasonDataReady, persistedSeasonId } =
    useResolvedSeasonId(query.season);
  const weeksQuery = useWeeks({
    seasonId: effectiveSeasonId,
    orderBy: { startDate: "asc" },
    enabled: view !== "team" && Boolean(effectiveSeasonId),
  });
  const teamsQuery = useTeams({
    seasonId: effectiveSeasonId,
    enabled: view === "team" && Boolean(effectiveSeasonId),
  });
  const validWeekIds = useMemo(
    () => (weeksQuery.data ?? []).map((week) => String(week.id)),
    [weeksQuery.data],
  );
  const validOwnerIds = useMemo(
    () => uniqueOwnerIds(teamsQuery.data ?? []),
    [teamsQuery.data],
  );
  const effectiveWeekId =
    view !== "team"
      ? resolveId(
          query.week,
          persistedWeekId,
          validWeekIds,
          defaultWeekId(weeksQuery.data ?? []),
        )
      : null;
  const ownOwnerId = session?.user.ownerId
    ? String(session.user.ownerId)
    : null;
  const ownerFallback =
    (ownOwnerId && validOwnerIds.includes(ownOwnerId) ? ownOwnerId : null) ??
    validOwnerIds[0] ??
    null;
  const effectiveOwnerId =
    view === "team"
      ? resolveId(query.owner, persistedOwnerId, validOwnerIds, ownerFallback)
      : null;
  const storedSeasonId = toPersistedNavigationId(effectiveSeasonId);
  const storedWeekId = toPersistedNavigationId(effectiveWeekId);
  const storedOwnerId = toPersistedNavigationId(effectiveOwnerId);
  const routeDataReady =
    hasHydrated &&
    isSeasonDataReady &&
    (view !== "team"
      ? !weeksQuery.isLoading
      : !teamsQuery.isLoading && authStatus !== "loading");
  const storeMatches =
    persistedView === view &&
    persistedSeasonId === storedSeasonId &&
    (view === "team" || persistedWeekId === storedWeekId) &&
    (view !== "team" || persistedOwnerId === storedOwnerId);

  useEffect(() => {
    if (!routeDataReady || !navigation.shouldSyncCurrentUrl) return;

    if (persistedView !== view) setView(view);
    if (persistedSeasonId !== storedSeasonId) {
      setSeasonId(storedSeasonId);
    }
    if (view !== "team" && persistedWeekId !== storedWeekId) {
      setWeekId(storedWeekId);
    }
    if (view === "team" && persistedOwnerId !== storedOwnerId) {
      setOwnerId(storedOwnerId);
    }

    const canonicalHref = buildScheduleNavigationHref(navigation.search, {
      view,
      season: effectiveSeasonId,
      week: effectiveWeekId,
      owner: effectiveOwnerId,
    });
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [
    effectiveOwnerId,
    effectiveSeasonId,
    effectiveWeekId,
    navigation,
    persistedOwnerId,
    persistedSeasonId,
    persistedView,
    persistedWeekId,
    routeDataReady,
    setOwnerId,
    setSeasonId,
    setView,
    setWeekId,
    storedOwnerId,
    storedSeasonId,
    storedWeekId,
    view,
  ]);

  const selectView = useCallback(
    (nextView: ScheduleNavigationView) => {
      if (!isScheduleNavigationView(nextView)) return;
      const href = buildScheduleNavigationHref(navigation.search, {
        view: nextView,
        season: effectiveSeasonId,
        week:
          nextView !== "team" && persistedWeekId !== "0"
            ? persistedWeekId
            : null,
        owner: nextView === "team" ? persistedOwnerId : null,
      });
      navigation.push(href, () => setView(nextView));
    },
    [effectiveSeasonId, navigation, persistedOwnerId, persistedWeekId, setView],
  );

  const selectSeason = useCallback(
    (seasonId: string) => {
      const href = buildScheduleNavigationHref(navigation.search, {
        view,
        season: seasonId,
        week: null,
        owner: view === "team" ? persistedOwnerId : null,
      });
      navigation.push(href, () => setSeasonId(seasonId));
    },
    [navigation, persistedOwnerId, setSeasonId, view],
  );

  const selectWeek = useCallback(
    (weekId: string) => {
      const href = buildScheduleNavigationHref(navigation.search, {
        view: view === "nhl" ? "nhl" : "week",
        season: effectiveSeasonId,
        week: weekId,
      });
      navigation.push(href, () => setWeekId(weekId));
    },
    [effectiveSeasonId, navigation, setWeekId, view],
  );

  const selectOwner = useCallback(
    (ownerId: string) => {
      const href = buildScheduleNavigationHref(navigation.search, {
        view: "team",
        season: effectiveSeasonId,
        owner: ownerId,
      });
      navigation.push(href, () => setOwnerId(ownerId));
    },
    [effectiveSeasonId, navigation, setOwnerId],
  );

  return {
    isReady: routeDataReady && storeMatches,
    selectedOwnerId: effectiveOwnerId,
    selectedSeasonId: effectiveSeasonId,
    selectedView: view,
    selectedWeekId: effectiveWeekId,
    selectOwner,
    selectSeason,
    selectView,
    selectWeek,
  };
}

export function useStandingsContextNavigation() {
  const navigation = useContextualRouter();
  const { hasHydrated } = useNavigationHydration();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const persistedView = useNavStore((state) => state.selectedStandingsType);
  const setView = useNavStore((state) => state.setStandingsType);
  const setSeasonId = useNavStore((state) => state.setSeasonId);
  const { effectiveSeasonId, isSeasonDataReady, persistedSeasonId, seasons } =
    useResolvedSeasonId(query.season);
  const today = useLeagueToday();
  const midseasonViewsOpen = areMidseasonStandingsViewsOpen(
    seasons.find((season) => season.id === effectiveSeasonId),
    today,
  );
  const view = resolveContextualSelection({
    explicitValue: query.view === "wildcard" ? "playoff" : query.view,
    persistedValue: persistedView === "wildcard" ? "playoff" : persistedView,
    validValues: midseasonViewsOpen
      ? STANDINGS_NAVIGATION_VIEWS
      : STANDINGS_NAVIGATION_VIEWS.filter((view) => view !== "awards"),
    fallbackValue: "overall",
  }).value;
  const routeDataReady = hasHydrated && isSeasonDataReady;
  const storeMatches =
    persistedView === view &&
    (effectiveSeasonId === null || persistedSeasonId === effectiveSeasonId);

  useEffect(() => {
    if (!routeDataReady || !navigation.shouldSyncCurrentUrl) return;
    if (persistedView !== view) setView(view);
    if (effectiveSeasonId && persistedSeasonId !== effectiveSeasonId) {
      setSeasonId(effectiveSeasonId);
    }
    const canonicalHref = buildStandingsNavigationHref(navigation.search, {
      view,
      season: effectiveSeasonId,
    });
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [
    effectiveSeasonId,
    navigation,
    persistedSeasonId,
    persistedView,
    routeDataReady,
    setSeasonId,
    setView,
    view,
  ]);

  const selectView = useCallback(
    (nextView: StandingsNavigationView) => {
      if (!isStandingsNavigationView(nextView)) return;
      const href = buildStandingsNavigationHref(navigation.search, {
        view: nextView,
        season: effectiveSeasonId,
      });
      navigation.push(href, () => setView(nextView));
    },
    [effectiveSeasonId, navigation, setView],
  );
  const selectSeason = useCallback(
    (seasonId: string) => {
      const href = buildStandingsNavigationHref(navigation.search, {
        view,
        season: seasonId,
      });
      navigation.push(href, () => setSeasonId(seasonId));
    },
    [navigation, setSeasonId, view],
  );

  return {
    isReady: routeDataReady && storeMatches,
    selectedSeasonId: effectiveSeasonId,
    selectedView: view,
    midseasonViewsOpen,
    selectSeason,
    selectView,
  };
}

export function useLockerRoomContextNavigation(synchronizeRoute = true) {
  const navigation = useContextualRouter();
  const { hasHydrated } = useNavigationHydration();
  const { session, status: authStatus } = useAuthSession();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const persistedView = useNavStore((state) => state.selectedLockerRoomType);
  const persistedOwnerId = useNavStore((state) => state.selectedOwnerId);
  const setView = useNavStore((state) => state.setLockerRoomType);
  const setOwnerId = useNavStore((state) => state.setOwnerId);
  const { effectiveSeasonId, isSeasonDataReady } = useResolvedSeasonId(
    query.season,
  );
  const teamCatalog = useLockerRoomTeamOptions();
  const validOwnerIds = useMemo(
    () => uniqueOwnerIds(teamCatalog.teamOptions),
    [teamCatalog.teamOptions],
  );
  const ownOwnerId = session?.user.ownerId
    ? String(session.user.ownerId)
    : null;
  const browsedOwner = resolveLockerRoomOwnerId(
    query.owner,
    ownOwnerId,
    persistedOwnerId,
    validOwnerIds,
  );
  const today = useLeagueToday();
  const previewOffseason =
    process.env.NEXT_PUBLIC_VERCEL_ENV !== "production" &&
    query.view === "freeAgency" &&
    new URLSearchParams(navigation.search).get("preview") === "offseason";
  const marketView = seasonalMarketView(
    teamCatalog.seasons,
    today,
    previewOffseason,
  );
  const requestedView = resolveContextualSelection({
    explicitValue:
      query.view === "draftInventory" ? "draftSeasons" : query.view,
    persistedValue: persistedView,
    validValues: LOCKER_ROOM_NAVIGATION_VIEWS,
    fallbackValue: "roster",
  }).value;
  const marketOwner = lockerRoomMarketOwner(
    session?.user,
    teamCatalog.teamOptions,
  );
  const { view, ownerId } = resolveMarketAccess(
    requestedView === "waivers" || requestedView === "freeAgency"
      ? marketView
      : requestedView,
    browsedOwner,
    marketOwner,
  );
  const routeDataReady =
    hasHydrated &&
    isSeasonDataReady &&
    !teamCatalog.isLoading &&
    authStatus !== "loading";
  const storeMatches =
    persistedView === view &&
    (ownerId === null || persistedOwnerId === ownerId);

  useEffect(() => {
    if (
      !synchronizeRoute ||
      !routeDataReady ||
      !navigation.shouldSyncCurrentUrl
    )
      return;
    if (persistedView !== view) setView(view);
    if (ownerId && persistedOwnerId !== ownerId) setOwnerId(ownerId);
    const canonicalHref = buildLockerRoomNavigationHref(navigation.search, {
      view,
      season: effectiveSeasonId,
      owner: ownerId,
    });
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [
    synchronizeRoute,
    effectiveSeasonId,
    navigation,
    ownerId,
    persistedOwnerId,
    persistedView,
    routeDataReady,
    setOwnerId,
    setView,
    view,
  ]);

  const selectView = useCallback(
    (nextView: LockerRoomNavigationView) => {
      if (!isLockerRoomNavigationView(nextView)) return;
      if (isMarketView(nextView) && !marketOwner) return;
      const href = buildLockerRoomNavigationHref(navigation.search, {
        view: nextView,
        season: effectiveSeasonId,
        owner: isMarketView(nextView) ? marketOwner : ownerId,
      });
      navigation.push(href, () => setView(nextView));
    },
    [effectiveSeasonId, navigation, ownerId, marketOwner, setView],
  );
  const selectOwner = useCallback(
    (nextOwnerId: string) => {
      if (isMarketView(view)) return;
      const href = buildLockerRoomNavigationHref(navigation.search, {
        view,
        season: effectiveSeasonId,
        owner: nextOwnerId,
      });
      // The route layout owns store synchronization for header selections.
      navigation.push(href, () => {
        if (synchronizeRoute) setOwnerId(nextOwnerId);
      });
    },
    [effectiveSeasonId, navigation, setOwnerId, synchronizeRoute, view],
  );

  return {
    isReady: routeDataReady && storeMatches,
    canAccessMarket: Boolean(marketOwner),
    marketView,
    previewOffseason,
    teamOptions: teamCatalog.teamOptions,
    activeTeams: teamCatalog.activeTeams,
    inactiveTeams: teamCatalog.inactiveTeams,
    seasons: teamCatalog.seasons,
    selectedOwnerId: ownerId,
    selectedSeasonId: effectiveSeasonId,
    selectedView: view,
    selectOwner,
    selectView,
  };
}

export function useLeagueOfficeContextNavigation() {
  const navigation = useContextualRouter();
  const { seasons } = useSeasonState();
  const showMockDraft = Boolean(findMockDraftSeason(seasons));
  const { hasHydrated } = useNavigationHydration();
  const { status } = useAuthSession();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const persistedView = useNavStore((state) => state.selectedLeagueOfficeType);
  const setView = useNavStore((state) => state.setLeagueOfficeType);
  const isMockDraftPage = navigation.pathname === "/leagueoffice/mock-draft";
  const validViews = getLeagueOfficeNavigationViews();
  const view = resolveContextualSelection({
    explicitValue: isMockDraftPage ? null : query.view,
    persistedValue: isMockDraftPage ? "draft" : persistedView,
    validValues: validViews,
    fallbackValue: "draft",
  }).value;
  const { effectiveSeasonId, isSeasonDataReady } = useResolvedSeasonId(
    query.season,
  );
  const routeDataReady =
    hasHydrated && isSeasonDataReady && status !== "loading";
  const storeMatches = isMockDraftPage
    ? persistedView === "mockDraft"
    : persistedView === view;

  useEffect(() => {
    if (!routeDataReady || !navigation.shouldSyncCurrentUrl) return;
    if (isMockDraftPage) {
      if (persistedView !== "mockDraft") setView("mockDraft");
      return;
    }
    if (persistedView !== view) setView(view);
    const canonicalHref = buildLeagueOfficeNavigationHref(navigation.search, {
      view,
      season: effectiveSeasonId,
    });
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [
    effectiveSeasonId,
    isMockDraftPage,
    navigation,
    persistedView,
    routeDataReady,
    setView,
    view,
  ]);

  const selectView = useCallback(
    (nextView: LeagueOfficeNavigationView | "mockDraft") => {
      if (nextView === "mockDraft") {
        navigation.push(
          buildContextualNavigationHref(
            "/leagueoffice/mock-draft",
            navigation.search,
            { season: effectiveSeasonId },
          ),
          () => setView("mockDraft"),
        );
        return;
      }
      if (!validViews.includes(nextView)) return;
      const href = buildLeagueOfficeNavigationHref(navigation.search, {
        view: nextView,
        season: effectiveSeasonId,
      });
      navigation.push(href, () => setView(nextView));
    },
    [effectiveSeasonId, navigation, setView, validViews],
  );

  return {
    isMockDraftPage,
    showMockDraft,
    isReady: routeDataReady && storeMatches,
    selectedSeasonId: effectiveSeasonId,
    selectedView: isMockDraftPage ? ("mockDraft" as const) : view,
    selectView,
  };
}

export function useAdminContextNavigation() {
  const navigation = useContextualRouter();
  const { status } = useAuthSession();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const view = resolveAdminView(query.view);
  const isReady = status !== "loading";

  useEffect(() => {
    if (!isReady || !navigation.shouldSyncCurrentUrl) return;
    const canonicalHref = buildAdminNavigationHref(navigation.search, {
      view,
    });
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [isReady, navigation, view]);

  const selectView = useCallback(
    (nextView: AdminNavigationView) => {
      if (!ADMIN_NAVIGATION_VIEWS.includes(nextView)) return;
      navigation.push(
        buildAdminNavigationHref(navigation.search, { view: nextView }),
        () => undefined,
      );
    },
    [navigation],
  );

  return {
    isReady,
    selectedView: view,
    selectView,
  };
}

export function useDraftTeamsContextNavigation({
  excludedOwnerId,
  isLoading,
  teams,
}: {
  excludedOwnerId?: string | null;
  isLoading: boolean;
  teams: readonly GSHLTeam[];
}) {
  const navigation = useContextualRouter();
  const { hasHydrated } = useNavigationHydration();
  const query = useMemo(
    () => readContextualNavigationQuery(navigation.search),
    [navigation.search],
  );
  const persistedOwnerId = useNavStore((state) => state.selectedOwnerId);
  const setOwnerId = useNavStore((state) => state.setOwnerId);
  const isTeamsPage =
    navigation.pathname === "/draft/teams" ||
    navigation.pathname.startsWith("/draft/teams/");
  const selectableTeams = useMemo(
    () => buildDraftTeamOptions(teams, excludedOwnerId),
    [excludedOwnerId, teams],
  );
  const validOwnerIds = useMemo(
    () => uniqueOwnerIds(selectableTeams),
    [selectableTeams],
  );
  const ownerId = resolveId(
    query.owner,
    persistedOwnerId,
    validOwnerIds,
    validOwnerIds[0] ?? null,
  );
  const routeDataReady = !isTeamsPage || (hasHydrated && !isLoading);
  const storeMatches =
    !isTeamsPage || ownerId === null || persistedOwnerId === ownerId;

  useEffect(() => {
    if (!isTeamsPage || !routeDataReady || !navigation.shouldSyncCurrentUrl) {
      return;
    }
    if (ownerId && persistedOwnerId !== ownerId) setOwnerId(ownerId);
    const canonicalHref = buildDraftTeamsNavigationHref(
      navigation.search,
      ownerId,
    );
    if (navigation.currentHref !== canonicalHref) {
      navigation.replace(canonicalHref);
    }
  }, [
    isTeamsPage,
    navigation,
    ownerId,
    persistedOwnerId,
    routeDataReady,
    setOwnerId,
  ]);

  const selectOwner = useCallback(
    (nextOwnerId: string) => {
      const href = buildDraftTeamsNavigationHref(
        navigation.search,
        nextOwnerId,
      );
      navigation.push(href, () => setOwnerId(nextOwnerId));
    },
    [navigation, setOwnerId],
  );

  return {
    draftHref: buildContextualNavigationHref("/draft", navigation.search, {}),
    isReady: routeDataReady && storeMatches,
    isTeamsPage,
    selectableTeams,
    selectedTeam:
      selectableTeams.find((team) => String(team.ownerId) === ownerId) ?? null,
    selectedOwnerId: ownerId,
    selectOwner,
    myTeamHref: buildContextualNavigationHref(
      "/draft/my-team",
      navigation.search,
      {},
    ),
    teamsHref: buildDraftTeamsNavigationHref(navigation.search, ownerId),
  };
}
