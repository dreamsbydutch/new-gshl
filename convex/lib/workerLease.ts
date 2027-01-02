export const MAX_CHUNKS = 100;
export const MAX_CHUNK_CHARS = 900_000;

export const leaseFor = (requested = 120_000) =>
  Math.max(
    30_000,
    Math.min(Number.isFinite(requested) ? requested : 120_000, 600_000),
  );

/** Only the worker holding a live lease may report on a task. */
export function requireLease<
  T extends {
    status: string;
    leaseOwner?: string | null;
    leaseExpiresAt?: number | null;
  },
>(task: T | null, workerId: string): asserts task is T {
  if (
    task?.status !== "leased" ||
    task.leaseOwner !== workerId ||
    (task.leaseExpiresAt ?? 0) <= Date.now()
  )
    throw new Error("Task lease is not owned by this worker");
}
