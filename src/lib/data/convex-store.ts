import { convexToJson, jsonToConvex } from "convex/values";
import { env } from "@gshl-env";

function convexUrl(): string {
  return (env.CONVEX_URL ?? env.NEXT_PUBLIC_CONVEX_URL ?? "").replace(
    /\/$/,
    "",
  );
}

function toConvexSafeValue(value: unknown): unknown {
  if (value instanceof Date) {
    const timestamp = value.getTime();
    if (!Number.isFinite(timestamp)) {
      throw new Error("Cannot send an invalid Date to Convex");
    }
    return timestamp;
  }
  if (Array.isArray(value)) {
    return value.map(toConvexSafeValue);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        toConvexSafeValue(entry),
      ]),
    );
  }
  return value;
}

function getConvexUrl(): string {
  const url = convexUrl();
  if (!url) {
    throw new Error(
      "Convex access requires CONVEX_URL or NEXT_PUBLIC_CONVEX_URL to be set.",
    );
  }

  return url;
}

export async function callConvex<T>(
  kind: "query" | "mutation",
  path: string,
  args: Record<string, unknown>,
): Promise<T> {
  const url = getConvexUrl();
  const response = await fetch(`${url}/api/${kind}`, {
    method: "POST",
    // A stalled connection must not hang sign-in or a page render.
    signal: AbortSignal.timeout(30_000),
    headers: {
      "Content-Type": "application/json",
      "Convex-Client": "gshl-server",
    },
    body: JSON.stringify({
      path,
      format: "convex_encoded_json",
      args: [
        convexToJson(
          toConvexSafeValue({
            ...args,
            serverSecret: env.CONVEX_SERVER_SECRET ?? "",
          }) as Parameters<typeof convexToJson>[0],
        ),
      ],
    }),
  });

  const responseText = await response.text();
  if (!response.ok && response.status !== 560) {
    throw new Error(`HTTP ${response.status}: ${responseText}`);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(responseText);
  } catch (error) {
    throw new Error(`Invalid JSON response: ${responseText}`, {
      cause: error,
    });
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("status" in payload)
  ) {
    throw new Error(`Invalid Convex response: ${responseText}`);
  }

  if (payload.status === "success" && "value" in payload) {
    return jsonToConvex(payload.value as never) as T;
  }

  if (payload.status === "error") {
    const errorMessage =
      "errorMessage" in payload && typeof payload.errorMessage === "string"
        ? payload.errorMessage
        : "";
    throw new Error(
      errorMessage ||
        `Convex returned error response: ${JSON.stringify(payload)}`,
    );
  }

  throw new Error(`Unexpected Convex response: ${responseText}`);
}
