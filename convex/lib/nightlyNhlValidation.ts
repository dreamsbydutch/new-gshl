import { v } from "convex/values";
import { nightlyPlayerFields } from "./nightlyNhlStatFields";
import { requireServerSecret } from "./auth";
import type { Row } from "./types/nightlyNhlValidation";
import type { Infer } from "convex/values";
import { deepEqual } from "../../src/lib/utils/core/data";

export const playerFields = v.object({
  ...nightlyPlayerFields,
  seasonTalent: v.optional(v.number()),
  seasonTalentRank: v.optional(v.number()),
  seasonTalentLeagueRank: v.optional(v.number()),
  seasonTalentStatus: v.optional(
    v.union(v.literal("live"), v.literal("live-native"), v.literal("no-shots")),
  ),
});

export function authorize(secret: string) {
  requireServerSecret(secret, "Unauthorized NHL refresh");
}

export function sameStatsPopulation(current: Row[], expected: unknown[]) {
  if (current.length !== expected.length) return false;
  const remaining = new Map(current.map((row) => [row._id, row]));
  for (const row of expected) {
    if (!row || typeof row !== "object" || !("_id" in row)) return false;
    if (!deepEqual(remaining.get(row._id), row)) return false;
    remaining.delete(row._id);
  }
  return remaining.size === 0;
}

export function validatePlayer(fields: Infer<typeof playerFields>) {
  const required =
    fields.posGroup === "G"
      ? ["GP", "GS", "W", "GA", "GAA", "SV", "SA", "SO", "QS", "RBS", "TOI"]
      : ["GP", "G", "A", "P", "PM", "PIM", "PPP", "SOG", "HIT", "BLK", "TOI"];
  if (
    Object.keys(fields).some((k) => !Object.hasOwn(playerFields.fields, k)) ||
    Object.keys(nightlyPlayerFields).some((k) => !Object.hasOwn(fields, k))
  )
    throw Error("Complete native fields required; protected fields forbidden");
  for (const [key, value] of Object.entries(fields)) {
    if (["posGroup", "nhlPos", "nhlTeam", "seasonTalentStatus"].includes(key))
      continue;
    if (value === null && !required.includes(key)) continue;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      (key !== "PM" && value < 0) ||
      (!["TOI", "GAA", "SVP", "seasonRating", "seasonTalent"].includes(key) &&
        !Number.isSafeInteger(value))
    )
      throw Error("Invalid or incomplete native NHL statistic");
  }
  if (
    !fields.GP ||
    !["F", "D", "G"].includes(fields.posGroup) ||
    !fields.nhlPos.length ||
    !fields.nhlTeam.length
  )
    throw Error("Positive games and explicit NHL role/team required");
  if (
    fields.seasonRating === null &&
    !(fields.posGroup === "G" && (fields.TOI === 0 || fields.SA === 0))
  )
    throw Error("Invalid or incomplete native NHL statistic");
  if (fields.posGroup === "G") {
    if (
      fields.GS! > fields.GP ||
      fields.W! > fields.GP ||
      fields.SO! > fields.GP ||
      fields.QS! + fields.RBS! > fields.GS! ||
      fields.SV! > fields.SA! ||
      (fields.SVP === null
        ? fields.SA !== 0 || fields.SV !== 0
        : fields.SVP > 1)
    )
      throw Error("Invalid goalie exposure or save percentage");
  } else if (
    fields.P !== fields.G! + fields.A! ||
    fields.PPP! > fields.P ||
    fields.G! > fields.SOG!
  )
    throw Error("Skater totals do not reconcile");
}
