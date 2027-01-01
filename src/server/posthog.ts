import { env } from "@gshl-env";
import { z } from "zod";
import {
  browserEvent,
  summarizeDiagnostics,
} from "@gshl-utils/features/traffic-diagnostics";
import {
  mergeRequests,
  requestEvent,
} from "@gshl-utils/features/request-timings";
import type {
  Diagnostics,
  RequestReport,
  RequestSample,
  TrafficIssue,
  TrafficSample,
} from "@gshl-types";

function settings() {
  const region = env.GSHL_POSTHOG_REGION;
  const token = env.GSHL_POSTHOG_PROJECT_TOKEN?.trim();
  const project = env.GSHL_POSTHOG_PROJECT_ID?.trim();
  const key = env.GSHL_POSTHOG_READ_KEY?.trim();
  if (
    (region !== "us" && region !== "eu") ||
    !token?.startsWith("phc_") ||
    !project ||
    !/^\d+$/.test(project) ||
    !key
  )
    return null;
  return { region, token, project, key };
}

// Best-effort per-instance ceiling. PostHog billing limits apply across instances.
let since = 0;
let sent = 0;
export async function captureDiagnostic(
  data: z.infer<typeof browserEvent> | z.infer<typeof requestEvent>,
) {
  const config = settings();
  if (!config) return 204;
  const now = Date.now();
  if (now - since >= 60000) {
    sent = 0;
    since = now;
  }
  if (sent >= 120) return 429;
  sent++;
  const issue = "category" in data ? data : null;
  const frames = issue?.frames
    .map((frame) => {
      const [filename, line, column] = frame.split(":");
      return {
        filename,
        lineno: Number(line),
        colno: Number(column),
        in_app: true,
      };
    })
    .reverse();
  try {
    const response = await fetch(
      "https://" + config.region + ".i.posthog.com/i/v0/e/",
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(4000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: config.token,
          distinct_id: crypto.randomUUID(),
          // Requests have their own event so traffic reports never read them.
          event: issue
            ? "$exception"
            : "requests" in data
              ? "gshl_requests"
              : "gshl_measurement",
          properties: {
            $process_person_profile: false,
            $geoip_disable: true,
            gshl_source: "gshlapp.vercel.app",
            gshl_payload: JSON.stringify(data),
            ...(issue
              ? {
                  $exception_list: [
                    {
                      type: issue.category,
                      value: issue.operation ?? issue.category,
                      ...(frames?.length
                        ? { stacktrace: { type: "raw", frames } }
                        : {}),
                    },
                  ],
                }
              : {}),
          },
        }),
      },
    );
    return response.ok ? 204 : 503;
  } catch {
    return 503;
  }
}

const reply = z.object({
  results: z.array(z.tuple([z.number().int(), z.string()])),
});
function reader(
  config: NonNullable<ReturnType<typeof settings>>,
  start: number,
  end: number,
) {
  const signal = AbortSignal.timeout(10000);
  return async function rows(
    event: "$exception" | "gshl_measurement" | "gshl_requests",
    limit: number,
  ) {
    // All inputs are server-selected constants or UTC epoch seconds.
    const query = `SELECT toUnixTimestamp(timestamp), properties.gshl_payload
   FROM events WHERE event = '${event}' AND properties.gshl_source = 'gshlapp.vercel.app'
   AND timestamp >= toDateTime(${Math.floor(start / 1000)}, 'UTC')
   AND timestamp < toDateTime(${Math.floor(end / 1000)}, 'UTC')
   ORDER BY timestamp DESC LIMIT ${limit + 1}`;
    const response = await fetch(
      "https://" +
        config.region +
        ".posthog.com/api/projects/" +
        config.project +
        "/query/",
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal,
        headers: {
          Authorization: "Bearer " + config.key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
      },
    );
    if (!response.ok) throw new Error("Query unavailable");
    return reply.parse(await response.json()).results;
  };
}

/** Same-origin transfers measured by visitors' browsers, grouped by route. */
export async function requestReport(
  start: number,
  end: number,
): Promise<RequestReport> {
  const config = settings();
  if (!config) return { status: "unconfigured" };
  try {
    const limit = 5000;
    const events = await reader(config, start, end)("gshl_requests", limit);
    const samples: RequestSample[] = events
      .slice(0, limit)
      .flatMap(([, value]) => requestEvent.parse(JSON.parse(value)).requests);
    return {
      status: "ready",
      rows: mergeRequests(samples),
      limited: events.length > limit,
    };
  } catch {
    return { status: "error" };
  }
}

export async function diagnostics(
  start: number,
  end: number,
  dates?: string[],
): Promise<Diagnostics> {
  const config = settings();
  if (!config) return { status: "unconfigured" };
  const rows = reader(config, start, end);
  try {
    const [measurements, exceptions] = await Promise.all([
      rows("gshl_measurement", 2000),
      rows("$exception", 500),
    ]);
    const samples: TrafficSample[] = [];
    const issues: TrafficIssue[] = [];
    for (const [time, value] of measurements.slice(0, 2000)) {
      const data = browserEvent.parse(JSON.parse(value));
      if (!("category" in data)) samples.push({ ...data, at: time * 1000 });
    }
    for (const [time, value] of exceptions.slice(0, 500)) {
      const data = browserEvent.parse(JSON.parse(value));
      if ("category" in data) issues.push({ ...data, at: time * 1000 });
    }
    return summarizeDiagnostics({
      samples,
      dates,
      issues,
      limited: measurements.length > 2000 || exceptions.length > 500,
    });
  } catch {
    return { status: "error" };
  }
}
