import { type NhlStatRow } from "../../domains/nhl/season-rating-input";

export function parseNhlReportPage(data: unknown): {
  data: NhlStatRow[];
  total: number;
} {
  if (
    !data ||
    typeof data !== "object" ||
    !("data" in data) ||
    !("total" in data) ||
    !Array.isArray(data.data) ||
    !Number.isInteger(data.total) ||
    Number(data.total) < 0 ||
    data.data.some(
      (row) => !row || typeof row !== "object" || Array.isArray(row),
    )
  )
    throw new Error("Malformed NHL statistics page");
  return { data: data.data as NhlStatRow[], total: Number(data.total) };
}
