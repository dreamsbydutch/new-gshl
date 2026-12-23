"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LockerRoomHeader } from "@gshl-components/team/LockerRoomHeader";
import { TradeBlockPlayerIds } from "@gshl-components/player/PlayerTradeBlockBadge";
import { useTradeBlockPlayerIds } from "@gshl-hooks/features/useTradeBlockBoard";
import { OpenMarketTradeOffers } from "@gshl-components/team/OpenMarketTradeOffers";
import { TeamMarketSnapshot } from "@gshl-components/team/TeamMarketSnapshot";
import {
  useAuthSession,
  useCareerSplits,
  usePlayers,
  usePlayersByIds,
  usePlayerSplitsByTeams,
  usePlayerTotalsByPlayers,
  usePlayerAwards,
  useSeasonState,
  useLockerRoomContextNavigation,
  useLockerRoomTeamOptions,
  useNHLTeams,
  useNav,
  useContractData,
  useTeamAwards,
} from "@gshl-hooks";
import { useTeamMarketSnapshot } from "@gshl-hooks/features/useTeamMarketSnapshot";
import type { MarketPositionSlot } from "@gshl-lib/types/market-snapshot";
import {
  setTradeCounterHandoff,
  setTradeTargetHandoff,
} from "@gshl-hooks/features/useTradeDraftHandoff";
import { recordBookAwardPlayerIds } from "@gshl-utils/features/team-record-book";
import { toggleWaiverPosition } from "@gshl-utils/features/waivers";
import { getOwnerTeamIds, resolveSalaryCapSeason } from "@gshl-utils";
import { isRosterSigningWindowOpen } from "@gshl-utils/features/roster-signing-window";
import { resolveUfaSigningSeason } from "@gshl-utils/features/ufa-deadline";
import {
  ContractHistorySkeleton,
  DraftPickListSkeleton,
  LockerRoomHeaderSkeleton,
  LockerRoomSkeleton,
  TeamContractTableSkeleton,
  TeamHistorySkeleton,
  TeamRecordBookSkeleton,
  TeamRosterSkeleton,
  TrophyCaseSkeleton,
} from "@gshl-skeletons";

const TeamRecordBook = dynamic(
  () =>
    import("@gshl-components/team/TeamRecordBook").then(
      (module) => module.TeamRecordBook,
    ),
  { loading: () => <TeamRecordBookSkeleton /> },
);
const TeamPicks = dynamic(
  () =>
    import("@gshl-components/team/TeamPicks").then(
      (module) => module.TeamPicks,
    ),
  { loading: () => <DraftPickListSkeleton /> },
);
const TrophyCase = dynamic(
  () =>
    import("@gshl-components/team/TrophyCase").then(
      (module) => module.TrophyCase,
    ),
  { loading: () => <TrophyCaseSkeleton /> },
);
const TeamHistoryContainer = dynamic(
  () =>
    import("@gshl-components/team/TeamHistory").then(
      (module) => module.TeamHistoryContainer,
    ),
  { loading: () => <TeamHistorySkeleton /> },
);
const TeamRoster = dynamic(
  () =>
    import("@gshl-components/team/TeamRoster").then(
      (module) => module.TeamRoster,
    ),
  { loading: () => <TeamRosterSkeleton /> },
);
const TeamContractTable = dynamic(
  () =>
    import("@gshl-components/contracts/ContractTable").then(
      (module) => module.TeamContractTable,
    ),
  { loading: () => <TeamContractTableSkeleton /> },
);
const FranchiseContractHistory = dynamic(
  () =>
    import("@gshl-components/contracts/ContractHistory").then(
      (module) => module.FranchiseContractHistory,
    ),
  { loading: () => <ContractHistorySkeleton /> },
);

