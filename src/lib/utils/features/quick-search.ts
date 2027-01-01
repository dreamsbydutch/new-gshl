import type {
  GSHLTeam,
  PlayerDirectoryEntry,
  QuickSearchDestination,
  QuickSearchPlayerResult,
  QuickSearchResults,
  QuickSearchTeamResult,
} from "@gshl-types";

export const QUICK_SEARCH_DESTINATIONS: readonly QuickSearchDestination[] = [
  {
    id: "home",
    label: "Home",
    href: "/",
    group: "Navigate",
    keywords: ["dashboard", "scoreboard", "overview"],
  },
  {
    id: "matchups",
    label: "Matchups & Schedule",
    href: "/schedule?view=week",
    group: "Navigate",
    keywords: ["schedule", "week", "scores", "games"],
  },
  {
    id: "league",
    label: "League Overview",
    href: "/league",
    group: "Navigate",
    keywords: ["now", "this week", "playoff picture", "power rankings"],
  },
  {
    id: "activity",
    label: "League Activity",
    href: "/activity",
    group: "Navigate",
    keywords: ["adds", "drops", "trades", "signings", "transactions", "moves"],
  },
  {
    id: "standings",
    label: "Standings",
    href: "/standings?view=overall",
    group: "Navigate",
    keywords: ["conference", "playoff", "power rankings", "awards"],
  },
  {
    id: "leaders",
    label: "League Leaders",
    href: "/standings?view=leaders",
    group: "Navigate",
    keywords: ["top players", "scoring", "rankings"],
  },
  {
    id: "stats",
    label: "Player Stats",
    href: "/stats",
    group: "Navigate",
    keywords: ["players", "numbers", "ratings", "goalies", "skaters"],
  },
  {
    id: "teams",
    label: "All Teams",
    href: "/teams",
    group: "Navigate",
    keywords: ["franchises", "rosters", "owners", "locker room"],
  },
  {
    id: "headlines",
    label: "League News",
    href: "/headlines",
    group: "Navigate",
    keywords: ["editions", "newsletter", "articles", "recap"],
  },
  {
    id: "records",
    label: "Record Book",
    href: "/records",
    group: "Navigate",
    keywords: ["history", "all-time", "milestones"],
  },
  {
    id: "owner-ladder",
    label: "Owner Ladder",
    href: "/leagueoffice?view=ownerRankings",
    group: "Navigate",
    keywords: ["gm rankings", "history", "elo"],
  },
  {
    id: "conference-battle",
    label: "Conference Battle",
    href: "/leagueoffice?view=confBattle",
    group: "Navigate",
    keywords: ["sunview", "hickory hotel", "conference contest"],
  },
  {
    id: "free-agency",
    label: "Free Agency",
    href: "/leagueoffice?view=freeAgents",
    group: "Navigate",
    keywords: ["ufa", "contracts", "signing", "market"],
  },
  {
    id: "draft",
    label: "Draft Hub",
    href: "/draft",
    group: "Navigate",
    keywords: ["draft board", "picks", "draft classes", "mock draft"],
  },
  {
    id: "rulebook",
    label: "Rulebook",
    href: "/rulebook",
    group: "Navigate",
    keywords: ["rules", "salary cap", "scoring", "constitution"],
  },
  {
    id: "international",
    label: "International Hockey",
    href: "/international",
    group: "Navigate",
    keywords: ["olympics", "world juniors", "four nations", "rosters"],
  },
];

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function scoreTextMatch(candidate: string, query: string): number {
  const normalized = normalizeSearchText(candidate);
  if (!normalized) return 0;
  if (normalized === query) return 4;
  if (normalized.startsWith(query)) return 3;
  if (normalized.split(/[\s-]+/).some((part) => part.startsWith(query))) {
    return 2;
  }
  if (normalized.includes(query)) return 1;
  return 0;
}

export function rankQuickSearchMatches(
  rawQuery: string,
  {
    players,
    teams,
    seasonId,
    maxPlayers = 8,
    maxTeams = 6,
    maxDestinations = 5,
  }: {
    players: readonly PlayerDirectoryEntry[];
    teams: readonly GSHLTeam[];
    seasonId?: string | null;
    maxPlayers?: number;
    maxTeams?: number;
    maxDestinations?: number;
  },
): QuickSearchResults {
  const query = normalizeSearchText(rawQuery);
  const teamNameByOwner = new Map<string, string>();
  for (const team of teams) {
    if (team.ownerId && team.name) {
      teamNameByOwner.set(String(team.ownerId), team.name);
    }
  }

  const buildTeamResult = (team: GSHLTeam): QuickSearchTeamResult => {
    const params = new URLSearchParams({ view: "roster" });
    if (team.ownerId) params.set("owner", String(team.ownerId));
    const resolvedSeasonId = team.seasonId ?? seasonId;
    if (resolvedSeasonId) params.set("season", String(resolvedSeasonId));
    return {
      id: String(team.id),
      name: team.name ?? "Unnamed team",
      abbr: team.abbr,
      logoUrl: team.logoUrl,
      ownerName: team.ownerNickname ?? team.ownerFirstName ?? null,
      href: `/lockerroom?${params.toString()}`,
    };
  };

  if (!query) {
    return {
      players: [],
      teams: [...teams]
        .filter((team) => Boolean(team.ownerId))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
        .slice(0, maxTeams)
        .map(buildTeamResult),
      destinations: QUICK_SEARCH_DESTINATIONS.slice(0, maxDestinations),
    };
  }

  const matchedTeams = teams
    .filter((team) => Boolean(team.ownerId))
    .map((team) => {
      const score = Math.max(
        scoreTextMatch(team.name ?? "", query),
        scoreTextMatch(team.abbr ?? "", query),
        scoreTextMatch(
          `${team.ownerFirstName ?? ""} ${team.ownerLastName ?? ""} ${team.ownerNickname ?? ""}`,
          query,
        ),
      );
      return { team, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.team.name ?? "").localeCompare(b.team.name ?? "");
    })
    .slice(0, maxTeams)
    .map(({ team }) => buildTeamResult(team));

  const matchedPlayers: QuickSearchPlayerResult[] = players
    .map((player) => {
      const score = Math.max(
        scoreTextMatch(player.fullName ?? "", query),
        scoreTextMatch(player.nhlTeam ?? "", query) > 2 ? 1 : 0,
      );
      return { player, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const rankA = a.player.currentRk ?? Number.POSITIVE_INFINITY;
      const rankB = b.player.currentRk ?? Number.POSITIVE_INFINITY;
      if (rankA !== rankB) return rankA - rankB;
      return (a.player.fullName ?? "").localeCompare(b.player.fullName ?? "");
    })
    .slice(0, maxPlayers)
    .map(({ player }) => ({
      id: String(player.id),
      fullName: player.fullName,
      nhlTeam: player.nhlTeam,
      nhlPos: player.nhlPos,
      gshlTeamName: player.ownerId
        ? (teamNameByOwner.get(String(player.ownerId)) ?? null)
        : null,
      currentRk: player.currentRk,
    }));

  const matchedDestinations = QUICK_SEARCH_DESTINATIONS.map((destination) => {
    const score = Math.max(
      scoreTextMatch(destination.label, query),
      ...destination.keywords.map((keyword) => scoreTextMatch(keyword, query)),
    );
    return { destination, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxDestinations)
    .map(({ destination }) => destination);

  return {
    players: matchedPlayers,
    teams: matchedTeams,
    destinations: matchedDestinations,
  };
}
