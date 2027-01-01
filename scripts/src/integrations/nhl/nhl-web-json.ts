import type { NhlJsonReader } from "../../../../src/lib/utils/domain/nhl-daily-stats";

const ATTEMPTS = 4;
const MAX_WAIT_MS = 30_000;

/** Reads the public NHL web API. */
export const readNhlWebJson: NhlJsonReader = (resource) =>
  readNhlJson(`https://api-web.nhle.com/v1/${resource}`);

/** Reads public NHL data, retrying only failures that can pass. */
export async function readNhlJson(url: string): Promise<unknown> {
  const resource = new URL(url).pathname.replace(/^\/v1\//, "");
  for (let attempt = 1; ; attempt++) {
    let waitMs = 2 ** attempt * 1000;
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) return (await response.json()) as unknown;
      const failure = new Error(
        `NHL request ${resource} failed (${response.status}).`,
      );
      const canPass = response.status === 429 || response.status >= 500;
      if (!canPass || attempt >= ATTEMPTS) throw failure;
      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter > 0) waitMs = retryAfter * 1000;
      await response.body?.cancel();
    } catch (error) {
      if (attempt >= ATTEMPTS || isHttpFailure(error)) throw error;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(waitMs, MAX_WAIT_MS)),
    );
  }
}

const isHttpFailure = (error: unknown) =>
  error instanceof Error && error.message.startsWith("NHL request ");
