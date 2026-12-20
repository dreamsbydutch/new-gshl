import type { JobRun, JobRunProgress } from "@gshl-types";
import type { Id } from "@gshl-convex/_generated/dataModel";
import { isRecord, toStringValue as stringValue } from "../core/data";

function isJobRunId(value: unknown): value is Id<"jobRuns"> {
  return typeof value === "string" && value.length > 0;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function normalizeProgress(value: unknown): JobRunProgress {
  if (!isRecord(value)) return {};
  return {
    processed: optionalNumber(value.processed),
    updated: optionalNumber(value.updated),
    inserted: optionalNumber(value.inserted),
    contractsInserted: optionalNumber(value.contractsInserted),
    contractsUpdated: optionalNumber(value.contractsUpdated),
    seasonsInserted: optionalNumber(value.seasonsInserted),
    skipped: optionalNumber(value.skipped),
  };
}

export function normalizeJobRuns(value: unknown): JobRun[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((run) => {
    if (!isRecord(run)) return [];
    const id = run.id ?? run._id;
    if (!isJobRunId(id)) return [];
    const error = stringValue(run.error);
    return [
      {
        id,
        jobName: stringValue(run.jobName),
        requestedBy: stringValue(run.requestedBy),
        apply: run.apply === true,
        mode: stringValue(run.mode),
        status: stringValue(run.status),
        progress: normalizeProgress(run.progress),
        ...(error ? { error } : {}),
        startedAt: optionalNumber(run.startedAt),
        createdAt: optionalNumber(run.createdAt),
      },
    ];
  });
}
