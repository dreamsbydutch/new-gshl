"use client";

import { useLeagueToday } from "@gshl-hooks/features/useLeagueToday";
import {
  areMidseasonStandingsViewsOpen,
  isSeasonAwardsInProgress,
} from "@gshl-utils/features/season-awards";
import { useSeasonNavigation } from "@gshl-hooks/features/useNavigation";
import dynamic from "next/dynamic";
import {
  useNav,
  usePlayerAwards,
  useAwardPlayers,
  useStandingsData,
  useTeamAwards,
} from "@gshl-hooks";
import {
  PlayoffBracketSkeleton,
  PowerRankingsSkeleton,
  SeasonAwardsSkeleton,
  StandingsSkeleton,
} from "@gshl-skeletons";

const NHLStandings = dynamic(
  () => import("./NHLStandings").then((module) => module.NHLStandings),
  { loading: () => <StandingsSkeleton /> },
);
const NHLLeaders = dynamic(
  () => import("./NHLLeaders").then((module) => module.NHLLeaders),
  { loading: () => <StandingsSkeleton /> },
);
const GSHLLeaders = dynamic(
  () => import("./GSHLLeaders").then((module) => module.GSHLLeaders),
  { loading: () => <StandingsSkeleton /> },
);

const PlayoffBracket = dynamic(
  () =>
    import("@gshl-components/league/PlayoffBracket").then(
      (module) => module.PlayoffBracket,
    ),
  { loading: () => <PlayoffBracketSkeleton /> },
);
const SeasonAwards = dynamic(
  () =>
    import("@gshl-components/league/SeasonAwards").then(
      (module) => module.SeasonAwards,
    ),
  { loading: () => <SeasonAwardsSkeleton /> },
);
const StandingsTable = dynamic(
  () =>
    import("@gshl-components/league/StandingsContainer").then(
      (module) => module.StandingsTable,
    ),
  { loading: () => <StandingsSkeleton /> },
);
const PowerRankings = dynamic(
  () =>
    import("@gshl-components/standings/PowerRankings").then(
      (module) => module.PowerRankings,
    ),
  { loading: () => <PowerRankingsSkeleton /> },
);

export function StandingsContent() {
  const { selectedStandingsType } = useNav();
  if (selectedStandingsType === "nhl") return <NHLStandings />;
  if (selectedStandingsType === "nhlLeaders") return <NHLLeaders />;
  if (selectedStandingsType === "leaders") {
    return <GSHLLeaders mode="players" />;
  }
  if (selectedStandingsType === "teamLeaders") {
    return <GSHLLeaders mode="teams" />;
  }
  return <GSHLStandingsContent />;
}

function GSHLStandingsContent() {
  const { selectedSeason: navigationSeason } = useSeasonNavigation();
  const today = useLeagueToday();
  const bracketOpen = areMidseasonStandingsViewsOpen(navigationSeason, today);
  const {
    selectedSeason,
    selectedSeasonId,
    groups,
    matchups,
    standingsType,
    teams,
    stats,
    powerRankings,
    isLoading,
  } = useStandingsData({ includeMatchups: bracketOpen });
  const isAwardsView = (standingsType ?? "overall") === "awards";

  const recorded =
    isAwardsView &&
    !!selectedSeasonId && !!selectedSeason &&
    !isSeasonAwardsInProgress(selectedSeason);
  const { data: playerAwards = [], isLoading: playerAwardsLoading } =
    usePlayerAwards({
      seasonId: selectedSeasonId ?? undefined,
      enabled: recorded,
      orderBy: { award: "asc" },
    });
  const { data: teamAwards = [], isLoading: teamAwardsLoading } = useTeamAwards(
    {
      seasonId: selectedSeasonId ?? undefined,
      enabled: recorded,
      orderBy: { award: "asc" },
    },
  );
  const {
    players,
    totals,
    isLoading: playersLoading,
  } = useAwardPlayers(
    isAwardsView && selectedSeason && !playerAwardsLoading
      ? (selectedSeasonId ?? undefined)
      : undefined,
    recorded
      ? playerAwards.flatMap((a) => [a.playerId, ...(a.nomineeIds ?? [])])
      : undefined,
  );
  if (
    isLoading ||
    (isAwardsView &&
      (playerAwardsLoading || teamAwardsLoading || playersLoading))
  ) {
    if (isAwardsView) {
      return <SeasonAwardsSkeleton />;
    }
    if (standingsType === "playoff" && bracketOpen) {
      return <PlayoffBracketSkeleton />;
    }
    if ((standingsType ?? "overall") === "power") {
      return <PowerRankingsSkeleton />;
    }
    return <StandingsSkeleton />;
  }

  if (isAwardsView) {
    return (
      <SeasonAwards
        teamStats={stats}
        playerAwards={playerAwards}
        teamAwards={teamAwards}
        players={players}
        playerTotals={totals}
        season={selectedSeason ?? null}
        teams={teams}
      />
    );
  }

  if ((standingsType ?? "overall") === "power") {
    return (
      <PowerRankings
        season={selectedSeason ?? null}
        rankings={powerRankings}
        stats={stats}
      />
    );
  }

  return (
    <>
      {standingsType === "playoff" && bracketOpen && (
        <PlayoffBracket
          matchups={matchups}
          teams={teams}
          stats={stats}
          season={selectedSeason ?? null}
        />
      )}
      <StandingsTable
        groups={groups}
        selectedSeason={selectedSeason ?? null}
        standingsType={standingsType ?? "overall"}
      />
    </>
  );
}
