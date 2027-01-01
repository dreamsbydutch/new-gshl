import type { Row } from "./types/frontendReads";
import {
  PLAYER_NHL_DISPLAY_FIELDS,
  pickDefinedFields,
} from "./publicProjection";
import { publicRow } from "./frontendReads";
import type { loadUfaLeague } from "./ufaCatalog";
import type {
  Franchise,
  GSHLTeam,
  NHLTeam,
  Season,
} from "../../src/lib/types";

const UFA_SEASON_FIELDS = [
  "id",
  "year",
  "startDate",
  "endDate",
  "isActive",
  "signingEndDate",
  "draftStartAt",
] as const;

export const UFA_PLAYER_FIELDS = [
  "fullName",
  "nhlPos",
  "defenseSides",
  "posGroup",
  "nhlTeam",
  "isActive",
  "currentRk",
  "currentRating",
  "overallRk",
  "salary",
  "seasonRating",
  "overallRating",
] as const;

const UFA_NHL_TEAM_FIELDS = ["abbr", "logoUrl"] as const;

const UFA_FRANCHISE_FIELDS = [
  "id",
  "ownerId",
  "name",
  "logoUrl",
  "isActive",
] as const;

const UFA_TEAM_FIELDS = ["seasonId", "franchiseId"] as const;

export const UFA_CONTRACT_FIELDS = [
  "playerId",
  "ownerId",
  "seasonId",
  "contractType",
  "contractLength",
  "contractSalary",
  "startDate",
  "expiryStatus",
  "expiryDate",
  "capHit",
  "capHitEndDate",
] as const;

export const projectUfaRows = <T = Record<string, unknown>>(
  rows: readonly Row[],
  fields: readonly string[],
) => rows.map((row) => pickDefinedFields(publicRow(row), fields) as T);

export const projectUfaSeasons = (seasons: readonly Row[]) =>
  projectUfaRows<Season>(seasons, UFA_SEASON_FIELDS);

export const projectUfaStats = (stats: readonly Row[]) =>
  projectUfaRows(stats, PLAYER_NHL_DISPLAY_FIELDS);

export const projectUfaLeague = (
  league: Awaited<ReturnType<typeof loadUfaLeague>>,
) => ({
  nhlTeams: projectUfaRows<NHLTeam>(league.nhlTeams, UFA_NHL_TEAM_FIELDS),
  franchises: projectUfaRows<Franchise>(
    league.franchises,
    UFA_FRANCHISE_FIELDS,
  ),
  teams: projectUfaRows<GSHLTeam>(league.teams, UFA_TEAM_FIELDS),
});
