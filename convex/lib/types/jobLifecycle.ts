import type { Doc, Id } from "../../_generated/dataModel";

export type RunRequest = {
  jobName: string;
  args: Record<string, unknown>;
  apply: boolean;
  mode: Doc<"jobRuns">["mode"];
  requestedBy?: string;
  parentRunId?: Id<"jobRuns">;
  pipelineStage?: number;
};
