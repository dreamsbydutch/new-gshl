import { v, type Infer } from "convex/values";

const text = v.optional(v.union(v.string(), v.null()));
const textList = v.optional(v.union(v.array(v.string()), v.null()));
const stat = v.optional(v.union(v.number(), v.string(), v.null()));

/** Player fields the stored directory copies. The players table stores the
 * same fields, so the two cannot drift apart. */
export const playerDirectoryFields = {
  nhlApiId: text,
  fullName: v.string(),
  nhlPos: textList,
  // Display only: LD and RD, main side first. Roster slots use D.
  defenseSides: textList,
  posGroup: v.string(),
  nhlTeam: textList,
  isActive: v.boolean(),
  isSignable: v.boolean(),
  isResignable: v.union(v.boolean(), v.string(), v.null()),
  preDraftRk: stat,
  yahooDraftRk: stat,
  dailyFaceoffRk: stat,
  nhlRk: stat,
  // Season Grade: the NHL season so far in GSHL categories.
  seasonRk: stat,
  seasonRating: stat,
  // Overall: what the player gives a GSHL team right now.
  currentRk: stat,
  currentRating: stat,
  // The salary rating, not Overall: the forecast that sets base salaries.
  // Never show it. Owners see currentRating.
  overallRk: stat,
  overallRating: stat,
  // Hockey Talent ratings synced from nhl-hockey-ratings.json.
  hockeyRating: stat,
  hockeyOffense: stat,
  hockeyDefense: stat,
  hockeyPowerPlay: stat,
  hockeyPenaltyKill: stat,
  salary: stat,
  age: stat,
  lineupPos: text,
  ownerId: v.optional(v.union(v.id("owners"), v.null())),
  // Current season team assignment. ownerId remains the stable owner link
  // used by roster views that span season-specific team rows.
  gshlTeamId: v.optional(v.union(v.id("teams"), v.null())),
};

export const playerDirectoryRow = v.object({
  playerId: v.id("players"),
  ...playerDirectoryFields,
});
export type PlayerDirectoryRow = Infer<typeof playerDirectoryRow>;
