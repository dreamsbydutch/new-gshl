import { v } from "convex/values";

export const appRoleValidator = v.union(
  v.literal("viewer"),
  v.literal("owner"),
  v.literal("commissioner"),
);
export const userStatusValidator = v.union(
  v.literal("active"),
  v.literal("disabled"),
);
export const nullableString = v.union(v.string(), v.null());
export const nullableNumber = v.union(v.number(), v.null());
export const nhlPosGroupValidator = v.union(
  v.literal("F"),
  v.literal("D"),
  v.literal("G"),
);
export const orderByValidator = v.record(
  v.string(),
  v.union(v.literal("asc"), v.literal("desc")),
);
export const listQueryArgs = {
  where: v.optional(v.record(v.string(), v.any())),
  orderBy: v.optional(orderByValidator),
};

export const ownerCheckpointValidator = v.object({
  seasonId: v.id("seasons"),
  directoryKey: v.optional(v.string()),
  state: v.array(
    v.object({
      achievementBonus: v.number(),
      brophyAwards: v.number(),
      coachAwards: v.number(),
      conference: v.object({
        losses: v.number(),
        ties: v.number(),
        wins: v.number(),
      }),
      cups: v.number(),
      elo: v.number(),
      finalsAppearances: v.number(),
      gmAwards: v.number(),
      lastDelta: v.number(),
      otherAwards: v.number(),
      overall: v.object({
        losses: v.number(),
        ties: v.number(),
        wins: v.number(),
      }),
      ownerId: v.string(),
      playoffAppearances: v.number(),
      playoffs: v.object({
        losses: v.number(),
        ties: v.number(),
        wins: v.number(),
      }),
      powerWeeksRanked: v.number(),
      primaryTeam: v.union(
        v.object({
          logoUrl: v.union(v.string(), v.null()),
          name: v.union(v.string(), v.null()),
        }),
        v.null(),
      ),
      seasonsPlayed: v.number(),
      seedRating: v.number(),
      totalAwards: v.number(),
      weeksAtNumberOne: v.number(),
      weeksInBottomThree: v.number(),
      weeksInLastPlace: v.number(),
      weeksInTopThree: v.number(),
    }),
  ),
  version: v.number(),
});
