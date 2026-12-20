import type { Id, Doc } from "../_generated/dataModel";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import { buildLineupShame } from "../../src/lib/utils/features/lineup-shame";

function totalsFor(ctx: QueryCtx, seasonId: Id<"seasons">) {
  return ctx.db
    .query("lineupTotals")
    .withIndex("by_season", (q) => q.eq("seasonId", seasonId))
    .unique();
}

export async function publishLineupTotals(
  ctx: MutationCtx,
  seasonId: Id<"seasons">,
  preview: boolean,
) {
  const weeks = await ctx.db
    .query("weeks")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .collect();
  const through = weeks
    .filter((week) => week.weeklyRefreshCompletedAt && week.endDate)
    .map((week) => new Date(week.endDate!).toISOString().slice(0, 10))
    .sort()
    .at(-1);
  if (!through) return { changed: false, days: 0 };
  const history = await ctx.db
    .query("teamDayStatLines")
    .withIndex("by_seasonId_date", (q) =>
      q.eq("seasonId", seasonId).lte("date", through),
    )
    .take(6001);
  if (history.length === 6001)
    throw Error("Lineup season exceeds supported scope");
  const totals = new Map<string, Doc<"lineupTotals">["teams"][number]>();
  for (const row of history) {
    if (!row.date) continue;
    const total = totals.get(row.gshlTeamId) ?? {
      gshlTeamId: row.gshlTeamId,
      GP: 0,
      GS: 0,
      MS: 0,
      BS: 0,
    };
    for (const key of ["GP", "GS", "MS", "BS"] as const) {
      const value = Number(row[key]);
      if (Number.isSafeInteger(value) && value >= 0) total[key] += value;
    }
    totals.set(row.gshlTeamId, total);
  }
  const teams = [...totals.values()];
  const saved = await totalsFor(ctx, seasonId);
  const changed =
    through !== saved?.through ||
    saved.teams.length !== teams.length ||
    teams.some((team, i) =>
      ["GP", "GS", "MS", "BS", "gshlTeamId"].some(
        (k) =>
          team[k as keyof typeof team] !==
          saved.teams[i]?.[k as keyof typeof team],
      ),
    );
  if (changed && !preview) {
    if (saved) await ctx.db.patch(saved._id, { through, teams });
    else await ctx.db.insert("lineupTotals", { seasonId, through, teams });
  }
  return { changed, through, days: history.length, teams: teams.length };
}

export async function loadLineupShame(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  recentDate: string,
) {
  const dateInstant = Date.parse(`${recentDate}T12:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(recentDate) ||
    !Number.isFinite(dateInstant) ||
    new Date(dateInstant).toISOString().slice(0, 10) !== recentDate
  )
    throw Error("A valid scoring date is required");
  const saved = await totalsFor(ctx, seasonId);
  const prefix = saved && saved.through < recentDate ? saved : null;
  const after = prefix
    ? new Date(Date.parse(prefix.through) + 86400000).toISOString().slice(0, 10)
    : "";
  const before = new Date(dateInstant - 86400000).toISOString().slice(0, 10);
  const [season, teams, history, recent] = await Promise.all([
    ctx.db.get(seasonId),
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .take(65),
    after > before
      ? []
      : ctx.db
          .query("teamDayStatLines")
          .withIndex("by_seasonId_date", (q) =>
            q.eq("seasonId", seasonId).gte("date", after).lte("date", before),
          )
          .take(6001),
    ctx.db
      .query("playerDayStatLines")
      .withIndex("by_seasonId_date", (q) =>
        q.eq("seasonId", seasonId).eq("date", recentDate),
      )
      .take(2001),
  ]);
  if (!season) return null;
  if (teams.length === 65 || history.length === 6001 || recent.length === 2001)
    throw Error("Lineup dashboard exceeds its supported season scope");
  const franchises = new Map(
    await Promise.all(
      teams.map(
        async (team) =>
          [team.franchiseId, await ctx.db.get(team.franchiseId)] as const,
      ),
    ),
  );
  const missedPlayerIds = [
    ...new Set(
      recent
        .filter(
          (row) =>
            row.lineupAccountingFinalized !== false && Number(row.MS) > 0,
        )
        .map((row) => row.playerId),
    ),
  ];
  const players = new Map(
    await Promise.all(
      missedPlayerIds.map(async (id) => [id, await ctx.db.get(id)] as const),
    ),
  );
  return buildLineupShame({
    seasonName: season.name,
    recentDate,
    teams: teams.map((team) => {
      const franchise = franchises.get(team.franchiseId);
      return {
        id: team._id,
        name: franchise?.name ?? "Unknown team",
        abbr: franchise?.abbr ?? "GSHL",
        logoUrl: franchise?.logoUrl ?? null,
      };
    }),
    history: [
      ...(prefix?.teams.map((team) => ({ ...team, date: prefix.through })) ??
        []),
      ...history
        .filter((row) => Boolean(row.date))
        .map((row) => ({ ...row, date: row.date ?? "" })),
    ],
    recent: recent.map((row) => ({
      ...row,
      id: row._id,
      date: row.date ?? recentDate,
      dailyPos: row.dailyPos ?? "BN",
      playerName: players.get(row.playerId)?.fullName ?? "Unknown player",
    })),
  });
}