const TradeBlock = dynamic(
  () =>
    import("@gshl-components/team/TradeBlock").then(
      (module) => module.TradeBlock,
    ),
  {
    loading: () => (
      <p className="py-3 text-xs text-slate-500">Loading trade block...</p>
    ),
  },
);
const WaiverWire = dynamic(
  () =>
    import("@gshl-components/team/WaiverWire").then(
      (module) => module.WaiverWire,
    ),
  {
    loading: () => (
      <p className="py-3 text-xs text-slate-500">Loading waivers...</p>
    ),
  },
);
const MakeTradeBuilder = dynamic(
  () =>
    import("@gshl-components/team/MakeTradeBuilder").then(
      (module) => module.MakeTradeBuilder,
    ),
  {
    loading: () => (
      <p className="py-3 text-xs text-slate-500">Loading trade builder...</p>
    ),
  },
);
const UfaLeagueOffice = dynamic(
  () =>
    import("@gshl-components/contracts/UfaSigning").then(
      (module) => module.UfaLeagueOffice,
    ),
  {
    loading: () => (
      <p className="py-3 text-xs text-slate-500">Loading free agency...</p>
    ),
  },
);
const TeamSeasonsHistory = dynamic(
  () =>
    import("@gshl-components/team/TeamSeasonsHistory").then(
      (module) => module.TeamSeasonsHistory,
    ),
  {
    loading: () => (
      <p className="py-3 text-xs text-slate-500">Loading seasons...</p>
    ),
  },
);

