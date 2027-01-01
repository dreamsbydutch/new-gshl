import { normalizeDateOnlyValue } from "../core/date";

/** A live score does not make a week complete. Dates take precedence. */
export function getOwnerMatchupPhase(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  today: string,
  hasScores: boolean,
): "current" | "upcoming" | "completed" {
  const start = normalizeDateOnlyValue(startDate);
  const end = normalizeDateOnlyValue(endDate);
  if (start && today < start) return "upcoming";
  if (end && today > end) return "completed";
  if (start && end) return "current";
  return hasScores ? "completed" : "upcoming";
}
