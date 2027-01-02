/** Shared request rules for the NHL, ESPN and other outside feeds. */

export const NHL_WEB_API = "https://api-web.nhle.com/v1";
export const NHL_STATS_API = "https://api.nhle.com/stats/rest/en";

const DEFAULT_TIMEOUT_MS = 10_000;

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Request options plus the caching hint Next.js reads on the server. */
export type FeedRequest = Omit<RequestInit, "signal"> & {
  next?: { revalidate?: number | false };
  /** Total tries. Only outages, timeouts and rate limits are tried again. */
  attempts?: number;
  timeoutMs?: number;
  retryDelayMs?: number;
  /** Starts the error message, for example "NHL stats". */
  label?: string;
};

const canRetry = (error: unknown) =>
  !(error instanceof HttpError) || error.status >= 500 || error.status === 429;

/** Fetch with a deadline, returning only successful responses. */
export async function fetchFeed(
  url: string,
  {
    attempts = 1,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryDelayMs = 250,
    label = "Request",
    ...init
  }: FeedRequest = {},
): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      throw new HttpError(
        response.status,
        `${label} returned HTTP ${response.status}`,
      );
    } catch (error) {
      if (attempt >= attempts || !canRetry(error)) throw error;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, retryDelayMs * 2 ** (attempt - 1)),
    );
  }
}

export async function fetchFeedJson(
  url: string,
  request?: FeedRequest,
): Promise<unknown> {
  const response = await fetchFeed(url, request);
  return response.json();
}

/** Read a response body, stopping once it passes the byte limit. */
export async function readResponseBytes(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new Error("Response exceeds the size limit");
  if (Number(response.headers.get("content-length")) > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Accept only a public HTTPS address on one of the given sites. Anything else
 * could point a server request at a private network or an unknown host.
 */
export function trustedSourceUrl(value: string, sites: readonly string[]) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Source address is not valid");
  }
  const host = url.hostname.toLowerCase();
  const known = sites.some(
    (site) => host === site || host.endsWith(`.${site}`),
  );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !known
  )
    throw new Error("Source address is not an approved site");
  return url.href;
}
