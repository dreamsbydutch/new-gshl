import type { QueryCtx } from "../_generated/server";
import type { Team } from "../../src/lib/types";
import type { Id } from "../_generated/dataModel";
import { resolveTeamJerseyUrl } from "../../src/lib/utils/domain/team-jersey";

export async function enrichTeamRows(
  ctx: QueryCtx,
  teamRows: Team[],
  show: { email?: boolean; owing?: boolean } = {},
  franchiseOnly = false,
) {
  if (!teamRows.length) return [];

  const franchiseIds = [
    ...new Set(teamRows.map((team) => String(team.franchiseId))),
  ];
  const franchises = (
    await Promise.all(
      franchiseIds.map((id) => ctx.db.get(id as Id<"franchises">)),
    )
  ).filter((row) => row !== null);
  const ownerIds = [
    ...new Set(franchises.map((franchise) => String(franchise.ownerId))),
  ];
  const conferenceIds = [
    ...new Set([
      ...teamRows.map((team) => String(team.confId)),
      ...franchises.map((franchise) => String(franchise.confId)),
    ]),
  ];
  const [owners, conferences] = franchiseOnly
    ? [[], []]
    : await Promise.all([
        Promise.all(ownerIds.map((id) => ctx.db.get(id as Id<"owners">))),
        Promise.all(
          conferenceIds.map((id) => ctx.db.get(id as Id<"conferences">)),
        ),
      ]);
  const franchisesById = new Map(
    franchises.map((row) => [String(row._id), row]),
  );
  const ownersById = new Map(
    owners.filter((row) => row !== null).map((row) => [String(row._id), row]),
  );
  const conferencesById = new Map(
    conferences
      .filter((row) => row !== null)
      .map((row) => [String(row._id), row]),
  );

  return teamRows.map((team) => {
    const franchise = franchisesById.get(String(team.franchiseId));
    const owner = ownersById.get(String(franchise?.ownerId));
    const conference = conferencesById.get(
      String(team.confId ?? franchise?.confId),
    );
    return {
      ...team,
      name: franchise?.name ?? null,
      arenaName: franchise?.arenaName ?? null,
      abbr: franchise?.abbr ?? null,
      logoUrl: franchise?.logoUrl ?? null,
      homeJerseyUrl: resolveTeamJerseyUrl(franchise, "home"),
      awayJerseyUrl: resolveTeamJerseyUrl(franchise, "away"),
      isActive: franchise?.isActive ?? false,
      confName: conference?.name ?? null,
      confAbbr: conference?.abbr ?? null,
      confLogoUrl: conference?.logoUrl ?? null,
      ownerId: owner?._id ?? null,
      ownerFirstName: owner?.firstName ?? null,
      ownerLastName: owner?.lastName ?? null,
      ownerNickname: owner?.nickName ?? null,
      ownerEmail: show.email ? (owner?.email ?? null) : null,
      ownerOwing: show.owing ? (owner?.owing ?? null) : null,
      ownerIsActive: owner?.isActive ?? false,
    };
  });
}
