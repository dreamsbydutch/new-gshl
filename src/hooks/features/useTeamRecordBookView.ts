"use client";

import { isOwnerAward } from "@gshl-lib/config/awards";
import {
  isRecordBookAwardKey,
  getRecordBookVisibleAwards,
} from "@gshl-utils/features/team-record-book";
import { useCallback, useMemo, useState } from "react";
import type {
  RecordBookGroup,
  RecordBookSortKey,
  RecordBookSortState,
  RecordBookView,
  SeasonType as SeasonTypeValue,
  TeamRecordBookProps,
  UseTeamRecordBookViewResult,
} from "@gshl-types";
import {
  AwardsList,
  buildRecordBookAwardRows,
  buildRecordBookPlayerRows,
  getOwnerTeamIds,
  PositionGroup,
  RECORD_BOOK_GOALIE_COLUMNS,
  RECORD_BOOK_SKATER_COLUMNS,
  SeasonType,
  sortRecordBookPlayerRows,
} from "@gshl-utils";

const SEASON_TYPE_ORDER: SeasonTypeValue[] = [
  SeasonType.REGULAR_SEASON,
  SeasonType.PLAYOFFS,
  SeasonType.LOSERS_TOURNAMENT,
];

function getDefaultPlayerSortKey(group: RecordBookGroup): RecordBookSortKey {
  return group === "goalie" ? "W" : "P";
}

function getDefaultSort(group: RecordBookGroup): RecordBookSortState {
  return { key: getDefaultPlayerSortKey(group), direction: "desc" };
}

function getNewSortDirection(key: RecordBookSortKey): "asc" | "desc" {
  return key === "playerName" || key === "positions" || key === "GAA"
    ? "asc"
    : "desc";
}

export function useTeamRecordBookView(
  props: TeamRecordBookProps,
  view: RecordBookView,
): UseTeamRecordBookViewResult {
  const {
    allTeams,
    careerSplits,
    currentTeam,
    nhlTeams,
    playerAwards,
    teamAwards,
    playerTotals,
    players,
    seasonSplits,
    seasons,
  } = props;
  const [group, setGroup] = useState<RecordBookGroup>("skater");
  const [seasonType, setSeasonType] = useState<SeasonTypeValue>(
    SeasonType.REGULAR_SEASON,
  );
  const [query, setQuery] = useState("");
  const [requestedSort, setSort] = useState<RecordBookSortState>(() =>
    getDefaultSort("skater"),
  );

  const playersById = useMemo(
    () => new Map(players.map((player) => [String(player.id), player])),
    [players],
  );
  const nhlTeamsByAbbr = useMemo(
    () => new Map(nhlTeams.map((team) => [team.abbr, team])),
    [nhlTeams],
  );
  const seasonsById = useMemo(
    () => new Map(seasons.map((season) => [String(season.id), season.year])),
    [seasons],
  );
  const ownerTeamIds = useMemo(
    () => getOwnerTeamIds(allTeams, currentTeam),
    [allTeams, currentTeam],
  );
  const cupSeasonIds = useMemo(
    () =>
      new Set(
        teamAwards
          .filter(
            (award) =>
              award.award === AwardsList.GSHL_CUP &&
              isOwnerAward(award, currentTeam.ownerId, ownerTeamIds),
          )
          .map((award) => String(award.seasonId)),
      ),
    [currentTeam.ownerId, ownerTeamIds, teamAwards],
  );
  const allAwardRows = useMemo(
    () =>
      buildRecordBookAwardRows({
        allTeams,
        currentTeam,
        nhlTeamsByAbbr,
        playerAwards,
        playerTotals,
        playersById,
        seasonsById,
      }),
    [
      allTeams,
      currentTeam,
      nhlTeamsByAbbr,
      playerAwards,
      playerTotals,
      playersById,
      seasonsById,
    ],
  );
  const playerRowSets = useMemo(
    () =>
      buildRecordBookPlayerRows({
        awardRows: allAwardRows,
        careerSplits,
        cupSeasonIds,
        seasons,
        ownerTeamIds,
        nhlTeamsByAbbr,
        playersById,
        seasonSplits,
        seasonsById,
      }),
    [
      careerSplits,
      allAwardRows,
      cupSeasonIds,
      seasons,
      ownerTeamIds,
      nhlTeamsByAbbr,
      playersById,
      seasonSplits,
      seasonsById,
    ],
  );
  const seasonTypes = useMemo(() => {
    const availableTypes = new Set(
      [...playerRowSets.careerRows, ...playerRowSets.seasonRows].map(
        (row) => row.seasonType,
      ),
    );
    const ordered = SEASON_TYPE_ORDER.filter((value) =>
      availableTypes.has(value),
    );
    return ordered.length > 0 ? ordered : [SeasonType.REGULAR_SEASON];
  }, [playerRowSets]);
  const selectedSeasonType = seasonTypes.includes(seasonType)
    ? seasonType
    : (seasonTypes[0] ?? SeasonType.REGULAR_SEASON);
  const sort = useMemo(() => {
    if (
      (isRecordBookAwardKey(requestedSort.key) &&
        !getRecordBookVisibleAwards(group, selectedSeasonType).includes(
          requestedSort.key,
        )) ||
      (view === "career" && requestedSort.key === "seasonYear") ||
      (view === "season" && requestedSort.key === "seasonCount")
    )
      return getDefaultSort(group);
    return requestedSort;
  }, [group, requestedSort, view, selectedSeasonType]);

  const columns =
    group === "goalie"
      ? RECORD_BOOK_GOALIE_COLUMNS
      : RECORD_BOOK_SKATER_COLUMNS;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const playerRows = useMemo(() => {
    const source =
      view === "season" ? playerRowSets.seasonRows : playerRowSets.careerRows;
    const filtered = source.filter((row) => {
      const isGoalie = row.positionGroup === PositionGroup.G;
      if (row.seasonType !== selectedSeasonType) return false;
      if (group === "goalie" ? !isGoalie : isGoalie) return false;
      if (!normalizedQuery) return true;
      return [
        row.playerName,
        row.positions,
        row.seasonYear,
        row.firstSeason,
        row.lastSeason,
      ].some((value) =>
        String(value ?? "")
          .toLocaleLowerCase()
          .includes(normalizedQuery),
      );
    });
    return sortRecordBookPlayerRows(filtered, sort);
  }, [group, normalizedQuery, playerRowSets, selectedSeasonType, sort, view]);
  const onGroupChange = useCallback((nextGroup: RecordBookGroup) => {
    setGroup(nextGroup);
    setSort(getDefaultSort(nextGroup));
  }, []);
  const onSeasonTypeChange = useCallback((nextSeasonType: SeasonTypeValue) => {
    setSeasonType(nextSeasonType);
  }, []);
  const onSort = useCallback(
    (key: RecordBookSortKey) => {
      setSort({
        key,
        direction:
          sort.key === key
            ? sort.direction === "asc"
              ? "desc"
              : "asc"
            : getNewSortDirection(key),
      });
    },
    [sort],
  );
  return {
    columns,
    group,
    onGroupChange,
    onSeasonTypeChange,
    onSort,
    playerRows,
    query,
    seasonType: selectedSeasonType,
    seasonTypes,
    setQuery,
    sort,
  };
}
