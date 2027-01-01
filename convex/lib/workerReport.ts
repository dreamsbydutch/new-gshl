import type { Infer } from "convex/values";
import { errorSummary } from "../../src/lib/utils/features/health-usage";
import type { MutationCtx } from "../_generated/server";
import type { workerStatus } from "./appHealth";

/** Records the stat worker's progress for the admin dashboard. */
export async function recordWorkerReport(
  db: MutationCtx["db"],
  {
    error,
    ...report
  }: {
    status: Infer<typeof workerStatus>;
    startedAt: number;
    liveGames: boolean;
    error?: string;
  },
) {
  const now = Date.now();
  const prior = await db.query("healthWorker").first();
  const state = {
    ...report,
    at: now,
    okAt: report.status === "success" ? now : prior?.okAt,
    error: error === undefined ? undefined : errorSummary(error),
  };
  if (prior) await db.replace(prior._id, state);
  else await db.insert("healthWorker", state);
}
