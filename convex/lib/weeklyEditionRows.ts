
import { toUtcTimestamp } from "./timestamps";
import type {
  EditionRow,
  PublicRow,
  PublicTimestampField,
} from "./types/weeklyEditionRows";
import type {
  ContractStatus,
  WeeklyEditionContent,
  WeeklyEditionFactPacket,
} from "../../src/lib/types";
import { buildWeeklyEditionReaderDetail } from "../../src/lib/utils/features/weekly-edition";
import type { Doc } from "../_generated/dataModel";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  gshlPerformanceRating,
  hasPeriodGrade,
} from "../../src/lib/utils/domain/gshl-performance-rating";
import { ContractStatus as ContractStatusValues } from "../../src/lib/utils/domain/constants";
import { finiteNumber } from "../../src/lib/utils/core/data";

export const PUBLIC_TIMESTAMP_FIELDS = [
  "startDate",
  "endDate",
  "publishedAt",
  "scheduledFor",
  "createdAt",
  "updatedAt",
] as const;

export const isoTimestamp = (value: unknown) => {
  const timestamp = toUtcTimestamp(value);
  return timestamp === null ? "" : new Date(timestamp).toISOString();
};

export const requiredPublicTimestamp = (
  field: PublicTimestampField,
  value: unknown,
) => {
  const timestamp = toUtcTimestamp(value);
  if (timestamp === null) {
    throw new Error(`Weekly edition ${field} is not a valid UTC timestamp`);
  }
  return timestamp;
};

export const publicRow = <Row extends { _id: string }>(
  row: Row | null,
): PublicRow<Row> | null => {
  if (!row) return null;
  const output: Record<string, unknown> = { ...row, id: row._id };
  delete output._id;
  delete output._creationTime;
  for (const field of PUBLIC_TIMESTAMP_FIELDS) {
    if (!(field in output)) continue;
    output[field] = requiredPublicTimestamp(field, output[field]);
  }
  return output as PublicRow<Row>;
};

export function editionWeekLabel(row: EditionRow) {
  if (!/^Week \d+$/.test(row.issueLabel)) return row.issueLabel;
  const facts = row.facts as WeeklyEditionFactPacket;
  return (
    facts.week?.label ??
    facts.matchups?.find((matchup) =>
      ["QF", "SF", "F"].includes(matchup.gameType ?? ""),
    )?.gameType ??
    row.issueLabel
  );
}

export const publicReaderRow = (row: EditionRow | null) => {
  if (!row) return null;
  return buildWeeklyEditionReaderDetail({
    issueType: row.issueType,
    issueLabel: editionWeekLabel(row),
    seasonName: row.seasonName,
    startDate: requiredPublicTimestamp("startDate", row.startDate),
    endDate: requiredPublicTimestamp("endDate", row.endDate),
    scheduledFor: requiredPublicTimestamp("scheduledFor", row.scheduledFor),
    content: row.content as WeeklyEditionContent,
    facts: row.facts as WeeklyEditionFactPacket,
    inactiveSectionIds: row.inactiveSectionIds,
  });
};

export function editionPlayerGrade(
  row: Doc<"playerWeekStatLines"> | Doc<"playerTotalStatLines">,
) {
  const period =
    "weekId" in row ? "playerWeekStatLines" : "playerTotalStatLines";
  if (hasPeriodGrade(row, period)) {
    return {
      rating: gshlPerformanceRating(row, period) ?? 0,
      ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
    };
  }
  return {
    rating: finiteNumber(row.Rating),
    ratingVersion: row.ratingVersion ?? undefined,
  };
}

export const EDITORIAL_STAT_KEYS = [
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "SV",
  "SO",
  "Rating",
] as const;

export const EDITORIAL_RECORD_LABELS = Object.fromEntries(
  EDITORIAL_STAT_KEYS.map((key) => [key, key === "Rating" ? "Rating" : key]),
);

export const EDITORIAL_CAREER_RECORD_LABELS = Object.fromEntries(
  Object.entries(EDITORIAL_RECORD_LABELS).filter(([key]) => key !== "Rating"),
);

export const editorialMetrics = (row: Record<string, unknown>) =>
  Object.fromEntries(
    EDITORIAL_STAT_KEYS.map((key) => [key, finiteNumber(row[key])]),
  );

export function teamEditorialMetrics(
  row: Record<string, unknown>,
  period: "teamWeekStatLines" | "teamSeasonStatLines",
) {
  const metrics: Record<string, number> = editorialMetrics(row);
  delete metrics.Rating;
  const grade = gshlPerformanceRating(row, period);
  return grade === null ? metrics : { ...metrics, Rating: grade };
}

const contractStatuses = new Set<unknown>(Object.values(ContractStatusValues));

export const isContractStatus = (value: unknown): value is ContractStatus =>
  contractStatuses.has(value);
