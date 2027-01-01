/**
 * Tell the admin health page how a stat refresh is going. The page is only a
 * monitor, so a failed report is returned for the log and never stops work.
 */
export async function reportWorker(
  target: { deployment: string; serverSecret: string },
  report: {
    status: "running" | "success" | "failed";
    startedAt: number;
    liveGames: boolean;
    error?: string;
  },
): Promise<string | null> {
  try {
    const response = await fetch(
      `https://${target.deployment}.convex.cloud/api/mutation`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          path: "health:reportWorker",
          format: "json",
          args: { serverSecret: target.serverSecret, ...report },
        }),
      },
    );
    const result = (await response.json()) as { status?: string };
    if (response.ok && result.status === "success") return null;
    return `HTTP ${response.status}`;
  } catch (error) {
    return error instanceof Error ? error.name : "unknown error";
  }
}
