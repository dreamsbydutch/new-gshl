import type { DatabaseRecord } from "../../integrations/data/records";
import { validateDay, type PlayedDay } from "../../runtime/player-day-grade";
import { reviewedGoalieCounts } from "../aggregation/player-day-source-validation";
import { toDayImpactAppearance } from "./player-day-impact";

export function playedDay(row: DatabaseRecord): PlayedDay | null {
  const { GP, raw } = toDayImpactAppearance(row);
  if (!GP) return null;
  const position = row.posGroup;
  if (position !== "F" && position !== "D" && position !== "G")
    throw Error("Invalid position");
  const day: PlayedDay = { position, raw };
  if (position === "G" && raw.SV + raw.GA !== raw.SA) {
    const official = reviewedGoalieCounts(row);
    if (official) day.officialGoalieCounts = official;
  }
  validateDay(day);
  return day;
}