export function LockerRoomContent() {
  const { session } = useAuthSession();
  const blockPositions = useState<MarketPositionSlot[]>([]);
  const ufaPositions = useState<MarketPositionSlot[]>([]);
  const waiverPositions = useState<MarketPositionSlot[]>([]);
  const { selectedLockerRoomType: storedView, selectedOwnerId } = useNav();
  const [selectedMarketPositions, setSelectedMarketPositions] =
    storedView === "freeAgency"
      ? ufaPositions
      : storedView === "waivers"
        ? waiverPositions
        : blockPositions;
  const lockerRoomNav = useLockerRoomContextNavigation(false);

  function toggleMarketPosition(slot: MarketPositionSlot) {
    setSelectedMarketPositions((current) => {
      if (storedView === "waivers" || storedView === "freeAgency")
        return toggleWaiverPosition(current, slot);
      const next = current.includes(slot)
        ? current.filter((item) => item !== slot)
        : [...current, slot];
      return next.length === 5 ? [] : next;
    });
  }
  const { selectedSeason, currentSeason, defaultSeason, seasons } =
    useSeasonState();
  const contextSeason = selectedSeason ?? currentSeason ?? defaultSeason;
  const showRosterSalaries = isRosterSigningWindowOpen(
    resolveUfaSigningSeason(seasons),
  );
  const selectedLockerRoomType =
    storedView === "overview" ? "roster" : storedView;
  const isOpenMarketView =
    selectedLockerRoomType === "tradeBlock" ||
    selectedLockerRoomType === "waivers" ||
    selectedLockerRoomType === "myBlock" ||
    selectedLockerRoomType === "makeTrade" ||
    selectedLockerRoomType === "freeAgency";
  const canFilterMarketByPosition =
    selectedLockerRoomType === "tradeBlock" ||
    selectedLockerRoomType === "myBlock" ||
    selectedLockerRoomType === "waivers" ||
    selectedLockerRoomType === "freeAgency";
  const salaryCapSeason = useMemo(
    () => resolveSalaryCapSeason(seasons, contextSeason, defaultSeason),
    [contextSeason, defaultSeason, seasons],
  );
  const isRosterView =
    selectedLockerRoomType === "roster" ||
    selectedLockerRoomType === "salary" ||
    selectedLockerRoomType === "capHistory";
  const teamCatalog = useLockerRoomTeamOptions();
  const teamsLoading = teamCatalog.isLoading;
  const allTeams = teamCatalog.allTeams;
  const currentTeam = teamCatalog.teamOptions.find(
    (team) => team.ownerId === selectedOwnerId,
  );
  const yahooTeamId = currentTeam?.ownerIsActive
    ? currentTeam.yahooId?.trim()
    : undefined;
  const teams = allTeams.filter(
    (team) => team.seasonId === (currentTeam?.seasonId ?? contextSeason?.id),
  );
  const isInactiveOwner = Boolean(currentTeam && !currentTeam.ownerIsActive);
  const canSeeListings = session?.user.status === "active";
  const listedPlayerIds = useTradeBlockPlayerIds({
    rosterOwnerId:
      canSeeListings &&
      !isInactiveOwner &&
      (selectedLockerRoomType === "roster" ||
        selectedLockerRoomType === "salary")
        ? currentTeam?.ownerId
        : undefined,
    showMarket: canSeeListings && isOpenMarketView,
    includePicks:
      selectedLockerRoomType === "tradeBlock" ||
      selectedLockerRoomType === "myBlock" ||
      selectedLockerRoomType === "makeTrade",
  });
  const lastTeamSeason = seasons.find(
    (season) => season.id === currentTeam?.seasonId,
  );
  const isTrophyTab = selectedLockerRoomType === "trophy";
  const isRecordBookTab = selectedLockerRoomType === "recordbook";
  const needsPlayers = isRosterView || isRecordBookTab;
  const { data: players = [], isLoading: playersLoading } = usePlayers({
    ownerId: currentTeam?.ownerId,
    enabled: needsPlayers && Boolean(currentTeam?.ownerId),
  });
  const needsNhlTeams = isRosterView || isRecordBookTab;
  const { data: nhlTeamsRaw = [], isLoading: nhlTeamsLoading } = useNHLTeams({
    enabled: needsNhlTeams,
  });
  const nhlTeams = nhlTeamsRaw;
  const { data: teamAwards = [], isLoading: teamAwardsLoading } = useTeamAwards(
    {
      enabled: isTrophyTab || isRecordBookTab,
      orderBy: { seasonId: "desc" },
    },
  );
  const { data: playerAwards = [], isLoading: playerAwardsLoading } =
    usePlayerAwards({
      enabled: isRecordBookTab,
      orderBy: { seasonId: "desc" },
    });
  const ownerTeamIds = useMemo(
    () =>
      currentTeam ? getOwnerTeamIds(allTeams, currentTeam) : new Set<string>(),
    [allTeams, currentTeam],
  );
  const careerSplitsQuery = useCareerSplits({
    enabled: isRecordBookTab,
    teamIds: [...ownerTeamIds],
  });
  const careerSplits = careerSplitsQuery.data;
  const seasonSplitsQuery = usePlayerSplitsByTeams({
    enabled: isRecordBookTab,
    teamIds: [...ownerTeamIds],
  });
  const seasonSplits = seasonSplitsQuery.data;
  const awardPlayerIds = useMemo(
    () => recordBookAwardPlayerIds(playerAwards, allTeams, ownerTeamIds),
    [playerAwards, allTeams, ownerTeamIds],
  );
  const recordBookPlayerIds = useMemo(
    () => [
      ...new Set(
        [...careerSplits, ...seasonSplits]
          .map((row) => String(row.playerId))
          .concat(awardPlayerIds)
          .filter(Boolean),
      ),
    ],
    [careerSplits, awardPlayerIds, seasonSplits],
  );
  const playerTotalsQuery = usePlayerTotalsByPlayers(
    awardPlayerIds,
    isRecordBookTab,
  );
  const recordBookPlayersQuery = usePlayersByIds(
    recordBookPlayerIds,
    isRecordBookTab &&
      !careerSplitsQuery.isLoading &&
      !seasonSplitsQuery.isLoading &&
      !playerAwardsLoading,
  );
  const recordBookPlayers = useMemo(
    () =>
      [...players, ...recordBookPlayersQuery.data].filter(
        (player, index, rows) =>
          rows.findIndex((candidate) => candidate.id === player.id) === index,
      ),
    [players, recordBookPlayersQuery.data],
  );

  const { snapshot: marketSnapshot, isLoading: marketSnapshotLoading } =
    useTeamMarketSnapshot({
      ownerId: currentTeam?.ownerId,
      seasons,
      baseSeason: salaryCapSeason,
      enabled: isOpenMarketView && session?.user.status === "active",
    });

  const {
    table: teamContractTableData,
    history: teamContractHistory,
    currentContracts,
    rosterContracts,
    contractPlayers,
    isLoading: contractDataLoading,
  } = useContractData({
    currentSeason: salaryCapSeason,
    rosterSeason: contextSeason,
    currentTeam,
    players,
    nhlTeams,
    teams,
    allTeams,
    seasons,
    enabled: isRosterView,
  });

  const isLoading =
    teamsLoading ||
    (needsPlayers && playersLoading) ||
    (isRosterView && contractDataLoading) ||
    (needsNhlTeams && nhlTeamsLoading) ||
    (isTrophyTab && teamAwardsLoading) ||
    (isRecordBookTab &&
      (teamAwardsLoading ||
        playerAwardsLoading ||
        playerTotalsQuery.isLoading ||
        recordBookPlayersQuery.isLoading ||
        careerSplitsQuery.isLoading ||
        seasonSplitsQuery.isLoading));

  if (isLoading) {
    if (selectedLockerRoomType === "history") {
      return (
        <>
          <LockerRoomHeaderSkeleton />
          <TeamHistorySkeleton />
        </>
      );
    }
    if (selectedLockerRoomType === "trophy") {
      return (
        <>
          <LockerRoomHeaderSkeleton />
          <TrophyCaseSkeleton />
        </>
      );
    }
    if (selectedLockerRoomType === "recordbook") {
      return (
        <>
          <LockerRoomHeaderSkeleton />
          <TeamRecordBookSkeleton />
        </>
      );
    }
    if (selectedLockerRoomType === "draft") {
      return (
        <>
          <LockerRoomHeaderSkeleton />
          <DraftPickListSkeleton />
        </>
      );
    }
    return <LockerRoomSkeleton />;
  }

  if (!currentTeam) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        No roster data found for the selected owner in this season.
      </div>
    );
  }
  return (
    <TradeBlockPlayerIds.Provider value={listedPlayerIds}>
      <LockerRoomHeader
        selectable
        currentTeam={currentTeam}
        headingLevel={2}
        yahooTeamId={yahooTeamId}
        canEditArena={Boolean(
          session?.user.status === "active" &&
            currentTeam.ownerId &&
            session.user.ownerId === currentTeam.ownerId &&
            (session.user.role === "owner" ||
              session.user.role === "commissioner"),
        )}
      />
      {isInactiveOwner && (
        <p className="mb-3 text-xs text-slate-500">
          <span className="font-semibold">Inactive owner</span>
          {lastTeamSeason ? ` - Last team: ${lastTeamSeason.name}` : ""}
        </p>
      )}
      {selectedLockerRoomType === "roster" && (
        <TeamRoster
          players={players}
          contracts={rosterContracts}
          currentTeam={currentTeam}
          showSalaries={showRosterSalaries}
          showContractIcons
        />
      )}
      {selectedLockerRoomType === "salary" && (
        <TeamContractTable
          {...{
            currentSeason: salaryCapSeason,
            players: contractPlayers,
            nhlTeams,
            contracts: currentContracts,
            currentTeam,
            ...teamContractTableData,
          }}
        />
      )}
      {selectedLockerRoomType === "capHistory" && (
        <FranchiseContractHistory {...teamContractHistory} />
      )}
      {isOpenMarketView && session?.user.status === "active" && (
        <>
          {!(
            lockerRoomNav.previewOffseason &&
            selectedLockerRoomType === "freeAgency"
          ) && (
            <OpenMarketTradeOffers
              variant="full"
              onCounter={(proposal) => {
                setTradeCounterHandoff(proposal);
                lockerRoomNav.selectView("makeTrade");
              }}
            />
          )}
          <TeamMarketSnapshot
            snapshot={marketSnapshot}
            isLoading={marketSnapshotLoading}
            teamName={currentTeam.name}
            selectedPositions={
              canFilterMarketByPosition ? selectedMarketPositions : undefined
            }
            onTogglePosition={
              canFilterMarketByPosition ? toggleMarketPosition : undefined
            }
            onClearPositions={
              canFilterMarketByPosition
                ? () => setSelectedMarketPositions([])
                : undefined
            }
          />
        </>
      )}
      {(selectedLockerRoomType === "tradeBlock" ||
        selectedLockerRoomType === "myBlock") &&
        (session?.user.status === "active" ? (
          <TradeBlock
            key={`${currentTeam.ownerId}-${selectedLockerRoomType}`}
            currentTeam={currentTeam}
            mode={selectedLockerRoomType === "myBlock" ? "myBlock" : "league"}
            selectedPositions={selectedMarketPositions}
            capSeasons={marketSnapshot?.capSeasons}
            onStartTrade={(asset) => {
              setTradeTargetHandoff(asset ?? null);
              lockerRoomNav.selectView("makeTrade");
            }}
          />
        ) : (
          <p className="py-6 text-sm text-slate-500">
            Sign in to explore the trade market.{" "}
            <Link
              className="underline"
              href={`/signin?callbackUrl=${encodeURIComponent(`/lockerroom?view=${selectedLockerRoomType}`)}`}
            >
              Sign in
            </Link>
          </p>
        ))}
      {selectedLockerRoomType === "waivers" &&
        (session?.user.status === "active" ? (
          <WaiverWire
            key={currentTeam.seasonId}
            currentTeam={currentTeam}
            selectedPositions={selectedMarketPositions}
          />
        ) : (
          <p className="py-6 text-sm text-slate-500">
            Sign in to browse waivers.{" "}
            <Link
              className="underline"
              href="/signin?callbackUrl=%2Flockerroom%3Fview%3Dwaivers"
            >
              Sign in
            </Link>
          </p>
        ))}
      {selectedLockerRoomType === "makeTrade" &&
        (session?.user.status === "active" ? (
          <MakeTradeBuilder
            key={`${currentTeam.ownerId}-${currentTeam.seasonId}`}
            currentTeam={currentTeam}
            seasons={seasons}
            baseSeason={salaryCapSeason}
            viewerCapSeasons={marketSnapshot?.capSeasons}
          />
        ) : (
          <p className="py-6 text-sm text-slate-500">
            Sign in to build and share trade proposals.{" "}
            <Link
              className="underline"
              href="/signin?callbackUrl=%2Flockerroom%3Fview%3DmakeTrade"
            >
              Sign in
            </Link>
          </p>
        ))}
      {selectedLockerRoomType === "freeAgency" &&
        (session?.user.status === "active" ? (
          <UfaLeagueOffice
            key={lockerRoomNav.previewOffseason ? "preview" : "live"}
            preview={lockerRoomNav.previewOffseason}
            selectedPositions={
              marketSnapshot?.positions.length || marketSnapshotLoading
                ? selectedMarketPositions
                : undefined
            }
          />
        ) : (
          <p className="py-6 text-sm text-slate-500">
            Sign in to view free agency.{" "}
            <Link
              className="underline"
              href="/signin?callbackUrl=%2Flockerroom%3Fview%3DfreeAgency"
            >
              Sign in
            </Link>
          </p>
        ))}
      {selectedLockerRoomType === "seasons" && (
        <TeamSeasonsHistory
          key={currentTeam.ownerId}
          currentTeam={currentTeam}
          allTeams={allTeams}
          seasons={seasons}
        />
      )}
      {selectedLockerRoomType === "history" && (
        <TeamHistoryContainer
          key={currentTeam.ownerId}
          {...{
            teamInfo: currentTeam,
          }}
        />
      )}
      {selectedLockerRoomType === "draft" && (
        <TeamPicks
          key={currentTeam.ownerId}
          team={currentTeam}
          teams={allTeams}
          seasons={seasons}
        />
      )}
      {selectedLockerRoomType === "trophy" && (
        <TrophyCase
          teamAwards={teamAwards}
          allTeams={allTeams}
          currentTeam={currentTeam}
          seasons={seasons}
        />
      )}
      {selectedLockerRoomType === "recordbook" && (
        <TeamRecordBook
          playerAwards={playerAwards}
          teamAwards={teamAwards}
          allTeams={allTeams}
          careerSplits={careerSplits}
          currentTeam={currentTeam}
          nhlTeams={nhlTeams}
          playerTotals={playerTotalsQuery.data}
          players={recordBookPlayers}
          seasonSplits={seasonSplits}
          seasons={seasons}
        />
      )}
    </TradeBlockPlayerIds.Provider>
  );
}
